const assert = require("node:assert/strict");
const zlib = require("node:zlib");
const { after, before, describe, it } = require("node:test");
const { connectIsolatedTestDb } = require("./helpers/testDb");
const { signAccessToken, ACCESS_COOKIE_NAME } = require("../config/auth");
const { SKILL_ENTRIES } = require("../utils/skillDictionary");
const { recoverStalePendingExtractions } = require("../controllers/resumeController");
const { Resume } = require("../models/Resume");
const { ResumeFile } = require("../models/ResumeFile");
const { ResumeAnalysis } = require("../models/ResumeAnalysis");
const { AnalysisQuota } = require("../models/AnalysisQuota");
const { JobApplication } = require("../models/JobApplication");
const { User } = require("../models/User");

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
    {
      name: "word/document.xml",
      data: `<?xml version="1.0"?><w:document><w:body><w:p><w:r><w:t>${text}</w:t></w:r></w:p></w:body></w:document>`,
    },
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
    const ce = Buffer.alloc(46);
    ce.writeUInt32LE(0x02014b50, 0);
    ce.writeUInt16LE(20, 4);
    ce.writeUInt16LE(20, 6);
    ce.writeUInt16LE(8, 10);
    ce.writeUInt32LE(crc, 16);
    ce.writeUInt32LE(cb.length, 20);
    ce.writeUInt32LE(rb.length, 24);
    ce.writeUInt16LE(nb.length, 28);
    ce.writeUInt32LE(off, 42);
    centrals.push(ce, nb);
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

const createClient = (baseUrl) => {
  const cookies = new Map();
  let csrf = "";
  const storeCookies = (res) => {
    const list = typeof res.headers.getSetCookie === "function" ? res.headers.getSetCookie() : [];
    for (const raw of list) {
      const [pair] = raw.split(";");
      const idx = pair.indexOf("=");
      if (idx > 0) {
        const k = pair.slice(0, idx).trim();
        const v = pair.slice(idx + 1).trim();
        if (v) cookies.set(k, v);
        else cookies.delete(k);
      }
    }
  };
  const cookieHeader = () =>
    Array.from(cookies.entries())
      .map(([k, v]) => `${k}=${v}`)
      .join("; ");
  const req = async (method, path, { json, formData, headers = {} } = {}) => {
    const h = { Origin: "http://localhost:5173", ...headers };
    if (cookies.size) h.Cookie = cookieHeader();
    if (method !== "GET" && csrf) h["x-csrf-token"] = csrf;
    let body;
    if (json !== undefined) {
      h["Content-Type"] = "application/json";
      body = JSON.stringify(json);
    } else if (formData) {
      body = formData;
    }
    const res = await fetch(`${baseUrl}${path}`, { method, headers: h, body });
    storeCookies(res);
    const data = await res.json().catch(() => null);
    return { status: res.status, data };
  };
  const initCsrf = async () => {
    const r = await req("GET", "/api/auth/csrf");
    csrf = r.data?.data?.csrfToken || "";
  };
  return { req, initCsrf };
};

describe("Previous-step integrity & security hardening verification", () => {
  let teardown;
  let server;
  let baseUrl;

  before(async () => {
    teardown = await connectIsolatedTestDb("integrity");
    const { createApp } = require("../server");
    const app = createApp();
    server = await new Promise((resolve) => {
      const s = app.listen(0, "127.0.0.1", () => resolve(s));
    });
    baseUrl = `http://127.0.0.1:${server.address().port}`;
  });

  after(async () => {
    if (server) {
      server.closeAllConnections?.();
      await new Promise((r) => server.close(r));
    }
    if (teardown) await teardown();
  });

  it("skill dictionary excludes sensitive personal-characteristic terms", () => {
    const forbidden = /\b(age|gender|sex|race|ethnicity|religion|nationality|disability|marital|pregnant|photo)\b/i;
    for (const entry of SKILL_ENTRIES) {
      assert.ok(
        !forbidden.test(entry.name),
        `Sensitive characteristic found in skill dictionary: ${entry.name}`
      );
    }
  });

  it("rejects legacy access JWTs lacking sid claim so revoked sessions cannot bypass auth", async () => {
    const user = await User.create({
      name: "Legacy Sid Tester",
      email: `legacy-sid-${Date.now()}@example.com`,
      password: "StrongPassword!123",
    });
    const legacyToken = signAccessToken(user._id, user.authVersion || 0, null);
    const res = await fetch(`${baseUrl}/api/auth/me`, {
      headers: {
        Origin: "http://localhost:5173",
        Cookie: `${ACCESS_COOKIE_NAME}=${legacyToken}`,
      },
    });
    const body = await res.json().catch(() => null);
    assert.equal(res.status, 401, `Expected 401 got ${res.status}: ${JSON.stringify(body)}`);
  });

  it("recovers stale Pending extractions without disturbing fresh Pending or Ready records", async () => {
    const user = await User.create({
      name: "Recovery Tester",
      email: `recovery-${Date.now()}@example.com`,
      password: "StrongPassword!123",
    });
    const mkFile = () =>
      ResumeFile.create({
        owner: user._id,
        resume: new (require("mongoose").Types.ObjectId)(),
        mimeType: "application/pdf",
        fileSize: 100,
        data: Buffer.from("%PDF-1.4\n"),
      });
    const [f1, f2] = await Promise.all([mkFile(), mkFile()]);
    const staleDate = new Date(Date.now() - 5 * 60 * 1000);
    const stale = await Resume.create({
      owner: user._id,
      title: "Stale Pending",
      originalFileName: "stale.pdf",
      fileReference: f1._id,
      mimeType: "application/pdf",
      fileType: "pdf",
      fileSize: 100,
      fileHash: "1".repeat(64),
      extractionStatus: "Pending",
      uploadedAt: staleDate,
    });
    const fresh = await Resume.create({
      owner: user._id,
      title: "Fresh Pending",
      originalFileName: "fresh.pdf",
      fileReference: f2._id,
      mimeType: "application/pdf",
      fileType: "pdf",
      fileSize: 100,
      fileHash: "2".repeat(64),
      extractionStatus: "Pending",
      uploadedAt: new Date(),
    });

    const count = await recoverStalePendingExtractions();
    assert.equal(count, 1);

    const staleAfter = await Resume.findById(stale._id).lean();
    const freshAfter = await Resume.findById(fresh._id).lean();
    assert.equal(staleAfter.extractionStatus, "Failed");
    assert.equal(staleAfter.extractionErrorCode, "EXTRACTION_INTERRUPTED");
    assert.equal(freshAfter.extractionStatus, "Pending");
  });

  it("serializes concurrent createAnalysis/createApplication vs deleteResume with zero orphans", async () => {
    const client = createClient(baseUrl);
    await client.initCsrf();
    const email = `race-${Date.now()}@example.com`;
    const reg = await client.req("POST", "/api/auth/register", {
      json: { name: "Race Tester", email, password: "StrongPassword!123" },
    });
    assert.equal(reg.status, 201);
    const ownerId = reg.data.data.user.id;

    // Upload resume
    const fd = new FormData();
    fd.append(
      "file",
      new Blob([makeDocx("React Node.js TypeScript PostgreSQL Docker REST API developer 4 years")], {
        type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      }),
      "race-cv.docx"
    );
    fd.append("title", "Race CV");
    const up = await client.req("POST", "/api/resumes", { formData: fd });
    assert.equal(up.status, 201);
    const resumeId = up.data.data._id;

    // Fire concurrent createAnalysis + createApplication (linking resumeId) + deleteResume
    const jd =
      "Required Qualifications: React, Node.js, TypeScript, PostgreSQL, Docker, REST APIs. 3+ years experience building production systems.";
    const [analysisRes, appRes, delRes] = await Promise.all([
      client.req("POST", "/api/analyses", {
        json: { resumeId, jobTitle: "Engineer", company: "RaceCo", jobDescription: jd },
      }),
      client.req("POST", "/api/applications", {
        json: {
          company: "RaceCo",
          role: "Engineer",
          status: "Applied",
          workMode: "Remote",
          resume: resumeId,
        },
      }),
      client.req("DELETE", `/api/resumes/${resumeId}`),
    ]);

    assert.equal(delRes.status, 200);
    assert.ok([200, 201, 404, 409].includes(analysisRes.status), `Unexpected analysis status: ${analysisRes.status}`);
    assert.ok([200, 201, 404, 409].includes(appRes.status), `Unexpected app status: ${appRes.status}`);

    // Invariant: ZERO orphaned analyses, accurate quota count, ZERO dangling app resume pointers!
    const remainingResume = await Resume.exists({ _id: resumeId });
    assert.equal(remainingResume, null);

    const orphanAnalyses = await ResumeAnalysis.countDocuments({ owner: ownerId, resume: resumeId });
    assert.equal(orphanAnalyses, 0, "No orphaned ResumeAnalysis may exist for deleted resume");

    const quota = await AnalysisQuota.findOne({ owner: ownerId }).lean();
    assert.equal(quota?.count || 0, 0, "AnalysisQuota must equal actual saved analyses (0)");

    const danglingApps = await JobApplication.countDocuments({ owner: ownerId, resume: resumeId });
    assert.equal(danglingApps, 0, "No JobApplication may retain dangling pointer to deleted resume");
  });
});
