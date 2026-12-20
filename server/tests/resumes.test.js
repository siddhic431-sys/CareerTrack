const assert = require("node:assert/strict");
const zlib = require("node:zlib");
const { after, before, describe, it } = require("node:test");
const mongoose = require("mongoose");
const { connectIsolatedTestDb } = require("./helpers/testDb");
const { sanitizeFilename, validateUploadedResume } = require("../utils/resumeSecurity");

/**
 * Minimal pure-Node ZIP builder (CRC32 + STORE) for crafting valid & adversarial synthetic DOCX files.
 */
const crcTable = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[i] = c >>> 0;
  }
  return table;
})();

const crc32 = (buf) => {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = crcTable[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};

const buildZip = (entries) => {
  const localParts = [];
  const centralParts = [];
  let offset = 0;

  for (const { name, data, deflate = false } of entries) {
    const nameBuf = Buffer.from(name, "utf8");
    const rawBuf = Buffer.isBuffer(data) ? data : Buffer.from(data, "utf8");
    const compBuf = deflate ? zlib.deflateRawSync(rawBuf) : rawBuf;
    const method = deflate ? 8 : 0;
    const crc = crc32(rawBuf);

    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0, 6);
    local.writeUInt16LE(method, 8);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(compBuf.length, 18);
    local.writeUInt32LE(rawBuf.length, 22);
    local.writeUInt16LE(nameBuf.length, 26);
    localParts.push(local, nameBuf, compBuf);

    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(method, 10);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(compBuf.length, 20);
    central.writeUInt32LE(rawBuf.length, 24);
    central.writeUInt16LE(nameBuf.length, 28);
    central.writeUInt32LE(offset, 42);
    centralParts.push(central, nameBuf);

    offset += 30 + nameBuf.length + compBuf.length;
  }

  const centralBuf = Buffer.concat(centralParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(centralBuf.length, 12);
  eocd.writeUInt32LE(offset, 16);

  return Buffer.concat([...localParts, centralBuf, eocd]);
};

const makeValidDocx = (text = "Synthetic Developer Resume React Nodejs") =>
  buildZip([
    { name: "[Content_Types].xml", data: '<?xml version="1.0"?><Types></Types>' },
    {
      name: "word/document.xml",
      data: `<?xml version="1.0"?><w:document><w:body><w:p><w:r><w:t>${text}</w:t></w:r></w:p></w:body></w:document>`,
    },
  ]);

const makeMinimalPdf = (tag = "SYNTHETIC_PDF") =>
  Buffer.from(
    `%PDF-1.4\n1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj\n2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj\n3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 300 144] /Contents 4 0 R >> endobj\n4 0 obj << /Length 44 >> stream\nBT /F1 12 Tf 20 80 Td (${tag}) Tj ET\nendstream endobj\nxref\n0 5\n0000000000 65535 f \ntrailer << /Size 5 /Root 1 0 R >>\nstartxref\n250\n%%EOF\n`,
    "ascii"
  );

describe("Resume upload security validation (offline)", () => {
  it("sanitizes traversal sequences, control chars, and unsafe filename characters", () => {
    assert.equal(sanitizeFilename("../../etc/passwd.pdf"), "passwd.pdf");
    assert.equal(sanitizeFilename('..\\evil\r\n"name?.docx'), "evil___name_.docx");
  });

  it("rejects empty files, invalid signatures, extensions, macros, and zip bombs", async () => {
    await assert.rejects(() => validateUploadedResume({ buffer: Buffer.alloc(0), originalname: "a.pdf" }));
    await assert.rejects(() => validateUploadedResume({ buffer: Buffer.from("MZ fake exe"), originalname: "run.exe" }));
    await assert.rejects(() => validateUploadedResume({ buffer: Buffer.from("not really a pdf at all"), originalname: "fake.pdf" }));
    await assert.rejects(() => validateUploadedResume({ buffer: Buffer.from("not really a zip archive at all!"), originalname: "fake.docx" }));

    // Macro-enabled DOCX containing vbaProject.bin rejected
    const macroDocx = buildZip([
      { name: "[Content_Types].xml", data: "<Types/>" },
      { name: "word/document.xml", data: "<w:document/>" },
      { name: "word/vbaProject.bin", data: "macro" },
    ]);
    await assert.rejects(() => validateUploadedResume({ buffer: macroDocx, originalname: "macro.docx" }));

    // High-compression zip bomb rejected
    const bombDocx = buildZip([
      { name: "[Content_Types].xml", data: "<Types/>" },
      { name: "word/document.xml", data: Buffer.alloc(500 * 1024, 0x41), deflate: true },
    ]);
    await assert.rejects(() => validateUploadedResume({ buffer: bombDocx, originalname: "bomb.docx" }));

    // Oversized (>2 MB) rejected with 413
    const huge = Buffer.alloc(2 * 1024 * 1024 + 10, 0x25);
    await assert.rejects(
      () => validateUploadedResume({ buffer: huge, originalname: "huge.pdf" }),
      (err) => err.statusCode === 413
    );
  });
});

class CookieJar {
  constructor() {
    this.cookies = new Map();
  }
  capture(res) {
    const list = res.headers.getSetCookie ? res.headers.getSetCookie() : [];
    for (const raw of list) {
      const [pair, ...attrs] = raw.split(";").map((s) => s.trim());
      const eq = pair.indexOf("=");
      if (eq === -1) continue;
      const name = pair.slice(0, eq);
      const val = pair.slice(eq + 1);
      const isCleared = !val || attrs.some((a) => /^max-age=0$/i.test(a));
      if (isCleared) this.cookies.delete(name);
      else this.cookies.set(name, val);
    }
  }
  get(name) {
    return this.cookies.get(name) || null;
  }
  header() {
    return Array.from(this.cookies.entries()).map(([k, v]) => `${k}=${v}`).join("; ");
  }
}

describe("Resume Management API, quotas, isolation, linking & cascade integration", () => {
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

  const uploadReq = async (jar, { filename, buffer, mime = "application/octet-stream", fields = {}, skipCsrf = false }) => {
    const fd = new FormData();
    fd.append("file", new Blob([buffer], { type: mime }), filename);
    for (const [k, v] of Object.entries(fields)) fd.append(k, String(v));
    const headers = {};
    if (jar && jar.header()) headers.Cookie = jar.header();
    if (!skipCsrf && jar && jar.get("ct_csrf")) headers["X-CSRF-Token"] = jar.get("ct_csrf");
    const res = await fetch(`${baseUrl}/api/resumes`, { method: "POST", headers, body: fd });
    if (jar) jar.capture(res);
    return { status: res.status, json: await res.json(), headers: res.headers };
  };

  before(async () => {
    closeTestDb = await connectIsolatedTestDb("resumes");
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

  it("enforces auth, CSRF on multipart uploads, quotas, duplicate isolation, extraction privacy, linking & transactional cleanup", async () => {
    const jarA = new CookieJar();
    await jsonReq(jarA, "GET", "/api/auth/csrf");
    const regA = await jsonReq(jarA, "POST", "/api/auth/register", {
      body: { name: "Resume Alice", email: "res-a@example.com", password: "ResumePassword!2026" },
    });
    const aliceId = regA.json.data.user.id;

    const jarB = new CookieJar();
    await jsonReq(jarB, "GET", "/api/auth/csrf");
    await jsonReq(jarB, "POST", "/api/auth/register", {
      body: { name: "Resume Bob", email: "res-b@example.com", password: "ResumePassword!2026" },
    });

    // Unauthenticated & CSRF check
    assert.equal((await jsonReq(new CookieJar(), "GET", "/api/resumes")).status, 401);
    assert.equal(
      (await uploadReq(jarA, { filename: "a.docx", buffer: makeValidDocx("Test"), skipCsrf: true })).status,
      403
    );

    // 1. Valid DOCX upload (even with wrong browser-provided MIME type — validated by signature & OOXML!)
    const docxBuf = makeValidDocx("Alice Synthetic Full Stack Engineer TypeScript");
    const upDocx = await uploadReq(jarA, {
      filename: "../evil/alice-fs.docx",
      buffer: docxBuf,
      mime: "application/octet-stream",
      fields: { title: "Full-Stack v1", versionLabel: "v1", targetRole: "Full-Stack Engineer", tags: "React, Node" },
    });
    assert.equal(upDocx.status, 201);
    assert.equal(upDocx.json.data.originalFileName, "alice-fs.docx");
    assert.equal(upDocx.json.data.isDefault, true);
    assert.equal(upDocx.json.data.extractionStatus, "Ready");
    assert.equal(upDocx.json.data.extractedText, undefined); // never leaked in metadata!
    const docxId = upDocx.json.data._id;

    // Explicit text endpoint returns extracted plain text
    const textRes = await jsonReq(jarA, "GET", `/api/resumes/${docxId}/text`);
    assert.equal(textRes.status, 200);
    assert.ok(textRes.json.data.text.includes("TypeScript"));

    // Duplicate upload within Alice's library rejected with 409
    assert.equal(
      (await uploadReq(jarA, { filename: "dup.docx", buffer: docxBuf, fields: { title: "Dup" } })).status,
      409
    );

    // Bob CAN upload the exact same bytes (no cross-account duplicate disclosure!)
    const bobUp = await uploadReq(jarB, { filename: "bob-fs.docx", buffer: docxBuf, fields: { title: "Bob Copy" } });
    assert.equal(bobUp.status, 201);
    const bobResumeId = bobUp.json.data._id;

    // Native binary Buffer stored (not Base64 string)
    const rawFileDoc = await mongoose.connection.collection("resume_files").findOne({
      resume: new mongoose.Types.ObjectId(docxId),
    });
    assert.ok(rawFileDoc.data && rawFileDoc.data._bsontype === "Binary");

    // 2. Valid PDF upload
    const pdfUp = await uploadReq(jarA, {
      filename: "alice-be.pdf",
      buffer: makeMinimalPdf("ALICE_BACKEND"),
      fields: { title: "Backend v1", versionLabel: "v1", targetRole: "Backend Engineer" },
    });
    assert.equal(pdfUp.status, 201);
    const pdfId = pdfUp.json.data._id;

    // Retry extraction endpoint works safely
    const retryRes = await jsonReq(jarA, "POST", `/api/resumes/${docxId}/retry-extraction`);
    assert.equal(retryRes.status, 200);
    assert.equal(retryRes.json.data.extractionStatus, "Ready");

    // 3. Cross-user download/read/update/delete all return 404
    assert.equal((await jsonReq(jarB, "GET", `/api/resumes/${docxId}`)).status, 404);
    assert.equal((await jsonReq(jarB, "GET", `/api/resumes/${docxId}/text`)).status, 404);
    const crossDl = await fetch(`${baseUrl}/api/resumes/${docxId}/download`, {
      headers: { Cookie: jarB.header() },
    });
    assert.equal(crossDl.status, 404);

    // Owner authenticated download returns nosniff + no-store + exact bytes
    const ownerDl = await fetch(`${baseUrl}/api/resumes/${docxId}/download`, {
      headers: { Cookie: jarA.header() },
    });
    assert.equal(ownerDl.status, 200);
    assert.equal(ownerDl.headers.get("x-content-type-options"), "nosniff");
    assert.ok(ownerDl.headers.get("cache-control")?.includes("no-store"));
    const dlBuf = Buffer.from(await ownerDl.arrayBuffer());
    assert.equal(dlBuf.equals(docxBuf), true);

    // 4. Concurrent default switching leaves strictly ONE default resume
    await Promise.all([
      jsonReq(jarA, "PATCH", `/api/resumes/${docxId}/default`),
      jsonReq(jarA, "PATCH", `/api/resumes/${pdfId}/default`),
    ]);
    const defaultCount = await mongoose.connection.collection("resumes").countDocuments({
      owner: new mongoose.Types.ObjectId(aliceId),
      isDefault: true,
    });
    assert.equal(defaultCount, 1);

    // 5. Application linking & cross-user linking prevention
    assert.equal(
      (
        await jsonReq(jarA, "POST", "/api/applications", {
          body: { company: "BadLinkCo", role: "Dev", status: "Applied", workMode: "Remote", resume: bobResumeId },
        })
      ).status,
      404
    );

    const app1 = await jsonReq(jarA, "POST", "/api/applications", {
      body: { company: "GoodLinkCo", role: "SWE", status: "Interview", workMode: "Remote", resume: docxId },
    });
    assert.equal(app1.status, 201);
    const app1Id = app1.json.data._id;

    const detailWithInsights = await jsonReq(jarA, "GET", `/api/resumes/${docxId}`);
    assert.equal(detailWithInsights.json.data.insights.linkedApplications, 1);
    assert.equal(detailWithInsights.json.data.insights.interviewCount, 1);

    // 6. Quota enforcement (max 5 resumes per user) under concurrent uploads
    const extraUploads = await Promise.all([
      uploadReq(jarA, { filename: "r3.pdf", buffer: makeMinimalPdf("R3"), fields: { title: "R3" } }),
      uploadReq(jarA, { filename: "r4.pdf", buffer: makeMinimalPdf("R4"), fields: { title: "R4" } }),
      uploadReq(jarA, { filename: "r5.pdf", buffer: makeMinimalPdf("R5"), fields: { title: "R5" } }),
      uploadReq(jarA, { filename: "r6.pdf", buffer: makeMinimalPdf("R6"), fields: { title: "R6" } }),
    ]);
    const succeededExtras = extraUploads.filter((r) => r.status === 201).length;
    assert.equal(succeededExtras, 3, "Only 3 more uploads should fit into the 5-resume quota");
    assert.equal(
      extraUploads.filter((r) => r.status === 409).length,
      1,
      "6th concurrent upload must be rejected atomically with 409"
    );

    // 7. Deleting resume unlinks application WITHOUT deleting it, and decrements quota
    const delRes = await jsonReq(jarA, "DELETE", `/api/resumes/${docxId}`);
    assert.equal(delRes.status, 200);
    assert.equal(delRes.json.data.unlinkedApplications, 1);
    const appStillExists = await jsonReq(jarA, "GET", `/api/applications/${app1Id}`);
    assert.equal(appStillExists.status, 200);
    assert.equal(appStillExists.json.data.resume, null);

    // Deleting application preserves its linked resume
    const app2 = await jsonReq(jarA, "POST", "/api/applications", {
      body: { company: "KeepResCo", role: "BE", status: "Saved", workMode: "Hybrid", resume: pdfId },
    });
    await jsonReq(jarA, "DELETE", `/api/applications/${app2.json.data._id}`);
    assert.equal((await jsonReq(jarA, "GET", `/api/resumes/${pdfId}`)).status, 200);

    // 8. Transactional account deletion removes ALL resume metadata, files & quota while preserving Bob!
    const accDel = await jsonReq(jarA, "DELETE", "/api/auth/account", {
      body: { currentPassword: "ResumePassword!2026", confirmation: "DELETE MY ACCOUNT" },
    });
    assert.equal(accDel.status, 200);
    const aObj = new mongoose.Types.ObjectId(aliceId);
    assert.equal(await mongoose.connection.collection("resumes").countDocuments({ owner: aObj }), 0);
    assert.equal(await mongoose.connection.collection("resume_files").countDocuments({ owner: aObj }), 0);
    assert.equal(await mongoose.connection.collection("resume_quotas").countDocuments({ owner: aObj }), 0);
    assert.equal((await jsonReq(jarB, "GET", `/api/resumes/${bobResumeId}`)).status, 200);
  });
});
