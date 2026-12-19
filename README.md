# CareerTrack

CareerTrack is a full-stack **Job Application Tracking System** built with React, Vite, Tailwind CSS, Node.js, Express, and MongoDB Atlas. It helps job seekers organize applications, track interview stages, manage follow-up dates, and monitor search progress from a clean, responsive dashboard.

## Features

- **Dashboard Overview:** Live KPI cards (`Total`, `Saved`, `Applied`, `Interviews`, `Offers`, `Rejected`), plus counts for `Assessments`, `Withdrawn`, and `Upcoming follow-ups`, powered by MongoDB aggregation.
- **Full CRUD Management:** Create, view complete details, edit, and delete job applications with accessible modals and confirmation dialogs.
- **Search, Filter, Sort & Pagination:** Debounced search by company, role, or location; filter by status and work mode; sort by supported fields (`asc`/`desc`); server-side pagination.
- **Responsive UI:** Fixed desktop sidebar, slide-over mobile navigation drawer, scrollable data table on tablet/desktop, and clean card layout on mobile.
- **Validation & Security:** Client-side and server-side validation, strict field allowlisting against mass assignment, safe `http://`/`https://` URL checks, centralized error handling, origin-restricted CORS, graceful shutdown, and environment-based credential management.
- **Authentication & Data Isolation:** Full-stack JWT authentication (`register`, `login`, `me`) with bcrypt password hashing (12 rounds, 72 UTF-8 byte max enforced on both frontend and backend), rate limiting, protected React Router routes, in-memory Bearer token storage, and strict per-user `owner` scoping on all `/api/applications` endpoints.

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
   JWT_EXPIRES_IN=7d
   ```

   > **Important:** Remove any `<` and `>` placeholder brackets around credentials, include `/careertrack` before `?`, generate a strong `JWT_SECRET` (≥ 32 chars, e.g. `node -e "console.log(require('crypto').randomBytes(64).toString('hex'))"`), and never commit `.env` files to Git.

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
| `/dashboard` | Protected | Personalized dashboard, applications CRUD, filters & settings |
| `*` | Redirect | Unknown routes redirect cleanly to `/dashboard` or `/login` |

### Session Storage Limitation & Production Recommendation

- Bearer JWT tokens are stored **strictly in JavaScript module memory** (never in `localStorage` or `sessionStorage`), reducing XSS token-exfiltration risk.
- **Limitation:** Because tokens live only in memory, a full browser page refresh clears the session and redirects back to `/login`.
- **Expired/invalid tokens:** Any `401` on a protected request clears authentication state and redirects to `/login` with a session-expired notice. Invalid credentials on `/login` (`401`) are handled inline and do **not** trigger session expiration.
- **Production hardening recommendation:** Migrate from Bearer JWT headers in memory to **`HttpOnly`, `Secure`, `SameSite=Lax/Strict` cookie-based sessions** (with CSRF protection and optional refresh tokens) so sessions survive page reloads safely.

## API Overview

Base URL: `/api`

### Public Endpoints

| Method | Endpoint | Description |
|---|---|---|
| `GET` | `/` | API welcome response |
| `GET` | `/api/health` | Server & MongoDB connection health check |
| `POST` | `/api/auth/register` | Register a new account (rate-limited; returns user + JWT) |
| `POST` | `/api/auth/login` | Log in with email & password (rate-limited; returns user + JWT) |

### Protected Endpoints

All protected endpoints require the HTTP header:

```text
Authorization: Bearer <your_jwt_token>
```

Missing, invalid, or expired tokens return `401 Unauthorized`.

| Method | Endpoint | Description |
|---|---|---|
| `GET` | `/api/auth/me` | Return the authenticated user's profile |
| `GET` | `/api/applications/stats` | Aggregated counts & follow-ups for the authenticated user only |
| `GET` | `/api/applications` | List the authenticated user's applications (`search`, `status`, `workMode`, `sortBy`, `order`, `page`, `limit`) |
| `GET` | `/api/applications/:id` | Fetch a single owned application (`404` if missing or owned by another user) |
| `POST` | `/api/applications` | Create a new application (server assigns `owner` from JWT) |
| `PATCH` | `/api/applications/:id` | Update allowlisted fields on an owned application (`owner` cannot be changed) |
| `DELETE` | `/api/applications/:id` | Delete an owned application (`404` if missing or owned by another user) |

Responses follow a consistent envelope:
- Success: `{ success: true, message?, data, pagination? }`
- Error: `{ success: false, message, details? }`

## Security Notes

- Database credentials and `JWT_SECRET` exist only in `server/.env` (ignored by root and backend `.gitignore` files).
- `validateMongoUri()` fails safely on missing/malformed URIs, placeholder `<`/`>` characters, or invalid database names without logging secrets.
- Passwords are validated against bcrypt's 72-byte UTF-8 limit on both register and login, hashed with bcrypt (cost `12`), and stripped from all API responses.
- JWTs are strictly pinned to `HS256` and verified against a live user record in MongoDB on every protected request.
- Every `/api/applications` query and aggregation is scoped to `req.user.id`; cross-user ID lookups return `404` to avoid disclosing record existence.
- API validation strips unknown properties (including client-supplied `owner` fields) to prevent mass assignment and enforces strict 24-character hex ObjectIds.
- Job URLs only accept `http://` and `https://` protocols on both backend and frontend.

## Roadmap

- HttpOnly cookie-based sessions with refresh tokens for production persistence
- Automated unit and integration test suites (`npm test`)
- Application analytics charts and CSV export
