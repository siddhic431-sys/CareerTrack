# CareerTrack

CareerTrack is a full-stack **Job Application Tracking System** built with React, Vite, Tailwind CSS, Node.js, Express, and MongoDB Atlas. It helps job seekers organize applications, track interview stages, manage follow-up dates, and monitor search progress from a clean, responsive dashboard.

## Features

- **Dashboard Overview:** Live KPI cards (`Total`, `Saved`, `Applied`, `Interviews`, `Offers`, `Rejected`), plus counts for `Assessments`, `Withdrawn`, and `Upcoming follow-ups`, powered by MongoDB aggregation.
- **Full CRUD Management:** Create, view complete details, edit, and delete job applications with accessible modals and confirmation dialogs.
- **Search, Filter, Sort & Pagination:** Debounced search by company, role, or location; filter by status and work mode; sort by supported fields (`asc`/`desc`); server-side pagination.
- **Responsive UI:** Fixed desktop sidebar, slide-over mobile navigation drawer, scrollable data table on tablet/desktop, and clean card layout on mobile.
- **Validation & Security:** Client-side and server-side validation, strict field allowlisting against mass assignment, safe `http://`/`https://` URL checks, centralized error handling, origin-restricted CORS, graceful shutdown, and environment-based credential management.
- **Authentication & Security:** HttpOnly cookie-based authentication with short-lived JWT access tokens (`15m`), rotating revocable refresh sessions stored as SHA-256 hashes in MongoDB (with replay detection), double-submit CSRF protection (`X-CSRF-Token`), Helmet security headers, NoSQL operator injection guards, rate limiting, bcrypt password hashing (12 rounds, 72 UTF-8 byte max), protected React Router routes, and strict per-user `owner` scoping on all `/api/applications` endpoints.

## Technology Stack

| Layer | Technologies |
|---|---|
| **Frontend** | React 19, Vite 8, Tailwind CSS v4, Oxlint |
| **Backend** | Node.js, Express 5, Mongoose 9, `cors`, `dotenv`, `nodemon` |
| **Database** | MongoDB Atlas (`careertrack` database) |

## Project Structure

```text
CareerTrack/
├── .gitignore
├── README.md
├── client/
│   ├── .env.example
│   ├── .gitignore
│   ├── index.html
│   ├── package.json
│   ├── vite.config.js          # Tailwind plugin + /api proxy to localhost:5000
│   └── src/
│       ├── main.jsx
│       ├── index.css           # Tailwind CSS v4 entry & base layer
│       ├── App.jsx             # Main view orchestrator & state management
│       ├── constants/
│       │   └── applications.js # Shared enums, badge mappings & sort options
│       ├── services/
│       │   ├── api.js          # Reusable fetch client with ApiError handling
│       │   └── applications.js # Domain CRUD API helpers
│       ├── utils/
│       │   └── format.js       # Date formatters, URL check & form validators
│       └── components/
│           ├── Sidebar.jsx
│           ├── TopBar.jsx
│           ├── StatsGrid.jsx
│           ├── FilterBar.jsx
│           ├── ApplicationsTable.jsx
│           ├── ApplicationFormModal.jsx
│           ├── ApplicationDetailModal.jsx
│           ├── DeleteConfirmModal.jsx
│           ├── SettingsView.jsx
│           ├── StatusBadge.jsx
│           ├── Toast.jsx
│           └── Icons.jsx
└── server/
    ├── .env.example
    ├── .gitignore
    ├── package.json
    ├── server.js               # Express app, CORS, health route & graceful shutdown
    ├── config/
    │   └── db.js               # Validated MongoDB Atlas connection manager
    ├── models/
    │   └── JobApplication.js   # Mongoose schema, validators & indexes
    ├── middleware/
    │   ├── validateApplication.js # ObjectId & allowlisted payload validation
    │   └── errorHandler.js     # 404 & centralized error middleware
    ├── controllers/
    │   └── applicationController.js
    └── routes/
        └── applicationRoutes.js
```

## Prerequisites

- **Node.js** `20+` (developed on `v24.18.0`)
- **npm** `10+`
- A **MongoDB Atlas** cluster with your current IP address whitelisted under **Network Access**

## Environment Setup

1. **Backend** — copy `server/.env.example` to `server/.env` and fill in your Atlas connection string:

   ```env
   PORT=5000
   NODE_ENV=development
   MONGO_URI=mongodb://<username>:<password>@<cluster-shard-hosts>/careertrack?ssl=true&replicaSet=<replica-set>&authSource=admin
   CLIENT_URL=http://localhost:5173
   JWT_SECRET=replace_with_a_long_random_secret_at_least_32_characters
   ACCESS_TOKEN_EXPIRES_IN=15m
   REFRESH_TOKEN_DAYS=7
   TRUST_PROXY=0
   ```

   > **Important:** Remove any `<` and `>` placeholder brackets around credentials, include `/careertrack` before `?`, generate a strong `JWT_SECRET` (≥ 32 chars, e.g. `node -e "console.log(require('crypto').randomBytes(64).toString('hex'))"`), set `TRUST_PROXY=1` only behind a single trusted reverse proxy, and never commit `.env` files to Git.

2. **Frontend (optional)** — during local development the Vite proxy automatically forwards `/api` requests to `http://localhost:5000`. For production or custom API hosts, copy `client/.env.example` to `client/.env` and set:

   ```env
   VITE_API_URL=https://your-api-domain.com/api
   ```

   Never put database credentials or private keys in frontend environment variables.

## Installation & Development

Install dependencies in both folders:

```bash
cd server
npm install

cd ../client
npm install
```

Run backend and frontend in two separate terminals:

```bash
# Terminal 1 — Backend API (http://localhost:5000)
cd server
npm run dev

# Terminal 2 — Frontend Dev Server (http://localhost:5173)
cd client
npm run dev
```

### Useful Commands

| Folder | Command | Description |
|---|---|---|
| `server/` | `npm run dev` | Start API with `nodemon` auto-reload |
| `server/` | `npm start` | Start API in production mode (`node server.js`) |
| `server/` | `npm test` | Run automated security, auth & data-isolation regression tests (`node --test`) |
| `client/` | `npm run dev` | Start Vite dev server on port `5173` |
| `client/` | `npm run build` | Build production bundle into `client/dist/` |
| `client/` | `npm run preview` | Preview built frontend locally |
| `client/` | `npm run lint` | Run Oxlint checks |

## Frontend Routes & Session Behavior

| Route | Access | Description |
|---|---|---|
| `/` | Redirect | Sends authenticated users to `/dashboard` and guests to `/login` |
| `/login` | Public only | Sign-in form (redirects authenticated users to `/dashboard`) |
| `/register` | Public only | Account creation form with password match & 72-byte validation |
| `/dashboard` | Protected | Personalized dashboard overview, KPIs, 7d/30d chart, recent apps & follow-ups |
| `/applications` | Protected | Dedicated search, filter, sort, pagination & full CRUD management |
| `/kanban` | Protected | Drag-and-drop Kanban board with keyboard/menu movement & per-column loading |
| `/interviews` | Protected | Timezone-aware Interview Calendar (Month, Week, Agenda), scheduling & upcoming panel |
| `/reminders` | Protected | Reminders & Follow-ups management, smart suggestions & notification center |
| `/resumes` | Protected | Private PDF & DOCX Resume Library, previews, versions & application linking |
| `/analyzer` | Protected | Local rule-based Resume & Job Match Analyzer, comparison & history |
| `/analytics` | Protected | Advanced analytics, date filters, weekly goal, insights & follow-up overview |
| `/settings` | Protected | Account security & live backend connection status |
| `*` | Redirect | Unknown routes redirect cleanly to `/dashboard` or `/login` |

### Persistent Session & CSRF Behavior

- **HttpOnly Cookie Sessions:** No authentication tokens are returned in JSON response bodies or stored in `localStorage`/`sessionStorage`. Access tokens (`ct_access`, `Path=/api`, `15m`) and rotating refresh tokens (`ct_refresh`, `Path=/api/auth`, `7d`) use `HttpOnly`, `SameSite=Lax`, and `Secure` automatically when `NODE_ENV=production`.
- **Page Refresh Persistence:** On load, the frontend verifies `GET /api/auth/me` (silently refreshing via single-flight `POST /api/auth/refresh` if the short-lived access cookie expired) so sessions survive browser refreshes cleanly.
- **Rotation & Replay Protection:** Refresh tokens are stored in MongoDB (`refresh_sessions`) only as SHA-256 hashes. Every refresh atomically rotates the token; replaying a previously rotated token revokes the entire session family.
- **Multi-Tab Refresh Note:** Within a single tab, concurrent `401` responses share one refresh request. Across multiple open tabs, simultaneous expiry/refresh requests carry the same cookie and the second tab can trigger replay revocation (signing both tabs out safely). Cross-tab coordination (e.g., Web Locks API / `BroadcastChannel`) can be added if needed.
- **Logout Revocation:** `POST /api/auth/logout` revokes the entire session family server-side, clears all auth/CSRF cookies, and wipes private dashboard state.
- **CSRF Protection:** All state-changing requests (`POST`, `PUT`, `PATCH`, `DELETE`) require a valid double-submit `ct_csrf` cookie + matching `X-CSRF-Token` header (fetched from `GET /api/auth/csrf`) and matching allowed `Origin`.

## API Overview

Base URL: `/api`

### Public Endpoints

| Method | Endpoint | Description |
|---|---|---|
| `GET` | `/` | API welcome response |
| `GET` | `/api/health` | Server & MongoDB connection health check |
| `GET` | `/api/auth/csrf` | Issue or reuse the double-submit CSRF cookie & token |
| `POST` | `/api/auth/register` | Register a new account (CSRF + rate-limited; sets HttpOnly cookies) |
| `POST` | `/api/auth/login` | Log in with email & password (CSRF + rate-limited; sets HttpOnly cookies) |
| `POST` | `/api/auth/refresh` | Rotate refresh token & reissue access cookie (CSRF + rate-limited) |
| `POST` | `/api/auth/logout` | Revoke session family server-side & clear cookies (CSRF) |

### Protected Endpoints

Protected endpoints authenticate via the **`ct_access` HttpOnly cookie** (sent automatically with `credentials: 'include'`). State-changing requests also require the `X-CSRF-Token` header.

| Method | Endpoint | Description |
|---|---|---|
| `GET` | `/api/auth/me` | Return the authenticated user's profile, preferences & avatar settings |
| `GET` | `/api/auth/profile` | Fetch the authenticated user's profile fields |
| `PATCH` | `/api/auth/profile` | Update allowlisted profile fields (`name`, `headline`, `bio`, `location`, URLs, `avatarColor`; email read-only) |
| `GET` | `/api/auth/preferences` | Fetch career, regional & notification preferences |
| `PATCH` | `/api/auth/preferences` | Update `weeklyGoal` (`1–100`), career prefs, `timezone`, `timeFormat`, `dateFormat`, and notification prefs (reconciles pending auto-reminders) |
| `POST` | `/api/auth/change-password` | Verify current password, update hash, bump `authVersion`, revoke all sessions & clear cookies (rate-limited, CSRF) |
| `GET` | `/api/auth/sessions` | List active sessions grouped by `familyId` (no raw tokens or hashes) |
| `DELETE` | `/api/auth/sessions/:id` | Revoke one logical session family belonging to the authenticated user |
| `POST` | `/api/auth/sessions/revoke-others` | Sign out all other active sessions |
| `POST` | `/api/auth/sessions/revoke-all` | Bump `authVersion`, revoke all sessions & clear cookies |
| `GET` | `/api/auth/privacy-summary` | Return real owner-scoped counts & account creation date |
| `DELETE` | `/api/auth/account` | Permanently delete user + all owned records (incl. resumes & files) in one ACID transaction (requires password + `"DELETE MY ACCOUNT"`; rate-limited, CSRF) |
| `GET` | `/api/resumes` | List owned resume metadata (`search`, `fileType`, `extractionStatus`, `sortBy`, `order`, `page`, `limit`; no binary/text) |
| `GET` | `/api/resumes/summary` | Global counts, default resume, storage usage & limits |
| `POST` | `/api/resumes` | Upload PDF/DOCX (`multipart/form-data`, max `2 MB`, CSRF + upload rate-limited) |
| `GET` | `/api/resumes/:id` | Metadata + current linked-application outcome snapshot (no `extractedText`) |
| `PATCH` | `/api/resumes/:id` | Edit metadata (mandatory `expectedVersion` → `409`) |
| `PATCH` | `/api/resumes/:id/default` | Transactionally switch default resume (does not alter existing app links) |
| `GET` | `/api/resumes/:id/text` | Explicit owner-scoped extracted plain text (`no-store`) |
| `GET` | `/api/resumes/:id/download` | Authenticated binary download (`nosniff`, `no-store`; `?inline=true` for PDF preview) |
| `POST` | `/api/resumes/:id/retry-extraction` | Explicit bounded extraction retry in isolated worker |
| `GET` | `/api/resumes/:id/applications` | List owned applications linked to this resume |
| `DELETE` | `/api/resumes/:id` | Transactionally unlinks apps (preserves them), removes associated analyses & decrements quotas |
| `POST` | `/api/analyses` | Run local rule-based resume-to-job analysis (deduped, 30/user quota, 10/15m rate limit, CSRF) |
| `POST` | `/api/analyses/compare` | Compare 2–3 owned `Ready` resumes against one shared job description |
| `GET` | `/api/analyses` | Lightweight owner-scoped analysis history (`search`, `resumeId`, `applicationId`, `minScore`, `maxScore`, pagination) |
| `GET` | `/api/analyses/summary` | Total saved analyses, quota & latest analysis |
| `GET` | `/api/analyses/:id` | Full saved analysis detail (incl. `jobDescription`, `no-store`) |
| `DELETE` | `/api/analyses/:id` | Transactionally delete analysis & decrement `AnalysisQuota` |
| `GET` | `/api/applications/stats` | Aggregated counts, 30d activity, upcoming follow-ups & `positiveOutcomeRate` |
| `GET` | `/api/applications/analytics` | Owner-scoped analytics (`range=7d\|30d\|90d\|all\|custom`, `startDate`, `endDate`) |
| `GET` | `/api/applications` | List the authenticated user's applications (`search`, `status`, `workMode`, `sortBy`, `order`, `page`, `limit`) |
| `GET` | `/api/applications/board` | Owner-scoped Kanban columns with total counts & bounded card lists (plus per-column `Load More`) |
| `GET` | `/api/applications/:id/history` | Owner-scoped status transition timeline for an application |
| `PATCH` | `/api/applications/:id/status` | Concurrency-safe status update (`expectedStatus`, `expectedVersion`, `source`; CSRF required) |
| `GET` | `/api/applications/:id` | Fetch a single owned application (`404` if missing or owned by another user) |
| `POST` | `/api/applications` | Create a new application (server assigns `owner` from authenticated session) |
| `PATCH` | `/api/applications/:id` | Update allowlisted fields on an owned application (`owner` cannot be changed) |
| `DELETE` | `/api/applications/:id` | Delete an owned application (transactionally removes associated `status_history` & `interviews`) |
| `GET` | `/api/interviews` | List owned interviews (`start`, `end`, `application`, `status`, `upcoming=true`, `limit` max `200`) |
| `POST` | `/api/interviews` | Schedule an interview for an owned application (CSRF required; non-blocking overlap warnings) |
| `GET` | `/api/interviews/:id` | Fetch a single owned interview (`404` if missing or owned by another user) |
| `PATCH` | `/api/interviews/:id` | Edit/reschedule/cancel/complete/record outcome with optimistic concurrency (`expectedVersion`) |
| `DELETE` | `/api/interviews/:id` | Delete an owned interview (transactionally removes its reminders & notifications; preserves app) |
| `GET` | `/api/reminders` | List owned reminders with derived states, search, filters, sorting & bounded pagination |
| `GET` | `/api/reminders/summary` | Global counts (`overdue`, `dueToday`, `upcoming`, `snoozed`, `completed`), next task & smart suggestions |
| `POST` | `/api/reminders` | Create standalone or linked reminder (verifies ownership & app/interview consistency; CSRF required) |
| `POST` | `/api/reminders/reconcile` | Explicit idempotent backfill for legacy applications & scheduled interviews |
| `GET` | `/api/reminders/:id` | Fetch single owned reminder |
| `PATCH` | `/api/reminders/:id` | Edit allowlisted fields (mandatory `expectedVersion` → `409` on conflict) |
| `PATCH` | `/api/reminders/:id/complete` | Complete, dismiss, or reopen (`action`, mandatory `expectedVersion`) |
| `PATCH` | `/api/reminders/:id/snooze` | Snooze (`15m`, `1h`, `tomorrow`, `1w`, `custom`; preserves original `dueAt`) |
| `DELETE` | `/api/reminders/:id` | Delete owned reminder and its notifications (preserves linked app/interview) |
| `GET` | `/api/notifications` | Bounded recent notifications + unread count (no hidden writes) |
| `POST` | `/api/notifications/reconcile` | Idempotent generation of due in-app notifications + 90-day retention pruning |
| `PATCH` | `/api/notifications/:id/read` | Mark single notification read (persistent) |
| `PATCH` | `/api/notifications/read-all` | Mark all notifications read |
| `GET` | `/api/reports/summary` | Unified owner-scoped summary for `/reports` & printable report (`range=7d\|30d\|90d\|all\|custom`) |
| `POST` | `/api/exports/preview` | Exact record count, allowlisted columns & limit check before downloading |
| `POST` | `/api/exports/applications` | Formula-safe CSV export of all matching applications (filters, columns, opt-in sensitive fields) |
| `POST` | `/api/exports/interviews` | Formula-safe CSV export of interviews (optional meeting URL/interviewer/notes) |
| `POST` | `/api/exports/reminders` | Read-only CSV export of reminders (never mutates records or emits notifications) |
| `POST` | `/api/exports/resumes` | Resume metadata & linked outcome CSV export (no binary files or extracted text) |
| `POST` | `/api/exports/analyses` | Saved match analyses CSV export (`Estimated Alignment Score` label) |
| `POST` | `/api/exports/analytics` | Tabular analytics summary CSV strictly matching `/api/applications/analytics` |
| `POST` | `/api/exports/personal-data` | Password-confirmed versioned JSON export (`3 req / 15m`; excludes auth secrets & binary resumes) |

Responses follow a consistent envelope:
- Success: `{ success: true, message?, data, pagination? }`
- Error: `{ success: false, message, details? }`

## Security Notes

- Database credentials and `JWT_SECRET` exist only in `server/.env` (ignored by root and backend `.gitignore` files).
- `helmet` security headers, explicit `trust proxy` opt-in (`TRUST_PROXY=1`), `100kb` JSON body limit, `Cache-Control: no-store` on private routes, and recursive NoSQL injection / prototype-pollution checks are enabled.
- `validateMongoUri()` fails safely on missing/malformed URIs, placeholder `<`/`>` characters, or invalid database names without logging secrets.
- Passwords are validated against bcrypt's 72-byte UTF-8 limit on both frontend and backend, hashed with bcrypt (cost `12`), and stripped from all API responses.
- JWT access tokens are strictly pinned to `HS256` with `type: "access"`, verified against a live user record on every protected request.
- Every `/api/applications` query and aggregation is scoped to `req.user.id`; cross-user ID lookups return `404` to avoid disclosing record existence.
- API validation strips unknown properties (including client-supplied `owner` fields) to prevent mass assignment and enforces strict 24-character hex ObjectIds.
- Job URLs only accept `http://` and `https://` protocols on both backend and frontend.

## Kanban Board & Status Transition History

- **Drag-and-drop + Accessible Alternatives:** Built with `@dnd-kit/core` supporting pointer, touch, and keyboard navigation (`DragOverlay`, screen-reader announcements, cancelled-drag restore). Every card also provides a **Move** dropdown menu so users can change status without dragging.
- **Status History Collection (`status_history`):** Stored in a dedicated owner-scoped MongoDB collection (avoiding unbounded embedded arrays). Events capture `application`, `owner`, `fromStatus`, `toStatus`, `source` (`created`, `edit`, `kanban`, `status_api`, `baseline`), `isBaseline`, and server-generated `transitionedAt`. Deleting an application automatically removes its history records.
- **Optimistic Concurrency:** `JobApplication.statusVersion` increments atomically on every real status change. Stale concurrent updates return `409 Conflict` with the latest server status/version, rolling back the board UI and refreshing cleanly. Dropping a card into its current column is a no-op (zero duplicate history events).
- **Atomic Transactions & Cascade Delete:** Application creation, status updates (with `StatusHistory` writes), and application deletion run inside MongoDB transactions (`server/utils/transaction.js`) so `JobApplication`, `StatusHistory`, and `Interview` records remain consistent. `PATCH /api/applications/:id/status` requires at least one concurrency guard (`expectedStatus` or `expectedVersion`).
- **Legacy Compatibility:** Existing applications created before transition tracking record an honest `baseline` snapshot on their first status change (using the actual initialization timestamp — never fabricated earlier dates). Historical conversion-funnel analytics can safely build on genuine transition records collected going forward.

## Interview Calendar & Timezone Handling

- **Dedicated `Interview` Model (`interviews` collection):** Linked to both `owner` (`User`) and `application` (`JobApplication`) so multiple rounds can be scheduled per application without altering the application's overall status. Supports interview types (`Recruiter Screening`, `Technical`, `Coding Assessment`, `HR`, `Managerial`, `Behavioral`, `System Design`, `Final Round`, `Other`), separate scheduling `status` (`Scheduled`, `Completed`, `Cancelled`) and `outcome` (`Pending`, `Passed`, `Failed`, `No Response`), meeting modes (`Online`, `In Person`, `Phone`), interviewer name, preparation notes, and optimistic concurrency `version`.
- **Views & Integration:** Provides **Month**, **Week** (06:00–22:00 with side-by-side overlap layout), and **Agenda** (mobile-friendly chronological list) views, plus an **Upcoming Interviews** panel on both `/interviews` and `/dashboard`, and an **Interviews** section inside each application's detail modal.
- **Timezone & DST Safety:** All timestamps are persisted in **UTC** alongside the selected **IANA timezone** (`Asia/Kolkata`, `America/New_York`, etc.). Conversion uses native `Intl.DateTimeFormat` (`server/utils/timezone.js`, zero external calendar libraries) to reject nonexistent spring-forward DST times and handle ambiguous fall-back DST times safely. The display timezone defaults to the browser's detected timezone and stays consistent across calendar, agenda, detail modal, and dashboard cards.
- **Security & Non-Destructive Behavior:** Meeting links allow only safe `http://` and `https://` schemes and are never fetched by the server. Overlapping scheduled interviews emit non-blocking `OVERLAP` warnings. Cancelling preserves the record; deleting an interview preserves its application; deleting an application transactionally deletes its associated `status_history` and `interviews`.
- **Known Limitations:** Calendar sync (Google/Outlook), email/SMS reminders, and recurring interviews are not yet implemented. Live end-to-end Atlas verification requires your current public IP to be allowed in MongoDB Atlas → Network Access.

## Reminders, Follow-ups & In-App Notifications

- **Lifecycle vs. Derived States:** `Reminder` persists only `Pending`, `Completed`, and `Dismissed`. Display states (`Overdue`, `Due Today`, `Upcoming`, `Snoozed`) are derived at read time from `effectiveDueAt` (`snoozedUntil` when snoozed, else original `dueAt`) in the user's selected IANA timezone (`server/utils/reminders.js`).
- **Snooze Rules:** Supports `15m`, `1h`, `tomorrow` (**09:00 local time** in the user's display timezone, DST-safe), `1w`, and `custom`. Snoozing preserves the original `dueAt`.
- **Single Source of Truth & Auto-Reminders:**
  - **Application follow-ups:** `JobApplication.nextFollowUpDate` is the sole source of truth (`deduplicationKey: app-followup:<id>`, anchored to **`09:00` local time in the user's saved IANA timezone** so the exact intended calendar date is preserved everywhere from `Pacific/Honolulu` UTC-10 through `Pacific/Kiritimati` UTC+14). Changing `timezone` safely re-anchors pending non-snoozed follow-up reminders. Changing `nextFollowUpDate` updates & reopens; closing (`Offer`, `Rejected`, `Withdrawn`) auto-dismisses (`autoDismissed: true`); reopening restores auto-dismissed reminders while preserving manual dismissals. Completing/dismissing preserves `nextFollowUpDate` while automatically excluding that settled follow-up from Dashboard & Analytics counts.
  - **Interview reminders:** Automatically creates prep (default `24h`, customizable `6h–72h`) and short-notice reminder (default `1h`, customizable `15m–3h`) for future `Scheduled` interviews (elapsed offsets are skipped). Changing lead times reconciles pending non-snoozed reminders. Rescheduling updates/reopens; completing/cancelling dismisses pending reminders.
- **Transactional Cascade Deletion:** Deleting an application atomically deletes its `StatusHistory`, `Interview`s, `Reminder`s, and `Notification`s. Deleting an interview atomically deletes its `Reminder`s and `Notification`s while preserving the application. Deleting a reminder atomically deletes its `Notification`s.
- **In-App Notification Center:** Uses persistent `Notification` documents with unique `{ owner, deduplicationKey }` indexes to prevent duplicate notifications under concurrent reconciliation, plus a **90-day retention policy**. Reconciliation only emits notifications for due reminders **within the last 90 days** so pruned notifications are never repeatedly recreated as unread (older overdue reminders remain visible in `/reminders`). The header bell runs `POST /api/notifications/reconcile` on load and every **2 minutes while the browser tab is visible** (pausing when hidden).
- **In-App-Only Limitation:** Notifications are **in-app only** — email, SMS, Web Push, and service-worker delivery are not implemented. Missed due reminders are reconciled and displayed when you return to CareerTrack.

## User Profile, Security & Isolated Test Database

- **Settings Sections (`/settings`):** Profile (with customizable initials avatar & read-only email), Career & Regional Preferences (shared single-source `weeklyGoal`, tags, work modes, employment types, IANA `timezone`, `12h`/`24h`, `dateFormat`), Notifications (category toggles & lead times — disabling stops new alerts without deleting reminders), Security (Change Password & Active Sessions grouped by family), and Data & Privacy (live counts & transactional Delete Account).
- **Access-Token Invalidation (`authVersion`):** Access JWTs include `ver`. `requireAuth` checks `payload.ver === user.authVersion` on every protected request. Changing the password or calling `revoke-all` atomically increments `authVersion` and revokes all `RefreshSession` rows, invalidating existing access tokens immediately without a separate token blocklist.
- **Isolated Local Testing (`MongoMemoryReplSet`):** `npm --prefix server test` runs every integration suite against an isolated, loopback-only (`127.0.0.1`) single-node WiredTiger replica set via `server/tests/helpers/testDb.js`. Tests **never** read `MONGO_URI` from `server/.env` and **never** fall back to Atlas (if `TEST_MONGO_URI` is set, non-loopback hosts fail closed). Run offline anytime with `npm --prefix server test`!

## Resume Management & Isolated Parsing

- **Storage Architecture (Render Free-Tier Friendly):** Files are **never** stored on the ephemeral Render filesystem. Metadata (`resumes`), native BSON binary `Buffer` contents (`resume_files` — **not** Base64), and atomic per-user quota counters (`resume_quotas`) live in separate MongoDB collections. Ordinary list/metadata queries never retrieve binary payloads or `extractedText` (`select: false`).
- **Application-Level Quotas:** Maximum **2 MB per file**, **5 resumes per user**, and **10 MB aggregate storage per user** (enforced atomically inside MongoDB transactions so concurrent uploads cannot bypass limits). Note: these are application-level quotas, not guarantees about available MongoDB Atlas cluster storage.
- **Upload Security:** Accepts **`.pdf` and `.docx` only** (`multer` bounded memory storage, `15 uploads / 15m` rate limit, CSRF checked before parsing). Ignores browser-provided MIME types and validates actual magic bytes (`%PDF-` / `PK\x03\x04`) plus streaming `yauzl` OOXML structure checks (`[Content_Types].xml`, `word/document.xml`, max 200 entries, max 10 MB decompressed, max 100:1 ratio, rejects `vbaProject`/`activeX` macros & executables). Duplicate files are blocked per owner via SHA-256 hash without leaking cross-account existence.
- **Note on Malware:** Valid signature and OOXML checks do **not** guarantee a file is malware-free.
- **Isolated Text Extraction:** Runs in a forked child process (`server/utils/resumeExtractorWorker.js`) with **concurrency cap = 1** (Render 512 MB RAM safe), **max queue size = 5**, **`--max-old-space-size=128`**, **max 30 PDF pages**, **max 100,000 chars**, and a **10-second hard timeout (`SIGKILL`)**. Valid files remain downloadable even if extraction fails or finds no text (e.g., scanned PDFs; OCR is not included). Binary downloads are always served as strict attachments (`Content-Disposition: attachment`, never inline PDF embeds).
- **Preview, Versioning & Linking:** Uploading a new version creates a separate record to preserve historical application associations. Both PDF and DOCX previews display safely escaped plain text only (use **Download** for original formatted files). Deleting a resume atomically unlinks applications without deleting them and cleans up associated analyses; deleting an application preserves its resume and unlinks analyses; deleting an account atomically removes all resumes, binary files, quota records, and analyses.
- **Session Revocation:** Access JWTs carry both `ver` (`authVersion`) and `sid` (session `familyId`). Revoking an individual session immediately blocks **both** its refresh cookie and its access JWT; password changes and `revoke-all` bump `authVersion` globally.

## Resume & Job Match Analyzer (Local Rule-Based Engine)

- **Zero External AI / API Keys:** Runs 100% locally via `server/utils/resumeAnalyzerEngine.js` (`rule-based-1.0.0`, `weighted-v1`) using a versioned static skill dictionary (`server/utils/skillDictionary.js`). **Resume text and job descriptions never leave CareerTrack.**
- **Important Disclaimer:** Built-in analysis is deterministic **rule-based matching — NOT generative AI**. Scores are estimated alignment indicators only, **not** official ATS scores, hiring probabilities, or interview guarantees. Skills marked "Not found" simply were not detected in extracted text.
- **Base Scoring Weights (100% total; redistributed across assessable components):**
  - Required skill coverage: **40%**
  - Preferred skill coverage: **15%**
  - Relevant unique keyword coverage (top 30 terms; frequency ignored to resist keyword stuffing): **20%**
  - Explicit experience alignment (conservative — never guessed from ambiguous dates): **15%**
  - Education & certification evidence: **10%**
- **Boundary-Aware Matching:** Static ReDoS-safe patterns distinguish `Java` vs. `JavaScript`, `SQL` vs. `NoSQL`, `Go`/`Golang` vs. English `"go"`, `C` vs. arbitrary letters, and `React` vs. `"reactive"`.
- **Quotas & Privacy:** Max **30 saved analyses per user** (atomic `AnalysisQuota`, no silent deletion) and **10 requests / 15 min per user**. Identical `(owner, resumeFileHash, inputHash, engineVersion, scoringVersion)` deduplicates automatically. Advisory resume quality checks evaluate plain-text cues separately from the match score without exposing email/phone values.
- **Pluggable Future LLM Interface:** Controllers invoke `defaultAnalysisProvider.analyze(input)` so an optional external AI provider can be added later with explicit user opt-in without rewriting controllers or UI.

## Analytics Metrics, Definitions & Limitations

All analytics calculations use **UTC** date boundaries and **`effectiveDate = appliedDate ?? createdAt`**:
- **Total Submitted:** `Applied + Assessment + Interview + Offer + Rejected + Withdrawn` *(excludes `Saved`)*
- **Current Active:** `Applied + Assessment + Interview`
- **Outcome Denominator:** `Applied + Assessment + Interview + Offer + Rejected` *(excludes `Saved` and `Withdrawn`)*
- **Interview-Stage Rate:** `Interview / Outcome Denominator × 100` (`null` / `—` when `0`)
- **Offer-Stage Rate:** `Offer / Outcome Denominator × 100` (`null` / `—` when `0`)
- **Positive Outcome Rate:** `(Assessment + Interview + Offer) / Outcome Denominator × 100` *(renamed from Response Rate; backward-compatible `responseRate` key kept on `/stats`)*
- **Weekly Goal & Trends:** Uses ISO weeks **Monday `00:00Z` – Sunday `23:59Z`**. Default goal is `10` applications/week, customizable per user (`1–100`).
- **Known Limitation:** `JobApplication` stores only each record's **current** `status` — not historical status-transition timestamps or whether a rejection came from an employer response. Metrics therefore reflect current-stage snapshots, not historical funnel conversion rates or exact employer response rates.

## Reports, CSV Exports & Printable Progress View

- **Workspace Route (`/reports`):** Combines date-range analytics summaries, application activity chart, status distribution, interview outcome summary, live reminder/follow-up summary, resume usage table, saved match analyzer summary, CSV download controls, and a **Print / Save as PDF** button (uses the browser's native print dialog — no heavyweight server-side PDF service). Print-specific `@media print` CSS hides sidebar, top bar, and interactive buttons while supporting A4 and Letter layouts.
- **Reusable `ExportModal`:** Accessible from `/reports`, `/applications`, `/interviews`, `/reminders`, `/resumes`, `/analyzer`, and `/analytics`. Supports dataset selection, date ranges, **Export Filtered Results (all matching pages)** vs. **Export All**, column selection (`Select all` / `Clear`), timestamp format (`ISO 8601 UTC` or local timezone), UTF-8 BOM toggle (Excel compatibility), live exact preview counts, and explicit opt-in for sensitive optional text columns (private notes, contact info, meeting URLs, full job descriptions).
- **CSV Generation & Formula Injection Protection (`server/utils/csvGenerator.js`):**
  - Strictly RFC 4180-compatible (escapes commas, double quotes, and multiline values with CRLF row endings).
  - UTF-8 encoded with optional BOM (`EF BB BF`) for Excel.
  - **Spreadsheet Formula Injection Defense:** Any string cell starting with `=`, `+`, `-`, `@`, `|`, `%` (including after leading whitespace, BOM, or hidden zero-width characters) or starting with an ASCII control character (`\t`, `\r`, `\n`, `< 0x20`) is prefixed with a single quote (`'`). Genuine finite numbers remain numeric literals. Note that this safety prefix may visibly prepend `'` in certain text fields when opened in spreadsheet tools.
  - Filenames and `Content-Disposition` headers are sanitized to prevent traversal and CR/LF header injection (`attachment; filename=...; filename*=UTF-8''...`).
- **Export Resource Limits (Render 512 MB Friendly):**
  - Max **5,000 rows** per CSV export (cursor-batched, never silently truncated — returns `413` if exceeded).
  - Max **10 MB** generated export payload (enforced incrementally while buffering — returns `413` if exceeded).
  - Max **3 concurrent exports** globally (`503` when saturated; resources released on client disconnect).
  - Rate limits: **10 CSV exports / 15 min** per user; **3 personal data JSON exports / 15 min** per user.
- **Personal Data JSON Export (`Settings → Data & Privacy`):** Requires **current-password confirmation** and CSRF token. Returns a versioned JSON archive (`exportVersion: "1.0.0"`) with explicit `included`/`excluded` manifests. Strictly excludes password hashes, raw/hashed refresh tokens, JWT secrets, auth internals, binary resume files, and full extracted resume text. *(This is a convenience export, not a complete database backup.)*
- **Known Limitations:** Automated browser visual checks and live Render HTTPS production verification remain deferred to Step 3.11 / pre-release.

## Appearance, Dark Mode & UI Polish

- **Three Appearance Modes:** Supports **Light**, **Dark**, and **System** (`prefers-color-scheme`) via `client/src/context/ThemeContext.jsx`, accessible from the header `ThemeSwitcher` (and mobile drawer), authentication pages, and **Settings → Appearance** preview cards.
- **CSP-Compatible Initialization:** Uses an external same-origin script ([client/public/theme-init.js](client/public/theme-init.js)) loaded before React renders so pages avoid theme flashing without weakening Helmet's strict `script-src 'self'` policy. Only the non-sensitive key `ct-appearance` (`light | dark | system`) is stored in `localStorage`.
- **Account Persistence & Precedence:** Stored as `User.appearance` (default `"system"` for existing accounts) via `GET`/`PATCH /api/auth/preferences` (CSRF-protected and strictly validated). On login or account switch, the saved account preference takes precedence over local browser storage to prevent cross-account theme leakage. Changes sync across tabs via `storage` events and revert cleanly if a preference save fails.
- **Design System & Accessibility:** Centralized semantic CSS custom properties (`:root` / `html.dark`) in `client/src/index.css` using Tailwind CSS v4 `@custom-variant dark`, Recharts theme tokens (`useChartTheme`), original CareerTrack SVG logo/favicon, `ErrorBoundary`, polished `NotFoundPage`, dynamic per-route browser titles, and full `@media (prefers-reduced-motion: reduce)` support. Printable reports always force crisp light print colors regardless of selected theme.
- **Known Limitations:** Automated browser screenshot capture is unavailable in this environment; interactive visual QA across 320px–1920px viewports is scheduled for Step 3.11.

## Production Deployment (Render Single Service)

CareerTrack is configured to run as a **single Node.js web service** where Express serves both `/api/*` and the compiled React frontend (`client/dist`) from the same HTTPS origin.

### Recommended Render Settings

| Setting | Value |
|---|---|
| **Runtime** | Node.js `>= 20` (developed on `v24.18.0`) |
| **Root Directory** | `.` *(repository root — leave blank on Render)* |
| **Build Command** | `npm run build` |
| **Start Command** | `npm start` |
| **Health Check Path** | `/api/health` |

### Required Environment Variables (Names Only)

Set these in the Render dashboard (**never** commit real values):

| Name | Recommended Production Setting |
|---|---|
| `NODE_ENV` | `production` |
| `MONGO_URI` | Your MongoDB Atlas connection string targeting `/careertrack` |
| `JWT_SECRET` | Strong random secret (≥ 32 chars) |
| `CLIENT_URL` | Your exact HTTPS service URL (e.g., `https://<service>.onrender.com`) |
| `ACCESS_TOKEN_EXPIRES_IN` | `15m` |
| `REFRESH_TOKEN_DAYS` | `7` |
| `TRUST_PROXY` | `1` *(single Render reverse proxy)* |

- **Frontend `VITE_API_URL`:** Leave **unset** in single-service deployment so frontend calls use relative `/api` URLs on the same HTTPS origin.
- **Cookies:** `NODE_ENV=production` automatically enables the `Secure` flag on `ct_access`, `ct_refresh`, and `ct_csrf` cookies.
- **MongoDB Atlas Network Access:** Whitelist your Render outbound IP addresses (static outbound IPs if available). If using `0.0.0.0/0` temporarily for dynamic IPs, ensure strong unique database credentials with least-privilege permissions.

## Roadmap

- Application analytics charts and CSV export
- Email verification & password reset flows
- Production deployment checklist & CI workflow
