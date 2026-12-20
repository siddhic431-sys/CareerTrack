# CareerTrack

CareerTrack is a full-stack **Job Application Tracking System** built for the **Frigga Cloud Labs Software Developer Intern assessment**. It helps job seekers manage their entire hiring pipeline — from logging applications and tracking Kanban stage history to scheduling timezone-aware interviews, organizing reminders, storing resumes privately, running local rule-based resume alignment analysis, and exporting formula-safe CSV/JSON reports.

---

## Problem Statement

Job seekers commonly track roles across scattered spreadsheets, calendar apps, notes, and folders of resume versions. That fragmentation causes missed follow-ups, confusion over which resume version was sent to which employer, inconsistent interview timezones, and zero clear visibility into pipeline progress. **CareerTrack** consolidates the entire workflow into one secure, responsive, owner-isolated web application designed to run reliably on free-tier hosting (Render 512 MB RAM + MongoDB Atlas).

---

## Complete Implemented Features

- **Authentication & Persistent Sessions (`/login`, `/register`):** HttpOnly cookie authentication (`ct_access` `15m` + rotating `ct_refresh` `7d`), refresh-token replay detection, double-submit CSRF protection (`X-CSRF-Token`), per-session revocation (`sid`) + global invalidation (`authVersion`), bcrypt hashing (12 rounds, 72 UTF-8 byte limit), and zero tokens stored in `localStorage`.
- **Dashboard Overview (`/dashboard`):** Personalized greeting, real MongoDB-aggregated KPI cards, 30-day application activity chart, status distribution chart, recent applications, upcoming interviews, follow-up reminders, weekly goal tracker, and quick actions.
- **Applications Management (`/applications`):** Full CRUD with accessible modals, debounced search (company/role/location), status & work-mode filters, sorting, server-side pagination, status transition history timeline, resume linking, optional `jobDescription`, and safe external URL checks.
- **Kanban Board & Status History (`/kanban`):** Drag-and-drop (`@dnd-kit/core`) across all 7 statuses (`Saved`, `Applied`, `Assessment`, `Interview`, `Offer`, `Rejected`, `Withdrawn`) with keyboard support and **Move** dropdown alternatives, optimistic concurrency (`statusVersion` / `409 Conflict`), per-column pagination (`Load More`), and dedicated `status_history` audit trail.
- **Interview Calendar (`/interviews`):** Month, Week (06:00–22:00 with overlap layout), and mobile-friendly Agenda views; IANA timezone & DST-safe conversion (`Intl.DateTimeFormat`); non-blocking overlap warnings; separate scheduling `status` and `outcome`; upcoming interview panels.
- **Reminders, Follow-ups & Notification Center (`/reminders`):** Lifecycle states (`Pending`, `Completed`, `Dismissed`) separated from read-time derived states (`Overdue`, `Due Today`, `Upcoming`, `Snoozed`); snooze presets (`15m`, `1h`, `tomorrow` at `09:00` local time, `1w`, `custom`); automatic deduplicated sync with `JobApplication.nextFollowUpDate` and future `Scheduled` interviews; in-app notification bell with 90-day retention and persistent read state.
- **Private Resume Library (`/resumes`):** MongoDB BSON binary storage (`resume_files`, separate from metadata), max `2 MB/file`, `5 resumes/user`, `10 MB/user` atomic quotas, magic-byte + streaming `yauzl` OOXML validation (rejects macros/zip bombs), isolated child-process text extraction (`concurrency=1`, `queue=5`, `128 MB` worker heap, `10s` `SIGKILL` timeout), strict attachment-only PDF/DOCX downloads, escaped plain-text preview, versioned uploads, and transactional unlink-on-delete.
- **Local Rule-Based Resume & Job Match Analyzer (`/analyzer`):** Zero external AI calls or API keys. Deterministic skill dictionary (`server/utils/skillDictionary.js`) + weighted scoring engine (`rule-based-1.0.0`, `weighted-v1`), alias & boundary-aware matching (`Java` vs `JavaScript`, `SQL` vs `NoSQL`, `Go`/`Golang` vs `"go"`, `C`, `React`), keyword-stuffing resistance, 2–3 resume comparison, deduplicated saved history (`30/user` quota), and pluggable future LLM interface (`defaultAnalysisProvider`).
- **Advanced Analytics (`/analytics`):** UTC date-range filters (`7d`, `30d`, `90d`, `all`, `custom`), zero-denominator-safe metrics (`Interview-Stage Rate`, `Offer-Stage Rate`, `Positive Outcome Rate`), weekly trends (ISO Mon–Sun UTC), customizable weekly goal (`1–100`), work-mode distribution, top companies, live follow-up counts, and rule-based factual insights.
- **Reports, CSV Exports & Personal Data JSON Export (`/reports`, `ExportModal`):** Unified summary dashboard, Recharts visualizations, browser-native **Print / Save as PDF** (`@media print` always prints light colors), RFC 4180 formula-safe CSV exports across 6 datasets (`applications`, `interviews`, `reminders`, `resumes`, `analyses`, `analytics`), column allowlists, opt-in sensitive fields, `5,000`-row / `10 MB` caps, and password-confirmed versioned JSON export in **Settings → Data & Privacy**.
- **User Profile, Settings & Appearance (`/settings`):** Profile + initials avatar, **Appearance** (`Light`, `Dark`, `System` with CSP-safe `/theme-init.js`, OS listener, cross-tab sync, and `User.appearance` persistence), Career & Regional preferences (`timezone`, `timeFormat`, `dateFormat`, `weeklyGoal`), Notification toggles & lead times, Security (password change + active session families), and transactional Account Deletion across all 12 collections.
- **Resilience & Branding:** Original CareerTrack SVG logo & favicon, `ErrorBoundary`, `NotFoundPage` (`404`), dynamic per-route browser titles, toast notifications (`success`, `warning`, `error`, `info`), and `prefers-reduced-motion` support.

---

## Technology Stack

| Layer | Technologies |
|---|---|
| **Frontend** | React 19, Vite 8, Tailwind CSS v4, React Router DOM 7, Recharts 3, Lucide React, `@dnd-kit/core`, Oxlint |
| **Backend** | Node.js `>=20` (developed on `v24.18.0`), Express 5, Mongoose 9, `bcryptjs`, `jsonwebtoken`, `helmet`, `cors`, `cookie-parser`, `express-rate-limit`, `dotenv`, `multer`, `pdf-parse`, `yauzl` |
| **Database** | MongoDB Atlas (`careertrack`, replica-set ACID transactions) |
| **Testing & Dev** | Node.js built-in test runner (`node --test`), `mongodb-memory-server` (`MongoMemoryReplSet`, dev-only), `nodemon` |

---

## System Architecture & Data Flow

CareerTrack is structured as a **single-service full-stack application** in production: Express serves both `/api/*` endpoints and the compiled React SPA (`client/dist`) from the same HTTPS origin. During local development, Vite runs on `:5173` and proxies `/api/*` to Express on `:5000`.

```mermaid
flowchart LR
  Browser["React 19 SPA (Vite / client/dist)"] -->|"HttpOnly Cookies + X-CSRF-Token"| Express["Express 5 API (/api/*)"]
  Express --> Security["Helmet CSP + CORS + NoSQL Guard + Rate Limiters"]
  Security --> Auth["requireAuth (JWT ver + active sid check)"]
  Auth --> Controllers["Domain Controllers & Transactions"]
  Controllers --> Mongo[("MongoDB Atlas / Local ReplSet")]
  Controllers --> Worker["Forked Extraction Worker (PDF/DOCX, 128 MB heap)"]
  Controllers --> NLP["Local Rule-Based Analyzer Engine"]
  Controllers --> CSV["RFC 4180 Formula-Safe CSV Builder"]
```

**Request flow:**
1. Client loads `/theme-init.js` (external same-origin script, CSP `script-src 'self'`) before React mounts to prevent theme flashing.
2. Mutating requests fetch/reuse a double-submit `ct_csrf` cookie and attach `X-CSRF-Token`.
3. `AuthContext` verifies `GET /api/auth/me` and shares a single-flight `POST /api/auth/refresh` on `401`.
4. Every protected controller derives `owner` strictly from `req.user.id` — never trusting client-supplied owner IDs.
5. Multi-document state changes (status history, cascade deletes, resume/analysis quotas, write-conflict guards) execute inside MongoDB transactions (`server/utils/transaction.js`).

---

## Folder Structure

```text
CareerTrack/
├── .gitignore
├── package.json                       # Root single-service build/start scripts
├── README.md
├── docs/
│   ├── Code0-Evidence.md              # CodeZero activity report (primary readable evidence)
│   └── Code0-Evidence.pdf             # Supplementary PDF export
├── client/
│   ├── .env.example
│   ├── .gitignore
│   ├── .oxlintrc.json
│   ├── index.html                     # Loads /favicon.svg and CSP-safe /theme-init.js
│   ├── package.json
│   ├── vite.config.js                 # Tailwind v4 plugin + /api proxy -> :5000
│   ├── public/
│   │   ├── favicon.svg                # Original CareerTrack geometric SVG favicon
│   │   └── theme-init.js              # CSP-compatible pre-paint theme initializer
│   └── src/
│       ├── main.jsx
│       ├── App.jsx                    # ErrorBoundary, Providers, lazy-loaded routes
│       ├── index.css                  # Tailwind v4 @custom-variant dark, tokens, print CSS
│       ├── constants/                 # applications, exports, interviews, navigation, reminders, resumes, settings
│       ├── context/                   # AuthContext, ThemeContext + context instances
│       ├── hooks/                     # useAuth, useTheme, useChartTheme
│       ├── services/                  # api.js (fetch + download) & domain API modules
│       ├── utils/                     # authValidation, format, timezone
│       ├── pages/                     # Login, Register, Dashboard, Applications, Kanban,
│       │                              # Interviews, Reminders, Resumes, Analyzer, Analytics,
│       │                              # Reports, Settings, NotFound
│       └── components/                # Shared layout/modals + analytics/, analyzer/, exports/,
│                                      # interviews/, kanban/, reminders/, resumes/, settings/
└── server/
    ├── .env.example
    ├── .gitignore
    ├── package.json
    ├── server.js                      # Express app, Helmet CSP, CORS, routes, SPA fallback
    ├── config/                        # auth.js (JWT/cookies), db.js (validated Atlas URI)
    ├── models/                        # 12 Mongoose models (see below)
    ├── middleware/                    # authMiddleware, securityMiddleware, errorHandler, validators
    ├── controllers/                   # auth, application, interview, reminder, notification,
    │                                  # resume, analysis, reportExport
    ├── routes/                        # Express routers mounted under /api/*
    ├── utils/                         # analytics, csvGenerator, exportSchemas, reminders,
    │                                  # resumeAnalyzerEngine, resumeExtractor(+Worker),
    │                                  # resumeSecurity, skillDictionary, statusHistory,
    │                                  # timezone, transaction
    ├── scripts/
    │   ├── qa-db.js                   # Isolated loopback MongoMemoryReplSet (127.0.0.1:27018)
    │   └── qa-server.js               # Isolated QA backend launcher (never uses server/.env MONGO_URI)
    └── tests/
        ├── helpers/testDb.js          # Fail-closed loopback test DB helper
        └── *.test.js                  # 16 test files (23 suites, 61 tests)
```

---

## MongoDB Models & Relationships

CareerTrack uses **12 owner-scoped Mongoose collections** to avoid unbounded embedded arrays and keep binary blobs isolated from metadata queries:

```mermaid
erDiagram
  USER ||--o{ REFRESH_SESSION : "has active"
  USER ||--o{ JOB_APPLICATION : "owns"
  USER ||--o{ RESUME : "owns"
  USER ||--|| RESUME_QUOTA : "tracks"
  USER ||--|| ANALYSIS_QUOTA : "tracks"
  RESUME ||--|| RESUME_FILE : "stores BSON bytes"
  RESUME ||--o{ JOB_APPLICATION : "linked (nullable)"
  RESUME ||--o{ RESUME_ANALYSIS : "analyzed by"
  JOB_APPLICATION ||--o{ STATUS_HISTORY : "records"
  JOB_APPLICATION ||--o{ INTERVIEW : "schedules"
  JOB_APPLICATION ||--o{ REMINDER : "triggers"
  JOB_APPLICATION ||--o{ RESUME_ANALYSIS : "linked (nullable)"
  INTERVIEW ||--o{ REMINDER : "triggers"
  REMINDER ||--o{ NOTIFICATION : "emits"
```

| Model | Collection | Key Purpose & Indexes |
|---|---|---|
| `User` | `users` | Account credentials (`password` `select: false`), `authVersion`, profile, career/regional/notification prefs, `appearance` |
| `RefreshSession` | `refresh_sessions` | SHA-256 `tokenHash`, `familyId`, `revokedAt`, `expiresAt` (rotation & replay protection) |
| `JobApplication` | `job_applications` | Core pipeline record, `statusVersion`, `nextFollowUpDate`, optional `jobDescription`, nullable `resume` ref; owner/status/workMode/date/text indexes |
| `StatusHistory` | `status_history` | Append-only status transition audit log (`source`, `isBaseline`, `transitionedAt`) |
| `Interview` | `interviews` | Multiple rounds per app, UTC `startAt`/`endAt` + IANA `timezone`, separate `status` & `outcome`, `version` |
| `Reminder` | `reminders` | Persisted lifecycle states (`Pending`/`Completed`/`Dismissed`), snooze `snoozedUntil`, unique `{ owner, deduplicationKey }` partial index |
| `Notification` | `notifications` | In-app alerts with 90-day retention & unique `{ owner, deduplicationKey }` |
| `Resume` | `resumes` | Metadata only; `extractedText` (`select: false`), unique `{ owner, fileHash }`, partial unique default index, write-lock touch fields (`lastAnalyzedAt`, `lastLinkedAt`) |
| `ResumeFile` | `resume_files` | Separate native BSON `Buffer` storage (`data`) |
| `ResumeQuota` | `resume_quotas` | Atomic per-user `fileCount` (max `5`) & `totalBytes` (max `10 MB`) |
| `ResumeAnalysis` | `resume_analyses` | Rule-based score & breakdown (`jobDescription` `select: false`), unique `{ owner, inputHash }` |
| `AnalysisQuota` | `analysis_quotas` | Atomic per-user saved analysis counter (max `30`) |

**Cascade guarantees:** Deleting an account atomically removes all documents across all 12 collections. Deleting an application atomically removes its `status_history`, `interviews`, `reminders`, and `notifications` while preserving resumes and unlinking analyses. Deleting a resume atomically unlinks applications (never deleting them), deletes linked analyses, and decrements both quotas.

---

## API Endpoints

Base URL: `/api` (Envelope: `{ success, message?, data, pagination? }`)

### Public
| Method | Endpoint | Description |
|---|---|---|
| `GET` | `/` | API welcome message (when SPA serving is disabled) |
| `GET` | `/api/health` | Health & DB status (omits DB name when `NODE_ENV=production`) |
| `GET` | `/api/auth/csrf` | Issue/reuse double-submit CSRF cookie & token |
| `POST` | `/api/auth/register` | Create account (CSRF, rate-limited; sets HttpOnly cookies) |
| `POST` | `/api/auth/login` | Sign in (CSRF, rate-limited; sets HttpOnly cookies) |
| `POST` | `/api/auth/refresh` | Rotate refresh token & reissue access cookie |
| `POST` | `/api/auth/logout` | Revoke session family & clear cookies |

### Protected (`ct_access` HttpOnly cookie + `X-CSRF-Token` on mutations)
| Domain | Endpoints |
|---|---|
| **Auth / Profile / Prefs** | `GET /auth/me`, `GET/PATCH /auth/profile`, `GET/PATCH /auth/preferences` (incl. `appearance`, `timezone`, `weeklyGoal`), `POST /auth/change-password`, `GET /auth/sessions`, `DELETE /auth/sessions/:id`, `POST /auth/sessions/revoke-others`, `POST /auth/sessions/revoke-all`, `GET /auth/privacy-summary`, `DELETE /auth/account` |
| **Applications & Kanban** | `GET /applications`, `GET /applications/stats`, `GET /applications/analytics`, `GET /applications/board`, `GET /applications/:id`, `GET /applications/:id/history`, `POST /applications`, `PATCH /applications/:id`, `PATCH /applications/:id/status`, `DELETE /applications/:id` |
| **Interviews** | `GET /interviews`, `POST /interviews`, `GET /interviews/:id`, `PATCH /interviews/:id`, `DELETE /interviews/:id` |
| **Reminders & Notifications** | `GET /reminders`, `GET /reminders/summary`, `POST /reminders`, `POST /reminders/reconcile`, `GET /reminders/:id`, `PATCH /reminders/:id`, `PATCH /reminders/:id/complete`, `PATCH /reminders/:id/snooze`, `DELETE /reminders/:id`, `GET /notifications`, `POST /notifications/reconcile`, `PATCH /notifications/:id/read`, `PATCH /notifications/read-all` |
| **Resumes** | `GET /resumes`, `GET /resumes/summary`, `POST /resumes`, `GET /resumes/:id`, `PATCH /resumes/:id`, `PATCH /resumes/:id/default`, `GET /resumes/:id/text`, `GET /resumes/:id/download` (**attachment-only**, `nosniff`, `no-store`), `POST /resumes/:id/retry-extraction`, `GET /resumes/:id/applications`, `DELETE /resumes/:id` |
| **Resume Analyzer** | `POST /analyses`, `POST /analyses/compare`, `GET /analyses`, `GET /analyses/summary`, `GET /analyses/:id`, `DELETE /analyses/:id` |
| **Reports & Exports** | `GET /reports/summary`, `POST /exports/preview`, `POST /exports/applications`, `POST /exports/interviews`, `POST /exports/reminders`, `POST /exports/resumes`, `POST /exports/analyses`, `POST /exports/analytics`, `POST /exports/personal-data` (password-confirmed JSON) |

---

## Local Installation & Environment Configuration

### Prerequisites
- Node.js `>=20` (developed on `v24.18.0`) & npm `10+`
- MongoDB Atlas cluster (optional for offline automated tests & isolated manual QA)

### Install Dependencies
```bash
npm --prefix server install
npm --prefix client install
```

### Environment Variables (`server/.env`, copied from `server/.env.example`)
Never commit real `.env` files or credentials.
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
Optional frontend override (`client/.env`, leave unset for Vite proxy / single-service Render deployment):
```env
VITE_API_URL=https://your-api-domain.com/api
```

### Run Offline Isolated Manual QA Environment (Windows PowerShell)
No Atlas access or `server/.env` changes required:
```powershell
# Terminal 1 — Isolated loopback MongoDB replica set (127.0.0.1:27018/careertrack_manual_qa)
node server/scripts/qa-db.js

# Terminal 2 — Isolated backend on port 5000 (overrides MONGO_URI before dotenv loads)
node server/scripts/qa-server.js

# Terminal 3 — Frontend dev server on port 5173
npm --prefix client run dev
```

### Automated Tests & Builds
```bash
npm --prefix server test     # Isolated MongoMemoryReplSet (never touches Atlas)
npm --prefix client run lint # Oxlint
npm run build                # Root single-service build (server ci + client ci + vite build)
npm start                    # Production start (serves API + client/dist)
```

---

## Security Implementation

- **Cookies & Tokens:** `HttpOnly`, `SameSite=Lax`, `Secure` in production (`NODE_ENV=production`); `HS256` access JWTs (`15m`, `ver` + mandatory `sid` revocation); SHA-256 hashed rotating refresh tokens with family revocation on replay.
- **CSRF & CORS:** Double-submit `ct_csrf` cookie + `X-CSRF-Token` header on all mutating routes; strict `Origin` allowlist via `CLIENT_URL`; `TRUST_PROXY=1` opt-in only.
- **Headers & Input Hardening:** Helmet CSP (`script-src 'self'`, `frame-ancestors 'none'`, `object-src 'none'`), `nosniff`, `Cache-Control: no-store, no-cache, must-revalidate, private` on private APIs, `100kb` JSON body cap, recursive NoSQL operator/prototype-pollution stripping, strict ObjectId & field allowlists, and `http://`/`https://`-only URL checks.
- **File Upload & Extraction:** Magic-byte validation (`%PDF-` / `PK\x03\x04`), streaming `yauzl` OOXML zip-bomb/macro rejection, isolated child-process worker (`concurrency=1`, `queue=5`, `128 MB` old-space limit, `10s` `SIGKILL` timeout), attachment-only PDF/DOCX downloads.
- **CSV & Export Safety:** RFC 4180 escaping, formula-injection neutralization (`'` prefix for `= + - @ | %` and leading whitespace/control/BOM chars while preserving genuine numeric literals), traversal & CR/LF filename sanitization, column allowlists, opt-in sensitive fields, password confirmation for personal data JSON export, `5,000`-row / `10 MB` caps, and export rate limits.
- **Privacy:** Local rule-based resume analysis (zero external AI calls), no sensitive personal characteristics in skill dictionary, zero secrets in `client/dist/` or Git history.

---

## Testing Results & Known Limitations

### Verified Results
- **Backend regression suite (before the Applications table dark-mode UI fix):** **61/61 tests passed across 23 suites** (`0` failed, `0` skipped, isolated loopback `MongoMemoryReplSet`; includes cross-feature E2E workflows A–D, concurrency/write-conflict tests, auth/CSRF/replay tests, resume/analyzer security tests, export/formula-injection tests, appearance preference tests, and 12-collection cascade deletion checks).
- **Frontend lint (after the UI fix):** **Passed — 0 warnings, 0 errors** across `100` files (`oxlint`).
- **Production build (after the UI fix):** **Passed** (`vite build` in `2.34s`; `dist/theme-init.js` and `dist/favicon.svg` verified present).
- **Local production smoke test:** **16/16 checks passed** (`NODE_ENV=production` serving `client/dist`, SPA deep links, strict Helmet CSP, JSON `404` on unknown `/api/*`, `no-store` headers).
- **Dependency audits (`--omit=dev`):** **0 production vulnerabilities** in both `server/` and `client/`. Dev-only: `2` moderate `minimatch` advisories via `nodemon` in `server/` (`0` high/critical).
- **Secret & PII audit:** **0 real credentials**, **0 committed `.env`/dump/private-key files**, and **0 personal emails/phones/IPs** across tracked files and full Git history.

### Known Limitations
- **Resume Analyzer:** Deterministic rule-based matching — **not** generative AI and **not** an official ATS score or hiring probability.
- **Analytics Metrics:** `JobApplication` stores current `status` only; rate metrics reflect current-stage shares (not historical conversion funnels for legacy apps).
- **Notifications & PDFs:** Notifications are **in-app only** (no email/SMS/push); printable reports use the browser's native Print / Save as PDF dialog (no server-side PDF generator).
- **File Security:** Signature and OOXML validation do not guarantee uploaded files are malware-free. OCR for scanned PDFs is not included.
- **Multi-Tab Refresh:** Simultaneous refresh expiry across multiple open tabs can intentionally trigger replay-family revocation (fail-closed security).
- **Outstanding Release Verification:** Live Render HTTPS cookie/header verification and live 512 MB container RSS observation should be verified after deploying the updated branch.

---

## AI-Assisted Development Experience

CareerTrack was developed using **two distinct AI-assisted workflows** that are documented separately here for transparency:

- **Antigravity-Assisted Development (Build & Implementation):** Used step by step across Phases 1–3 to scaffold and implement the backend architecture, Mongoose models, auth/CSRF middleware, Kanban/Interviews/Reminders/Resumes/Analyzer/Reports modules, Tailwind v4 design system, dark/light/system theme support, isolated `MongoMemoryReplSet` test suites, and documentation — with iterative lint, build, and automated test execution at each milestone.
- **CodeZero Activities (4 Targeted Reviews & Fixes):**
  *(Primary report: [docs/Code0-Evidence.md](docs/Code0-Evidence.md) · Supplementary evidence: [docs/Code0-Evidence.pdf](docs/Code0-Evidence.pdf))*

  1. **Architecture exploration:** Mapped repository structure, frontend/backend data flow, and modular boundaries across routes, controllers, models, and services, highlighting targeted architectural improvements. *Outcome:* Confirmed clean separation of concerns and informed documentation of the system architecture and data flow.
  2. **Security review:** Audited authentication cookie settings, JWT/refresh-session lifecycle, CSRF double-submit verification, and strict per-user `owner` data isolation across API endpoints. *Outcome:* Verified core security boundaries matched the documented design without weakening protections.
  3. **Database integrity review:** Reviewed MongoDB transaction boundaries, optimistic concurrency guards, cascading deletion behavior, and owner-scoped indexing across the 12 collections. *Outcome:* Reinforced confidence in transactional consistency, quota safety, and index coverage (matching the pre-fix 61/61 backend suite).
  4. **Debugging (Applications table dark-mode styling):** Investigated and fixed dark-mode styling defects in [client/src/components/ApplicationsTable.jsx](client/src/components/ApplicationsTable.jsx) (container, header, divider, and hover dark variants), [client/src/constants/applications.js](client/src/constants/applications.js) (dark variants for `WORK_MODE_BADGE_STYLES`), and [client/src/index.css](client/src/index.css) (`html.dark .bg-slate-50\/75` surface token override). *Verification & outcome:* Frontend lint passed (`0` warnings, `0` errors across `100` files) and production build passed (`2.34s`) after the UI fix. The backend test suite (`61/61` across `23` suites) was executed **before** this UI-only fix and was not claimed as re-run afterward.

> **Verification Note:** Automated test results reported above reflect actual command outputs captured during development. The **Applications table** was visually checked in **Dark** and **Light** modes after the styling fix. **System mode**, full manual regression testing across all routes/viewports, and independent third-party penetration testing remain unverified and are not claimed.

---

## Production Deployment (Render Single Service)

| Setting | Value |
|---|---|
| **Runtime** | Node.js `>= 20` |
| **Root Directory** | `.` *(repository root)* |
| **Build Command** | `npm run build` |
| **Start Command** | `npm start` |
| **Health Check Path** | `/api/health` |

Set `NODE_ENV=production`, `MONGO_URI`, `JWT_SECRET`, `CLIENT_URL`, `ACCESS_TOKEN_EXPIRES_IN=15m`, `REFRESH_TOKEN_DAYS=7`, and `TRUST_PROXY=1` in the Render dashboard. Leave `VITE_API_URL` unset.

## Live Demo

https://careertrack-4a3k.onrender.com

- Hosting: Render Free Web Service
- Database: MongoDB Atlas
- Verified deployment: f47afc6
- Applications table visually verified in Dark and Light modes.
- Free hosting may take 50 seconds or more to wake up after inactivity.

## CodeZero Evidence

[View CodeZero Activity Documentation](docs/Code0-Evidence.md)


## Live Demo

https://careertrack-4a3k.onrender.com

- Hosting: Render Free Web Service
- Database: MongoDB Atlas
- Verified deployment: f47afc6
- Applications table visually verified in Dark and Light modes.
- Free hosting may take 50 seconds or more to wake up after inactivity.

## CodeZero Evidence

[View CodeZero Activity Documentation](docs/Code0-Evidence.md)

