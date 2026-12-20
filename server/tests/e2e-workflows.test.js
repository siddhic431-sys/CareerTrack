const assert = require("node:assert/strict");
const zlib = require("node:zlib");
const { after, before, describe, it } = require("node:test");
const { connectIsolatedTestDb } = require("./helpers/testDb");
const { User } = require("../models/User");
const { RefreshSession } = require("../models/RefreshSession");
const { JobApplication } = require("../models/JobApplication");
const { StatusHistory } = require("../models/StatusHistory");
const { Interview } = require("../models/Interview");
const { Reminder } = require("../models/Reminder");
const { Notification } = require("../models/Notification");
const { Resume } = require("../models/Resume");
const { ResumeFile } = require("../models/ResumeFile");
const { ResumeQuota } = require("../models/ResumeQuota");
const { ResumeAnalysis } = require("../models/ResumeAnalysis");
const { AnalysisQuota } = require("../models/AnalysisQuota");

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
  const req = async (method, urlPath, { json, formData, rawText = false } = {}) => {
    const h = { Origin: "http://localhost:5173" };
    if (cookies.size) h.Cookie = cookieHeader();
    if (method !== "GET" && csrf) h["x-csrf-token"] = csrf;
    let body;
    if (json !== undefined) {
      h["Content-Type"] = "application/json";
      body = JSON.stringify(json);
    } else if (formData) {
      body = formData;
    }
    const res = await fetch(`${baseUrl}${urlPath}`, { method, headers: h, body });
    storeCookies(res);
    if (rawText) {
      return { status: res.status, headers: res.headers, text: await res.text() };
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

describe("Cross-feature E2E workflows (A–D) with cross-user isolation", () => {
  let teardown;
  let server;
  let baseUrl;
  let alice;
  let bob;
  let aliceId;
  let aliceEmail;

  before(async () => {
    teardown = await connectIsolatedTestDb("e2eworkflows");
    const { createApp } = require("../server");
    const app = createApp();
    server = await new Promise((resolve) => {
      const s = app.listen(0, "127.0.0.1", () => resolve(s));
    });
    baseUrl = `http://127.0.0.1:${server.address().port}`;

    alice = createClient(baseUrl);
    await alice.initCsrf();
    aliceEmail = `e2e-alice-${Date.now()}@example.com`;
    const regA = await alice.req("POST", "/api/auth/register", {
      json: { name: "Alice E2E", email: aliceEmail, password: "AlicePassword!123" },
    });
    assert.equal(regA.status, 201);
    aliceId = regA.data.data.user.id;

    bob = createClient(baseUrl);
    await bob.initCsrf();
    const regB = await bob.req("POST", "/api/auth/register", {
      json: { name: "Bob E2E", email: `e2e-bob-${Date.now()}@example.com`, password: "BobPassword!123" },
    });
    assert.equal(regB.status, 201);
  });

  after(async () => {
    if (server) {
      server.closeAllConnections?.();
      await new Promise((r) => server.close(r));
    }
    if (teardown) await teardown();
  });

  it("Workflow A: app -> Kanban move -> history -> interview -> auto reminders -> analytics -> CSV export", async () => {
    const appRes = await alice.req("POST", "/api/applications", {
      json: { company: "WorkflowCo", role: "Full Stack Engineer", status: "Applied", workMode: "Remote" },
    });
    assert.equal(appRes.status, 201);
    const appId = appRes.data.data._id;

    // Cross-user read attempt by Bob MUST return 404
    const bobRead = await bob.req("GET", `/api/applications/${appId}`);
    assert.equal(bobRead.status, 404);

    // Move through Kanban status with optimistic concurrency guard
    const moveRes = await alice.req("PATCH", `/api/applications/${appId}/status`, {
      json: { status: "Interview", expectedVersion: 0, source: "kanban" },
    });
    assert.equal(moveRes.status, 200);

    const hist = await alice.req("GET", `/api/applications/${appId}/history`);
    assert.equal(hist.status, 200);
    assert.ok(hist.data.data.events.length >= 2);

    // Schedule interview 3 days in future -> auto reminders created
    const futureDate = new Date(Date.now() + 3 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
    const ivRes = await alice.req("POST", "/api/interviews", {
      json: {
        application: appId,
        title: "System Design Round",
        roundNumber: 2,
        interviewType: "System Design",
        date: futureDate,
        startTime: "14:00",
        endTime: "15:00",
        timezone: "UTC",
        meetingMode: "Online",
      },
    });
    assert.equal(ivRes.status, 201);
    const ivId = ivRes.data.data._id;

    const autoRems = await Reminder.find({ owner: aliceId, interview: ivId }).lean();
    assert.ok(autoRems.length >= 1, "Scheduling interview must create automatic reminder(s)");

    // Complete interview
    const compIv = await alice.req("PATCH", `/api/interviews/${ivId}`, {
      json: { status: "Completed", outcome: "Passed", expectedVersion: ivRes.data.data.version },
    });
    assert.equal(compIv.status, 200);

    // Verify Dashboard & Analytics consistency
    const [stats, analytics] = await Promise.all([
      alice.req("GET", "/api/applications/stats"),
      alice.req("GET", "/api/applications/analytics?range=30d"),
    ]);
    assert.equal(stats.data.data.total, 1);
    assert.equal(analytics.data.data.summary.interviews, 1);

    // Export application & interview CSV
    const appCsv = await alice.req("POST", "/api/exports/applications", { json: {}, rawText: true });
    const ivCsv = await alice.req("POST", "/api/exports/interviews", { json: {}, rawText: true });
    assert.equal(appCsv.status, 200);
    assert.equal(ivCsv.status, 200);
    assert.ok(appCsv.text.includes("WorkflowCo"));
    assert.ok(ivCsv.text.includes("System Design Round"));
  });

  it("Workflow B: upload DOCX -> extract -> default -> link -> analyze -> compare -> export -> delete & quota cleanup", async () => {
    const uploadDocx = async (title, text, file) => {
      const fd = new FormData();
      fd.append(
        "file",
        new Blob([makeDocx(text)], {
          type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        }),
        file
      );
      fd.append("title", title);
      return alice.req("POST", "/api/resumes", { formData: fd });
    };

    const up1 = await uploadDocx("Resume v1", "React Node.js TypeScript PostgreSQL Docker 4 years", "v1.docx");
    const up2 = await uploadDocx("Resume v2", "Python Django Flask AWS Kubernetes 3 years", "v2.docx");
    assert.equal(up1.status, 201);
    assert.equal(up2.status, 201);
    assert.equal(up1.data.data.extractionStatus, "Ready");
    const r1 = up1.data.data._id;
    const r2 = up2.data.data._id;

    // Cross-user resume download blocked
    const bobDl = await bob.req("GET", `/api/resumes/${r1}/download`, { rawText: true });
    assert.equal(bobDl.status, 404);

    // Set r2 default
    const setDef = await alice.req("PATCH", `/api/resumes/${r2}/default`, { json: {} });
    assert.equal(setDef.status, 200);

    // Link r1 to a new application
    const appRes = await alice.req("POST", "/api/applications", {
      json: { company: "ResumeLinkCo", role: "Frontend Dev", status: "Applied", workMode: "Hybrid", resume: r1 },
    });
    assert.equal(appRes.status, 201);
    const appId = appRes.data.data._id;

    // Analyze r1 & compare r1 vs r2
    const jd = "Required Qualifications: React, Node.js, TypeScript, PostgreSQL, Docker. 3+ years experience.";
    const anRes = await alice.req("POST", "/api/analyses", {
      json: { resumeId: r1, applicationId: appId, jobTitle: "Frontend Dev", company: "ResumeLinkCo", jobDescription: jd },
    });
    assert.equal(anRes.status, 201);

    const cmp = await alice.req("POST", "/api/analyses/compare", {
      json: { resumeIds: [r1, r2], jobTitle: "Frontend Dev", company: "ResumeLinkCo", jobDescription: jd },
    });
    assert.equal(cmp.status, 200);
    assert.equal(cmp.data.data.comparisons.length, 2);

    // Export analysis CSV
    const anCsv = await alice.req("POST", "/api/exports/analyses", { json: {}, rawText: true });
    assert.equal(anCsv.status, 200);
    assert.ok(anCsv.text.includes("Estimated Alignment Score"));

    // Delete r1 -> app preserved with resume=null, analyses removed, quotas decremented
    const delR1 = await alice.req("DELETE", `/api/resumes/${r1}`);
    assert.equal(delR1.status, 200);

    const appAfter = await JobApplication.findById(appId).lean();
    assert.ok(appAfter, "Deleting resume must NOT delete linked application");
    assert.equal(appAfter.resume, null);

    assert.equal(await ResumeAnalysis.countDocuments({ owner: aliceId, resume: r1 }), 0);
    assert.equal((await AnalysisQuota.findOne({ owner: aliceId }).lean())?.count || 0, 0);
    assert.equal((await ResumeQuota.findOne({ owner: aliceId }).lean())?.fileCount || 0, 1);
  });

  it("Workflow C: follow-up -> auto reminder -> notify -> snooze -> complete -> metric exclusion -> reschedule", async () => {
    const today = new Date().toISOString().slice(0, 10);
    const appRes = await alice.req("POST", "/api/applications", {
      json: {
        company: "FollowUpCo",
        role: "Backend Dev",
        status: "Applied",
        workMode: "Remote",
        nextFollowUpDate: today,
      },
    });
    assert.equal(appRes.status, 201);
    const appId = appRes.data.data._id;

    const rem = await Reminder.findOne({ owner: aliceId, application: appId, source: "application_followup" }).lean();
    assert.ok(rem, "Follow-up date must auto-create follow-up reminder");

    // Reconcile notifications (should not crash or duplicate)
    const notif1 = await alice.req("POST", "/api/notifications/reconcile", { json: {} });
    assert.equal(notif1.status, 200);

    // Snooze then complete
    const snz = await alice.req("PATCH", `/api/reminders/${rem._id}/snooze`, {
      json: { preset: "1h", expectedVersion: rem.version },
    });
    assert.equal(snz.status, 200);

    const comp = await alice.req("PATCH", `/api/reminders/${rem._id}/complete`, {
      json: { action: "complete", expectedVersion: snz.data.data.version },
    });
    assert.equal(comp.status, 200);

    // Settled follow-up excluded from Dashboard upcoming follow-up count
    const statsAfter = await alice.req("GET", "/api/applications/stats");
    const hasSettled = statsAfter.data.data.upcomingFollowUpsList.some((x) => x.company === "FollowUpCo");
    assert.equal(hasSettled, false);

    // Change follow-up date -> restores same deduplicated reminder
    const nextDate = new Date(Date.now() + 5 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
    const patchApp = await alice.req("PATCH", `/api/applications/${appId}`, {
      json: { nextFollowUpDate: nextDate },
    });
    assert.equal(patchApp.status, 200);
    const restored = await Reminder.find({ owner: aliceId, application: appId, source: "application_followup" }).lean();
    assert.equal(restored.length, 1, "Rescheduling follow-up must reuse deduplicated reminder");
    assert.equal(restored[0].status, "Pending");
  });

  it("Workflow D: profile/TZ/appearance -> personal data export -> password change -> session invalidation -> atomic delete", async () => {
    const prof = await alice.req("PATCH", "/api/auth/profile", {
      json: { headline: "Full Stack Dev", avatarColor: "violet" },
    });
    assert.equal(prof.status, 200);

    const prefs = await alice.req("PATCH", "/api/auth/preferences", {
      json: { timezone: "Asia/Kolkata", appearance: "dark", weeklyGoal: 12 },
    });
    assert.equal(prefs.status, 200);
    assert.equal(prefs.data.data.user.appearance, "dark");

    // Personal data JSON export
    const pd = await alice.req("POST", "/api/exports/personal-data", {
      json: { currentPassword: "AlicePassword!123" },
      rawText: true,
    });
    assert.equal(pd.status, 200);
    const parsed = JSON.parse(pd.text);
    assert.equal(parsed.data.preferences.appearance, "dark");
    assert.ok(!("password" in parsed.data.profile));

    // Change password -> invalidates old session immediately
    const chPw = await alice.req("POST", "/api/auth/change-password", {
      json: { currentPassword: "AlicePassword!123", newPassword: "NewAlicePassword!456" },
    });
    assert.equal(chPw.status, 200);

    const meAfterPw = await alice.req("GET", "/api/auth/me");
    assert.equal(meAfterPw.status, 401);

    // Re-login with new password & delete account permanently
    await alice.initCsrf();
    const login2 = await alice.req("POST", "/api/auth/login", {
      json: { email: aliceEmail, password: "NewAlicePassword!456" },
    });
    assert.equal(login2.status, 200);

    const delAcc = await alice.req("DELETE", "/api/auth/account", {
      json: { currentPassword: "NewAlicePassword!456", confirmation: "DELETE MY ACCOUNT" },
    });
    assert.equal(delAcc.status, 200);

    // Assert ALL 12 collections have ZERO remaining documents for deleted account
    const counts = await Promise.all([
      User.countDocuments({ _id: aliceId }),
      RefreshSession.countDocuments({ user: aliceId }),
      JobApplication.countDocuments({ owner: aliceId }),
      StatusHistory.countDocuments({ owner: aliceId }),
      Interview.countDocuments({ owner: aliceId }),
      Reminder.countDocuments({ owner: aliceId }),
      Notification.countDocuments({ owner: aliceId }),
      Resume.countDocuments({ owner: aliceId }),
      ResumeFile.countDocuments({ owner: aliceId }),
      ResumeQuota.countDocuments({ owner: aliceId }),
      ResumeAnalysis.countDocuments({ owner: aliceId }),
      AnalysisQuota.countDocuments({ owner: aliceId }),
    ]);
    assert.deepEqual(counts, [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
  });
});
