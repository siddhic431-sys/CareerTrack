const assert = require("node:assert/strict");
const path = require("node:path");
const { after, before, describe, it } = require("node:test");
const dotenv = require("dotenv");
const mongoose = require("mongoose");

dotenv.config({ path: path.join(__dirname, "..", ".env"), quiet: true });
const hasLiveDb = Boolean(process.env.MONGO_URI && process.env.JWT_SECRET);

class CookieJar {
  constructor() {
    this.cookies = new Map();
  }
  capture(res) {
    const list = res.headers.getSetCookie ? res.headers.getSetCookie() : [];
    for (const raw of list) {
      const [pair] = raw.split(";").map((s) => s.trim());
      const eq = pair.indexOf("=");
      if (eq === -1) continue;
      const name = pair.slice(0, eq);
      const val = pair.slice(eq + 1);
      if (!val) this.cookies.delete(name);
      else this.cookies.set(name, val);
    }
  }
  get(name) {
    return this.cookies.get(name) || null;
  }
  header() {
    return Array.from(this.cookies.entries())
      .map(([k, v]) => `${k}=${v}`)
      .join("; ");
  }
}

describe(
  "Kanban board, optimistic concurrency & status transition history",
  { skip: !hasLiveDb ? "MONGO_URI or JWT_SECRET not configured" : false },
  () => {
    let httpServer;
    let baseUrl;
    const runId = Date.now();
    const userAEmail = `kb-a-${runId}@example.com`;
    const userBEmail = `kb-b-${runId}@example.com`;
    const password = "KanbanHistoryPassword!2026";
    const createdUserIds = [];
    const createdAppIds = [];

    const req = async (jar, method, urlPath, { body, skipCsrf = false } = {}) => {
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

    before(async () => {
      await mongoose.connect(process.env.MONGO_URI);
      const { StatusHistory } = require("../models/StatusHistory");
      const { Reminder } = require("../models/Reminder");
      const { Notification } = require("../models/Notification");
      await Promise.all([StatusHistory.init(), Reminder.init(), Notification.init()]);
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
      const appObjIds = createdAppIds.map((id) => new mongoose.Types.ObjectId(id));
      const userObjIds = createdUserIds.map((id) => new mongoose.Types.ObjectId(id));
      if (appObjIds.length > 0) {
        await mongoose.connection.collection("status_history").deleteMany({
          application: { $in: appObjIds },
        });
        await mongoose.connection.collection("job_applications").deleteMany({
          _id: { $in: appObjIds },
        });
      }
      if (userObjIds.length > 0) {
        await mongoose.connection.collection("notifications").deleteMany({ owner: { $in: userObjIds } });
        await mongoose.connection.collection("reminders").deleteMany({ owner: { $in: userObjIds } });
        await mongoose.connection.collection("status_history").deleteMany({
          owner: { $in: userObjIds },
        });
        await mongoose.connection.collection("refresh_sessions").deleteMany({
          user: { $in: userObjIds },
        });
        await mongoose.connection.collection("users").deleteMany({
          _id: { $in: userObjIds },
        });
      }
      if (httpServer) await new Promise((resolve) => httpServer.close(resolve));
      await mongoose.connection.close();
    });

    it("protects board, status, and history endpoints with auth & CSRF", async () => {
      const fakeId = "507f1f77bcf86cd799439011";
      assert.equal((await req(new CookieJar(), "GET", "/api/applications/board")).status, 401);
      assert.equal((await req(new CookieJar(), "GET", `/api/applications/${fakeId}/history`)).status, 401);
      assert.equal(
        (await req(new CookieJar(), "PATCH", `/api/applications/${fakeId}/status`, { body: { status: "Applied" }, skipCsrf: true })).status,
        403
      );
    });

    it("records initial/edit/kanban history, prevents duplicates, handles concurrency & cleans up on delete", async () => {
      const jarA = new CookieJar();
      await req(jarA, "GET", "/api/auth/csrf");
      const regA = await req(jarA, "POST", "/api/auth/register", {
        body: { name: "Kanban A", email: userAEmail, password },
      });
      const userAId = regA.json.data.user.id;
      createdUserIds.push(userAId);

      const jarB = new CookieJar();
      await req(jarB, "GET", "/api/auth/csrf");
      const regB = await req(jarB, "POST", "/api/auth/register", {
        body: { name: "Kanban B", email: userBEmail, password },
      });
      createdUserIds.push(regB.json.data.user.id);

      // Invalid status & ID checks
      assert.equal(
        (await req(jarA, "PATCH", "/api/applications/bad-id/status", { body: { status: "Applied", expectedVersion: 0 } })).status,
        400
      );

      // Missing concurrency guard rejected with 400 (cannot bypass stale-update protection)
      const createdCheckGuard = await req(jarA, "POST", "/api/applications", {
        body: { company: "Board Co", role: "FE Eng", status: "Saved", workMode: "Remote" },
      });
      assert.equal(createdCheckGuard.status, 201);
      const appId = createdCheckGuard.json.data._id;
      createdAppIds.push(appId);
      assert.equal(createdCheckGuard.json.data.statusVersion, 0);

      assert.equal(
        (await req(jarA, "PATCH", `/api/applications/${appId}/status`, { body: { status: "Applied" } })).status,
        400
      );

      const hist1 = await req(jarA, "GET", `/api/applications/${appId}/history`);
      assert.equal(hist1.status, 200);
      assert.equal(hist1.json.data.isLegacy, false);
      assert.equal(hist1.json.data.events.length, 1);
      assert.equal(hist1.json.data.events[0].source, "created");
      assert.equal(hist1.json.data.events[0].fromStatus, null);
      assert.equal(hist1.json.data.events[0].toStatus, "Saved");

      // Invalid status rejected
      const badStatus = await req(jarA, "PATCH", `/api/applications/${appId}/status`, {
        body: { status: "Hired", expectedVersion: 0 },
      });
      assert.equal(badStatus.status, 400);

      // Cross-user status update & history access return 404
      assert.equal(
        (await req(jarB, "PATCH", `/api/applications/${appId}/status`, { body: { status: "Applied", expectedVersion: 0 } })).status,
        404
      );
      assert.equal((await req(jarB, "GET", `/api/applications/${appId}/history`)).status, 404);

      // 2. Unchanged status -> NO duplicate history event
      const sameMove = await req(jarA, "PATCH", `/api/applications/${appId}/status`, {
        body: { status: "Saved", expectedStatus: "Saved", expectedVersion: 0, source: "kanban" },
      });
      assert.equal(sameMove.status, 200);
      assert.equal(sameMove.json.unchanged, true);
      assert.equal((await req(jarA, "GET", `/api/applications/${appId}/history`)).json.data.events.length, 1);

      // 3. Kanban move Saved -> Applied (increments statusVersion to 1)
      const move1 = await req(jarA, "PATCH", `/api/applications/${appId}/status`, {
        body: { status: "Applied", expectedStatus: "Saved", expectedVersion: 0, source: "kanban" },
      });
      assert.equal(move1.status, 200);
      assert.equal(move1.json.data.status, "Applied");
      assert.equal(move1.json.data.statusVersion, 1);

      // 4. Stale concurrent update using old version 0 -> 409 Conflict!
      const staleMove = await req(jarA, "PATCH", `/api/applications/${appId}/status`, {
        body: { status: "Rejected", expectedStatus: "Saved", expectedVersion: 0, source: "kanban" },
      });
      assert.equal(staleMove.status, 409);
      assert.equal(staleMove.json.data.currentStatus, "Applied");
      assert.equal(staleMove.json.data.currentVersion, 1);

      // 5. Normal edit PATCH /:id changing status Applied -> Interview records source="edit"
      const editMove = await req(jarA, "PATCH", `/api/applications/${appId}`, {
        body: { status: "Interview", notes: "Round 1 booked" },
      });
      assert.equal(editMove.status, 200);
      assert.equal(editMove.json.data.statusVersion, 2);

      // Verify full history & consistency
      const hist2 = (await req(jarA, "GET", `/api/applications/${appId}/history`)).json.data;
      assert.equal(hist2.currentStatus, "Interview");
      assert.equal(hist2.events.length, 3);
      assert.equal(hist2.events[0].source, "edit");
      assert.equal(hist2.events[0].fromStatus, "Applied");
      assert.equal(hist2.events[0].toStatus, "Interview");
      assert.equal(hist2.events[1].source, "kanban");

      // 6. Verify board pagination & Dashboard/Analytics sync
      const boardRes = await req(jarA, "GET", "/api/applications/board?limitPerColumn=1");
      assert.equal(boardRes.status, 200);
      assert.ok(boardRes.headers.get("cache-control")?.includes("no-store"));
      const interviewCol = boardRes.json.data.columns.find((c) => c.status === "Interview");
      assert.equal(interviewCol.total, 1);
      assert.equal(interviewCol.loaded, 1);
      const statsRes = (await req(jarA, "GET", "/api/applications/stats")).json.data;
      assert.equal(statsRes.byStatus.Interview, 1);
      assert.equal(statsRes.byStatus.Saved, 0);

      // 7. Legacy application compatibility (inserted directly without statusVersion or history)
      const legacyInsert = await mongoose.connection.collection("job_applications").insertOne({
        owner: new mongoose.Types.ObjectId(userAId),
        company: "Legacy Inc",
        role: "Dev",
        location: "",
        workMode: "Onsite",
        status: "Applied",
        appliedDate: null,
        salary: "",
        jobUrl: "",
        contactName: "",
        contactEmail: "",
        notes: "",
        nextFollowUpDate: null,
        createdAt: new Date(),
        updatedAt: new Date(),
      });
      const legacyId = String(legacyInsert.insertedId);
      createdAppIds.push(legacyId);

      const legacyHistBefore = (await req(jarA, "GET", `/api/applications/${legacyId}/history`)).json.data;
      assert.equal(legacyHistBefore.isLegacy, true);
      assert.equal(legacyHistBefore.events.length, 0);

      const legacyMove = await req(jarA, "PATCH", `/api/applications/${legacyId}/status`, {
        body: { status: "Offer", expectedStatus: "Applied", expectedVersion: 0, source: "kanban" },
      });
      assert.equal(legacyMove.status, 200);
      const legacyHistAfter = (await req(jarA, "GET", `/api/applications/${legacyId}/history`)).json.data;
      assert.equal(legacyHistAfter.hasBaseline, true);
      assert.equal(legacyHistAfter.events.length, 2);
      assert.equal(legacyHistAfter.events[0].toStatus, "Offer");
      assert.equal(legacyHistAfter.events[1].isBaseline, true);
      assert.equal(legacyHistAfter.events[1].source, "baseline");
      assert.equal(legacyHistAfter.events[1].toStatus, "Applied");

      // 8. Delete application -> removes associated status history records (no orphans!)
      const del = await req(jarA, "DELETE", `/api/applications/${appId}`);
      assert.equal(del.status, 200);
      const orphaned = await mongoose.connection.collection("status_history").countDocuments({
        application: new mongoose.Types.ObjectId(appId),
      });
      assert.equal(orphaned, 0, "Deleting application must clean up all associated StatusHistory events");
    });
  }
);
