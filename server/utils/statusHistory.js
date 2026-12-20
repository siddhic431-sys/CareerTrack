const { JobApplication } = require("../models/JobApplication");
const { StatusHistory } = require("../models/StatusHistory");
const { Resume } = require("../models/Resume");
const { withTransaction } = require("./transaction");
const { syncApplicationFollowUpReminder } = require("./reminders");

/**
 * Records the initial status event when a brand new application is created.
 */
const recordInitialHistory = async (application, session = null) => {
  const opts = session ? { session } : undefined;
  const [created] = await StatusHistory.create(
    [
      {
        application: application._id,
        owner: application.owner,
        fromStatus: null,
        toStatus: application.status,
        source: "created",
        isBaseline: false,
        transitionedAt: new Date(),
      },
    ],
    opts
  );
  return created;
};

/**
 * Atomically updates an application's status (and optional extra fields from PATCH /:id)
 * inside a MongoDB transaction so JobApplication and StatusHistory stay strictly consistent.
 */
const transitionApplicationAtomic = async ({
  appId,
  ownerId,
  toStatus,
  expectedStatus,
  expectedVersion,
  source = "status_api",
  extraSet = null,
}) => {
  return withTransaction(async (session) => {
    const current = await JobApplication.findOne({ _id: appId, owner: ownerId })
      .session(session)
      .lean();
    if (!current) {
      return { kind: "not_found" };
    }

    // Write-lock any linked resume inside the transaction to serialize against concurrent deleteResume
    if (extraSet && extraSet.resume) {
      const touchedResume = await Resume.findOneAndUpdate(
        { _id: extraSet.resume, owner: ownerId },
        { $set: { lastLinkedAt: new Date() } },
        { returnDocument: "after", projection: { _id: 1 }, session }
      );
      if (!touchedResume) {
        return { kind: "resume_not_found" };
      }
    }

    const currentVersion =
      typeof current.statusVersion === "number" ? current.statusVersion : 0;

    // Explicit optimistic concurrency check against client's last-known snapshot
    if (expectedStatus !== undefined && expectedStatus !== current.status) {
      return { kind: "conflict", current };
    }
    if (expectedVersion !== undefined && expectedVersion !== currentVersion) {
      return { kind: "conflict", current };
    }

    // No status change -> do NOT create a duplicate history event
    if (toStatus === current.status) {
      if (extraSet && Object.keys(extraSet).length > 0) {
        const updatedFields = await JobApplication.findOneAndUpdate(
          { _id: appId, owner: ownerId },
          { $set: extraSet },
          { returnDocument: "after", runValidators: true, session }
        ).lean();
        if (!updatedFields) return { kind: "not_found" };
        await syncApplicationFollowUpReminder(updatedFields, session);
        return { kind: "updated_without_transition", application: updatedFields };
      }
      return { kind: "unchanged", application: current };
    }

    // Atomic conditional update guarded by current status and version
    const conditionalFilter = {
      _id: appId,
      owner: ownerId,
      status: current.status,
    };
    if (current.statusVersion === undefined) {
      conditionalFilter.$or = [
        { statusVersion: 0 },
        { statusVersion: { $exists: false } },
      ];
    } else {
      conditionalFilter.statusVersion = currentVersion;
    }

    const setPayload = { ...(extraSet || {}), status: toStatus };
    const updated = await JobApplication.findOneAndUpdate(
      conditionalFilter,
      { $set: setPayload, $inc: { statusVersion: 1 } },
      { returnDocument: "after", runValidators: true, session }
    ).lean();

    if (!updated) {
      const latest = await JobApplication.findOne({ _id: appId, owner: ownerId })
        .session(session)
        .lean();
      if (!latest) return { kind: "not_found" };
      return { kind: "conflict", current: latest };
    }

    const now = new Date();

    // Check if this is a legacy application lacking prior history
    const existingHistory = await StatusHistory.exists({
      application: appId,
      owner: ownerId,
    }).session(session);

    if (!existingHistory) {
      await StatusHistory.create(
        [
          {
            application: appId,
            owner: ownerId,
            fromStatus: null,
            toStatus: current.status,
            source: "baseline",
            isBaseline: true,
            transitionedAt: new Date(now.getTime() - 1),
          },
        ],
        { session }
      );
    }

    const [event] = await StatusHistory.create(
      [
        {
          application: appId,
          owner: ownerId,
          fromStatus: current.status,
          toStatus,
          source,
          isBaseline: false,
          transitionedAt: now,
        },
      ],
      { session }
    );

    // Reconcile automatic follow-up reminder atomically (e.g., dismiss on close / reopen on restore)
    await syncApplicationFollowUpReminder(updated, session);

    return { kind: "updated", application: updated, event: event.toObject() };
  });
};

/**
 * Fetches owner-scoped status transition history for an application.
 */
const fetchApplicationHistory = async (appId, ownerId) => {
  const app = await JobApplication.findOne({ _id: appId, owner: ownerId })
    .select("_id status statusVersion createdAt")
    .lean();

  if (!app) return null;

  const events = await StatusHistory.find({ application: appId, owner: ownerId })
    .sort({ transitionedAt: -1, _id: -1 })
    .lean();

  const hasBaseline = events.some((event) => event.isBaseline);
  const isLegacy = events.length === 0 || hasBaseline;

  return {
    applicationId: app._id,
    currentStatus: app.status,
    statusVersion: typeof app.statusVersion === "number" ? app.statusVersion : 0,
    hasBaseline,
    isLegacy,
    events,
  };
};

module.exports = {
  recordInitialHistory,
  transitionApplicationAtomic,
  fetchApplicationHistory,
};
