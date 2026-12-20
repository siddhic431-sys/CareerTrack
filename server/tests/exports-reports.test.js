const assert = require("node:assert/strict");
const zlib = require("node:zlib");
const { after, before, describe, it } = require("node:test");
const { connectIsolatedTestDb } = require("./helpers/testDb");
const {
  buildContentDisposition,
  buildCsvBuffer,
  escapeCsvField,
  sanitizeCsvCellValue,
  sanitizeExportFilename,
} = require("../utils/csvGenerator");
const { JobApplication } = require("../models/JobApplication");
const { Interview } = require("../models/Interview");
const { Reminder } = require("../models/Reminder");
const { Notification } = require("../models/Notification");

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
  const req = async (method, path, { json, formData, rawText = false, includeCsrf = true } = {}) => {
    const h = { Origin: "http://localhost:5173" };
    if (cookies.size) h.Cookie = cookieHeader();
    if (includeCsrf && method !== "GET" && csrf) h["x-csrf-token"] = csrf;
    let body;
    if (json !== undefined) {
      h["Content-Type"] = "application/json";
      body = JSON.stringify(json);
    } else if (formData) {
      body = formData;
    }
    const res = await fetch(`${baseUrl}${path}`, { method, headers: h, body });
    storeCookies(res);
    if (rawText) {
      const buf = Buffer.from(await res.arrayBuffer());
      return { status: res.status, headers: res.headers, buf, text: buf.toString("utf8") };
    }
    const data = await res.json().catch(() => null);
    return { status: res.status, headers: res.headers, data };
  };
  const initCsrf = async () => {
    const r = await req("GET", "/api/auth/csrf");
    csrf = r.data?.data?.csrfToken || "";
  };
  return { req, initCsrf };
};

describe("CSV generator RFC 4180 & formula-injection unit tests (offline)", () => {
  it("escapes commas, quotes, multiline values, null values, and preserves Unicode", () => {
    assert.equal(escapeCsvField(null), "");
    assert.equal(escapeCsvField(undefined), "");
    assert.equal(escapeCsvField('Acme, "Inc."'), '"Acme, ""Inc."""');
    assert.equal(escapeCsvField("Line 1\nLine 2"), '"Line 1\nLine 2"');
    assert.equal(escapeCsvField("Développeur 東京 🚀"), "Développeur 東京 🚀");
  });

  it("neutralizes formula injection including leading whitespace & control chars", () => {
    assert.equal(sanitizeCsvCellValue("=SUM(A1:A2)"), "'=SUM(A1:A2)");
    assert.equal(sanitizeCsvCellValue("+cmd|'/c calc'!A0"), "'+cmd|'/c calc'!A0");
    assert.equal(sanitizeCsvCellValue("-1+1"), "'-1+1");
    assert.equal(sanitizeCsvCellValue("@SUM(1,2)"), "'@SUM(1,2)");
    assert.equal(sanitizeCsvCellValue("\t=1+1"), "'\t=1+1");
    assert.equal(sanitizeCsvCellValue("\r\n=1+1"), "'\r\n=1+1");
    assert.equal(sanitizeCsvCellValue("   =HYPERLINK(\"http://evil\")"), "'   =HYPERLINK(\"http://evil\")");
    assert.equal(sanitizeCsvCellValue("\uFEFF=1+1"), "'\uFEFF=1+1");
    // Numeric literals preserved cleanly
    assert.equal(sanitizeCsvCellValue(42), "42");
    assert.equal(sanitizeCsvCellValue(0), "0");
    assert.equal(sanitizeCsvCellValue(-5), "-5");
  });

  it("handles UTF-8 BOM, enforces byte cap (413), and sanitizes filenames/headers", () => {
    const withBom = buildCsvBuffer({ headers: ["A"], rows: [["ok"]], includeBom: true });
    assert.equal(withBom[0], 0xef);
    assert.equal(withBom[1], 0xbb);
    assert.equal(withBom[2], 0xbf);

    const noBom = buildCsvBuffer({ headers: ["A"], rows: [["ok"]], includeBom: false });
    assert.equal(noBom.toString("utf8"), "A\r\nok\r\n");

    assert.throws(
      () => buildCsvBuffer({ headers: ["Data"], rows: [["x".repeat(500)]], maxBytes: 100 }),
      (err) => err.statusCode === 413
    );

    const safe = sanitizeExportFilename('../../evil\r\n"name".csv', "csv");
    assert.ok(!safe.includes(".."));
    assert.ok(!safe.includes("\r"));
    assert.ok(!safe.includes("\n"));
    assert.ok(!safe.includes('"'));
    const cd = buildContentDisposition(safe);
    assert.ok(cd.startsWith("attachment; filename="));
    assert.ok(!cd.includes("\r") && !cd.includes("\n"));
  });
});

describe("Reports, CSV exports, isolation & password-confirmed personal data API", () => {
  let teardown;
  let server;
  let baseUrl;

  before(async () => {
    teardown = await connectIsolatedTestDb("exports");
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

  it("enforces auth, CSRF, empty exports, formula safety, column rules, isolation & personal data security", async () => {
    // Unauthenticated rejected
    const unauth = await fetch(`${baseUrl}/api/reports/summary`, {
      headers: { Origin: "http://localhost:5173" },
    });
    assert.equal(unauth.status, 401);

    const a = createClient(baseUrl);
    await a.initCsrf();
    const regA = await a.req("POST", "/api/auth/register", {
      json: { name: "Alice Exporter", email: `alice-exp-${Date.now()}@example.com`, password: "AlicePassword!123" },
    });
    assert.equal(regA.status, 201);
    const aliceId = regA.data.data.user.id;

    // Missing CSRF rejected on POST export
    const noCsrf = await a.req("POST", "/api/exports/applications", { json: {}, includeCsrf: false });
    assert.equal(noCsrf.status, 403);

    // Empty dataset export succeeds with headers only
    const emptyCsv = await a.req("POST", "/api/exports/applications", { json: {}, rawText: true });
    assert.equal(emptyCsv.status, 200);
    assert.ok(emptyCsv.headers.get("content-type").includes("text/csv"));
    assert.equal(emptyCsv.headers.get("cache-control"), "no-store");
    assert.equal(emptyCsv.headers.get("x-content-type-options"), "nosniff");
    assert.ok(emptyCsv.text.includes("Company,Job Title"));

    // Arbitrary / invalid column rejected
    const badCol = await a.req("POST", "/api/exports/applications", {
      json: { columns: ["owner", "__v", "password"] },
    });
    assert.equal(badCol.status, 400);

    // Upload resume with private text
    const fd = new FormData();
    fd.append(
      "file",
      new Blob([makeDocx("React Node.js TypeScript PostgreSQL SECRET_RESUME_BODY_TEXT 5 years")], {
        type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      }),
      "alice-cv.docx"
    );
    fd.append("title", "Alice Primary Resume");
    const up = await a.req("POST", "/api/resumes", { formData: fd });
    assert.equal(up.status, 201);
    const resumeId = up.data.data._id;

    // Create application with formula-injection payload + private note + JD
    const app1 = await a.req("POST", "/api/applications", {
      json: {
        company: '=SUM(1,2) "EvilCorp"',
        role: "+Software Engineer",
        location: "Bengaluru",
        workMode: "Remote",
        status: "Interview",
        resume: resumeId,
        jobUrl: "https://example.com/job",
        notes: "SUPER_PRIVATE_ALICE_NOTE",
        jobDescription: "Required Qualifications: React, Node.js, TypeScript, PostgreSQL. SUPER_PRIVATE_JD",
      },
    });
    assert.equal(app1.status, 201);
    const app1Id = app1.data.data._id;

    // Create legacy application missing optional fields
    await JobApplication.create({
      owner: aliceId,
      company: "LegacyCo",
      role: "Developer",
      status: "Applied",
    });

    // Create interview + reminder
    const ivStart = new Date(Date.now() + 2 * 24 * 60 * 60 * 1000);
    const ivEnd = new Date(ivStart.getTime() + 60 * 60 * 1000);
    const ivRes = await a.req("POST", "/api/interviews", {
      json: {
        application: app1Id,
        title: "Technical Round",
        roundNumber: 1,
        interviewType: "Technical",
        date: ivStart.toISOString().slice(0, 10),
        startTime: "10:00",
        endTime: "11:00",
        timezone: "UTC",
        meetingMode: "Online",
        meetingUrl: "https://meet.example.com/secret-room",
        interviewerName: "SECRET_INTERVIEWER",
        preparationNotes: "SECRET_PREP_NOTE",
        notes: "SECRET_IV_NOTE",
      },
    });
    assert.equal(ivRes.status, 201, `Interview create failed: ${JSON.stringify(ivRes.data)}`);

    const remRes = await a.req("POST", "/api/reminders", {
      json: {
        title: "Follow up on AliceCo",
        type: "Application Follow-up",
        priority: "High",
        dueDate: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString().slice(0, 10),
        dueTime: "09:00",
        timezone: "UTC",
        applicationId: app1Id,
        description: "SECRET_REM_DESC",
      },
    });
    assert.equal(remRes.status, 201);

    // Run analysis
    const anRes = await a.req("POST", "/api/analyses", {
      json: {
        resumeId,
        applicationId: app1Id,
        jobTitle: "Full Stack Dev",
        company: "AliceCo",
        jobDescription: "Required Qualifications: React, Node.js, TypeScript, PostgreSQL. 3+ years experience.",
      },
    });
    assert.equal(anRes.status, 201);

    // Snapshot DB counts before exports (verify read-only guarantee)
    const notifBefore = await Notification.countDocuments({ owner: aliceId });
    const remBefore = await Reminder.countDocuments({ owner: aliceId });
    const ivBefore = await Interview.countDocuments({ owner: aliceId });

    // Preview exact count
    const preview = await a.req("POST", "/api/exports/preview", {
      json: { dataset: "applications", filters: { useFilters: true, status: "Interview" } },
    });
    assert.equal(preview.status, 200);
    assert.equal(preview.data.data.exactCount, 1);

    // Applications CSV: default excludes private notes & JD, neutralizes formulas
    const appsCsv = await a.req("POST", "/api/exports/applications", {
      json: { includeSensitive: false },
      rawText: true,
    });
    assert.equal(appsCsv.status, 200);
    assert.ok(appsCsv.text.includes("'=SUM(1,2)"));
    assert.ok(appsCsv.text.includes("'+Software Engineer"));
    assert.ok(!appsCsv.text.includes("SUPER_PRIVATE_ALICE_NOTE"));
    assert.ok(!appsCsv.text.includes("SUPER_PRIVATE_JD"));

    // Opt-in sensitive includes private notes
    const appsSens = await a.req("POST", "/api/exports/applications", {
      json: {
        columns: ["company", "notes", "jobDescription"],
        includeSensitive: true,
      },
      rawText: true,
    });
    assert.equal(appsSens.status, 200);
    assert.ok(appsSens.text.includes("SUPER_PRIVATE_ALICE_NOTE"));
    assert.ok(appsSens.text.includes("SUPER_PRIVATE_JD"));

    // Interviews CSV excludes meetingUrl / interviewerName / notes by default
    const ivCsv = await a.req("POST", "/api/exports/interviews", { json: {}, rawText: true });
    assert.equal(ivCsv.status, 200);
    assert.ok(!ivCsv.text.includes("https://meet.example.com/secret-room"));
    assert.ok(!ivCsv.text.includes("SECRET_INTERVIEWER"));
    assert.ok(!ivCsv.text.includes("SECRET_PREP_NOTE"));

    // Reminders CSV read-only check & excludes description by default
    const remCsv = await a.req("POST", "/api/exports/reminders", { json: {}, rawText: true });
    assert.equal(remCsv.status, 200);
    assert.ok(!remCsv.text.includes("SECRET_REM_DESC"));
    assert.equal(await Notification.countDocuments({ owner: aliceId }), notifBefore);
    assert.equal(await Reminder.countDocuments({ owner: aliceId }), remBefore);
    assert.equal(await Interview.countDocuments({ owner: aliceId }), ivBefore);

    // Resumes metadata CSV NEVER includes extracted text
    const resCsv = await a.req("POST", "/api/exports/resumes", { json: {}, rawText: true });
    assert.equal(resCsv.status, 200);
    assert.ok(resCsv.text.includes("Alice Primary Resume"));
    assert.ok(!resCsv.text.includes("SECRET_RESUME_BODY_TEXT"));

    // Analyses CSV labels Estimated Alignment Score and excludes JD by default
    const anCsv = await a.req("POST", "/api/exports/analyses", { json: {}, rawText: true });
    assert.equal(anCsv.status, 200);
    assert.ok(anCsv.text.includes("Estimated Alignment Score"));
    assert.ok(!anCsv.text.includes("Required Qualifications: React"));

    // Analytics CSV matches report summary
    const repSum = await a.req("GET", "/api/reports/summary?range=30d");
    assert.equal(repSum.status, 200);
    assert.equal(repSum.data.data.analytics.summary.total, 2);
    const analyticsCsv = await a.req("POST", "/api/exports/analytics", {
      json: { filters: { range: "30d" } },
      rawText: true,
    });
    assert.equal(analyticsCsv.status, 200);
    assert.ok(analyticsCsv.text.includes("Total Applications"));

    // Cross-user isolation: Bob registers & exports empty sets
    const b = createClient(baseUrl);
    await b.initCsrf();
    await b.req("POST", "/api/auth/register", {
      json: { name: "Bob Exporter", email: `bob-exp-${Date.now()}@example.com`, password: "BobPassword!123" },
    });
    const bobApps = await b.req("POST", "/api/exports/applications", {
      json: { includeSensitive: true, columns: ["company", "notes"] },
      rawText: true,
    });
    assert.equal(bobApps.status, 200);
    assert.ok(!bobApps.text.includes("EvilCorp"));
    assert.ok(!bobApps.text.includes("SUPER_PRIVATE_ALICE_NOTE"));

    // Personal Data JSON Export: rejects wrong password (401)
    const badPw = await a.req("POST", "/api/exports/personal-data", {
      json: { currentPassword: "WrongPassword!999" },
    });
    assert.equal(badPw.status, 401);

    // Personal Data JSON Export: succeeds & excludes sensitive internals + binary + extractedText
    const pd = await a.req("POST", "/api/exports/personal-data", {
      json: { currentPassword: "AlicePassword!123", includeJobDescriptions: false },
      rawText: true,
    });
    assert.equal(pd.status, 200);
    assert.ok(pd.headers.get("content-type").includes("application/json"));
    const parsed = JSON.parse(pd.text);
    assert.equal(parsed.exportVersion, "1.0.0");
    assert.ok(Array.isArray(parsed.included) && Array.isArray(parsed.excluded));
    assert.equal(parsed.data.applications.length, 2);
    assert.ok(!pd.text.includes("SECRET_RESUME_BODY_TEXT"));
    assert.ok(!pd.text.includes("SUPER_PRIVATE_JD"));
    assert.ok(!pd.text.includes("tokenHash"));
    assert.ok(!pd.text.includes("AlicePassword!123"));
    assert.ok(!("password" in parsed.data.profile));
  });
});
