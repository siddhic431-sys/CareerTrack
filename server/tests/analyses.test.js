const assert = require("node:assert/strict");
const zlib = require("node:zlib");
const { after, before, describe, it } = require("node:test");
const mongoose = require("mongoose");
const { connectIsolatedTestDb } = require("./helpers/testDb");
const {
  ENGINE_VERSION,
  extractSkillsFromText,
  runRuleBasedAnalysis,
} = require("../utils/resumeAnalyzerEngine");

const crcTable = (() => {
  const t = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[i] = c >>> 0;
  }
  return t;
})();
const crc32 = (b) => {
  let c = 0xffffffff;
  for (let i = 0; i < b.length; i++) c = crcTable[(c ^ b[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};
const makeDocx = (text) => {
  const entries = [
    { name: "[Content_Types].xml", data: '<?xml version="1.0"?><Types></Types>' },
    { name: "word/document.xml", data: `<?xml version="1.0"?><w:document><w:body><w:p><w:r><w:t>${text}</w:t></w:r></w:p></w:body></w:document>` },
  ];
  const locals = [];
  const centrals = [];
  let off = 0;
  for (const e of entries) {
    const nb = Buffer.from(e.name, "utf8");
    const rb = Buffer.from(e.data, "utf8");
    const cb = zlib.deflateRawSync(rb);
    const crc = crc32(rb);
    const l = Buffer.alloc(30);
    l.writeUInt32LE(0x04034b50, 0);
    l.writeUInt16LE(20, 4);
    l.writeUInt16LE(8, 8);
    l.writeUInt32LE(crc, 14);
    l.writeUInt32LE(cb.length, 18);
    l.writeUInt32LE(rb.length, 22);
    l.writeUInt16LE(nb.length, 26);
    locals.push(l, nb, cb);
    const c = Buffer.alloc(46);
    c.writeUInt32LE(0x02014b50, 0);
    c.writeUInt16LE(20, 4);
    c.writeUInt16LE(20, 6);
    c.writeUInt16LE(8, 10);
    c.writeUInt32LE(crc, 16);
    c.writeUInt32LE(cb.length, 20);
    c.writeUInt32LE(rb.length, 24);
    c.writeUInt16LE(nb.length, 28);
    c.writeUInt32LE(off, 42);
    centrals.push(c, nb);
    off += 30 + nb.length + cb.length;
  }
  const cBuf = Buffer.concat(centrals);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(cBuf.length, 12);
  eocd.writeUInt32LE(off, 16);
  return Buffer.concat([...locals, cBuf, eocd]);
};

describe("Deterministic NLP skill extraction & scoring engine (offline)", () => {
  it("normalizes aliases and avoids false positives (Java vs JavaScript, SQL vs NoSQL, Go, C, React)", () => {
    const names = (text) => extractSkillsFromText(text).map((s) => s.name);

    const jsOnly = names("Built reactive web apps using JavaScript, TS, NodeJS, Postgres, AWS, and CI.");
    assert.ok(jsOnly.includes("JavaScript"));
    assert.ok(!jsOnly.includes("Java"), "JavaScript must NOT trigger Java");
    assert.ok(jsOnly.includes("TypeScript"));
    assert.ok(jsOnly.includes("Node.js"));
    assert.ok(jsOnly.includes("PostgreSQL"));
    assert.ok(jsOnly.includes("Amazon Web Services"));
    assert.ok(jsOnly.includes("Continuous Integration"));
    assert.ok(!jsOnly.includes("React"), "'reactive' must NOT trigger React");

    const noSqlOnly = names("Experience with NoSQL databases and we go fast.");
    assert.ok(noSqlOnly.includes("NoSQL"));
    assert.ok(!noSqlOnly.includes("SQL"), "NoSQL must NOT trigger SQL");
    assert.ok(!noSqlOnly.includes("Go"), "lowercase 'go' must NOT trigger Go language");
    assert.ok(!noSqlOnly.includes("C"), "arbitrary text must NOT trigger C language");

    assert.ok(names("Backend services written in Golang and C/C++.").includes("Go"));
    assert.ok(names("Backend services written in Golang and C/C++.").includes("C"));
  });

  it("scores deterministically, redistributes unassessed weights, resists keyword stuffing, and avoids leaking contact PII", () => {
    const jd = `
      Required Qualifications:
      - Must have React, Node.js, and PostgreSQL experience.
      - 3+ years of experience building REST APIs.
      Preferred Qualifications:
      - Nice to have Docker and Kubernetes.
    `;
    const baseResume = `
      Skills: React, Node.js, PostgreSQL, REST API, Docker.
      Experience: Built and improved scalable services handling 50000 requests with 35% lower latency.
      Contact: synthetic@example.com
    `;

    const r1 = runRuleBasedAnalysis({ resumeText: baseResume, jobDescription: jd });
    const r2 = runRuleBasedAnalysis({ resumeText: baseResume, jobDescription: jd });
    assert.equal(r1.overallScore, r2.overallScore);
    assert.equal(r1.engineVersion, ENGINE_VERSION);
    assert.ok(r1.overallScore >= 0 && r1.overallScore <= 100);

    // Experience is NOT guessed from missing total-years text -> Not assessed & weight redistributed!
    const expComp = r1.componentScores.find((c) => c.key === "experienceAlignment");
    assert.equal(expComp.assessed, false);
    assert.ok(r1.unassessedRequirements.length > 0);

    // Keyword stuffing yields ZERO score boost!
    const stuffed = runRuleBasedAnalysis({
      resumeText: `${baseResume} ${"React Node.js PostgreSQL ".repeat(50)}`,
      jobDescription: jd,
    });
    assert.equal(stuffed.overallScore, r1.overallScore);

    // Quality check detects contact cues without leaking raw email address
    const contactCheck = r1.qualityChecks.find((q) => q.id === "contact_info");
    assert.equal(contactCheck.status, "present");
    assert.ok(!JSON.stringify(contactCheck).includes("synthetic@example.com"));

    // Insufficient input returns null score cleanly (no NaN)
    const empty = runRuleBasedAnalysis({ resumeText: "Short", jobDescription: "Too short" });
    assert.equal(empty.status, "insufficient_evidence");
    assert.equal(empty.overallScore, null);
  });

  it("handles malicious HTML / XSS strings safely as plain text", () => {
    const res = runRuleBasedAnalysis({
      resumeText: '<script>alert(1)</script> React Node.js TypeScript developer with strong API design.',
      jobDescription: 'Required Qualifications: <img src=x onerror=alert(2)> React, Node.js, TypeScript.',
    });
    assert.equal(res.status, "completed");
    assert.ok(typeof res.overallScore === "number");
  });
});

class CookieJar {
  constructor() { this.cookies = new Map(); }
  capture(res) {
    for (const raw of (res.headers.getSetCookie ? res.headers.getSetCookie() : [])) {
      const [pair, ...attrs] = raw.split(";").map((s) => s.trim());
      const eq = pair.indexOf("=");
      if (eq === -1) continue;
      const name = pair.slice(0, eq);
      const val = pair.slice(eq + 1);
      if (!val || attrs.some((a) => /^max-age=0$/i.test(a))) this.cookies.delete(name);
      else this.cookies.set(name, val);
    }
  }
  get(n) { return this.cookies.get(n) || null; }
  header() { return Array.from(this.cookies.entries()).map(([k, v]) => `${k}=${v}`).join("; "); }
}

describe("Resume Analyzer API, deduplication, comparison, isolation & transactional cleanup", () => {
  let httpServer;
  let baseUrl;
  let closeTestDb;

  const jsonReq = async (jar, method, urlPath, { body, skipCsrf = false } = {}) => {
    const headers = {};
    if (jar && jar.header()) headers.Cookie = jar.header();
    if (body !== undefined) headers["Content-Type"] = "application/json";
    if (!skipCsrf && jar && ["POST", "PATCH", "DELETE"].includes(method) && jar.get("ct_csrf")) {
      headers["X-CSRF-Token"] = jar.get("ct_csrf");
    }
    const res = await fetch(`${baseUrl}${urlPath}`, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    if (jar) jar.capture(res);
    return { status: res.status, json: await res.json(), headers: res.headers };
  };

  const uploadDocx = async (jar, filename, title, text) => {
    const fd = new FormData();
    fd.append("file", new Blob([makeDocx(text)], { type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" }), filename);
    fd.append("title", title);
    const res = await fetch(`${baseUrl}/api/resumes`, {
      method: "POST",
      headers: { Cookie: jar.header(), "X-CSRF-Token": jar.get("ct_csrf") },
      body: fd,
    });
    return { status: res.status, json: await res.json() };
  };

  before(async () => {
    closeTestDb = await connectIsolatedTestDb("analyses");
    const { createApp } = require("../server");
    const app = createApp({ serveClient: false });
    await new Promise((resolve) => {
      httpServer = app.listen(0, "127.0.0.1", () => {
        baseUrl = `http://127.0.0.1:${httpServer.address().port}`;
        resolve();
      });
    });
  });

  after(async () => {
    if (httpServer) await new Promise((resolve) => httpServer.close(resolve));
    if (closeTestDb) await closeTestDb();
  });

  it("enforces auth, CSRF, deduplication, comparison, cross-user isolation, and transactional cleanup", async () => {
    const jarA = new CookieJar();
    await jsonReq(jarA, "GET", "/api/auth/csrf");
    const regA = await jsonReq(jarA, "POST", "/api/auth/register", {
      body: { name: "Analyzer A", email: "an-a@example.com", password: "AnalyzerPassword!2026" },
    });
    const aliceId = regA.json.data.user.id;

    const jarB = new CookieJar();
    await jsonReq(jarB, "GET", "/api/auth/csrf");
    await jsonReq(jarB, "POST", "/api/auth/register", {
      body: { name: "Analyzer B", email: "an-b@example.com", password: "AnalyzerPassword!2026" },
    });

    assert.equal((await jsonReq(new CookieJar(), "GET", "/api/analyses")).status, 401);
    assert.equal((await jsonReq(jarA, "POST", "/api/analyses", { body: {}, skipCsrf: true })).status, 403);

    const r1 = await uploadDocx(
      jarA,
      "v1.docx",
      "Full-Stack Resume",
      "Skills: React, TypeScript, Node.js, PostgreSQL, Docker, Jest. Experience: Built REST APIs with 40% faster queries."
    );
    const r2 = await uploadDocx(
      jarA,
      "v2.docx",
      "Python Resume",
      "Skills: Python, Django, MySQL. Experience: Maintained internal analytics scripts."
    );
    const r1Id = r1.json.data._id;
    const r2Id = r2.json.data._id;

    const appRes = await jsonReq(jarA, "POST", "/api/applications", {
      body: {
        company: "MatchCo",
        role: "Senior React Engineer",
        status: "Applied",
        workMode: "Remote",
        resume: r1Id,
        jobDescription: "Required Qualifications:\nReact, TypeScript, Node.js, PostgreSQL\nPreferred Qualifications:\nDocker, AWS",
      },
    });
    const appId = appRes.json.data._id;

    const jd = "Required Qualifications:\nReact, TypeScript, Node.js, PostgreSQL\nPreferred Qualifications:\nDocker, AWS";

    // Create analysis & verify deterministic deduplication on identical inputs
    const a1 = await jsonReq(jarA, "POST", "/api/analyses", {
      body: { resumeId: r1Id, applicationId: appId, jobTitle: "Senior React Engineer", company: "MatchCo", jobDescription: jd },
    });
    assert.equal(a1.status, 201);
    assert.equal(a1.json.deduplicated, false);
    assert.ok(a1.headers.get("cache-control")?.includes("no-store"));
    const a1Id = a1.json.data._id;

    const aDup = await jsonReq(jarA, "POST", "/api/analyses", {
      body: { resumeId: r1Id, applicationId: appId, jobTitle: "Senior React Engineer", company: "MatchCo", jobDescription: jd },
    });
    assert.equal(aDup.status, 200);
    assert.equal(aDup.json.deduplicated, true);
    assert.equal(aDup.json.data._id, a1Id);

    // Cross-user isolation
    assert.equal((await jsonReq(jarB, "GET", `/api/analyses/${a1Id}`)).status, 404);
    assert.equal((await jsonReq(jarB, "DELETE", `/api/analyses/${a1Id}`)).status, 404);
    assert.equal((await jsonReq(jarB, "POST", "/api/analyses", { body: { resumeId: r1Id, jobDescription: jd } })).status, 404);

    // Compare 2 resumes against shared JD (Full-Stack should rank highest!)
    const cmp = await jsonReq(jarA, "POST", "/api/analyses/compare", {
      body: { resumeIds: [r1Id, r2Id], jobTitle: "Senior React Engineer", company: "MatchCo", jobDescription: jd },
    });
    assert.equal(cmp.status, 200);
    assert.equal(cmp.json.data.highestEstimatedAlignmentId, r1Id);
    assert.ok(cmp.json.data.comparisons[0].overallScore > cmp.json.data.comparisons[1].overallScore);

    // History list excludes heavy jobDescription field
    const list = await jsonReq(jarA, "GET", "/api/analyses");
    assert.equal(list.status, 200);
    assert.equal(list.json.data.length, 1);
    assert.equal(list.json.data[0].jobDescription, undefined);

    // Deleting application unlinks analysis WITHOUT deleting it
    await jsonReq(jarA, "DELETE", `/api/applications/${appId}`);
    const afterAppDel = await jsonReq(jarA, "GET", `/api/analyses/${a1Id}`);
    assert.equal(afterAppDel.status, 200);
    assert.equal(afterAppDel.json.data.application, null);

    // Deleting resume removes its associated analyses cleanly
    await jsonReq(jarA, "DELETE", `/api/resumes/${r1Id}`);
    assert.equal(
      await mongoose.connection.collection("resume_analyses").countDocuments({ owner: new mongoose.Types.ObjectId(aliceId) }),
      0
    );

    // Create another analysis on r2, then delete account -> zero orphans anywhere!
    await jsonReq(jarA, "POST", "/api/analyses", {
      body: { resumeId: r2Id, jobTitle: "Python Dev", jobDescription: "Required: Python, Django, MySQL" },
    });
    const delAcc = await jsonReq(jarA, "DELETE", "/api/auth/account", {
      body: { currentPassword: "AnalyzerPassword!2026", confirmation: "DELETE MY ACCOUNT" },
    });
    assert.equal(delAcc.status, 200);
    assert.equal(
      await mongoose.connection.collection("resume_analyses").countDocuments({ owner: new mongoose.Types.ObjectId(aliceId) }),
      0
    );
    assert.equal(
      await mongoose.connection.collection("analysis_quotas").countDocuments({ owner: new mongoose.Types.ObjectId(aliceId) }),
      0
    );
  });
});
