# CareerTrack

CareerTrack is a full-stack **Job Application Tracking System** built with React, Vite, Tailwind CSS, Node.js, Express, and MongoDB Atlas. It helps job seekers organize applications, track interview stages, manage follow-up dates, and monitor search progress from a clean, responsive dashboard.

## Features

- **Dashboard Overview:** Live KPI cards (`Total`, `Saved`, `Applied`, `Interviews`, `Offers`, `Rejected`), plus counts for `Assessments`, `Withdrawn`, and `Upcoming follow-ups`, powered by MongoDB aggregation.
- **Full CRUD Management:** Create, view complete details, edit, and delete job applications with accessible modals and confirmation dialogs.
- **Search, Filter, Sort & Pagination:** Debounced search by company, role, or location; filter by status and work mode; sort by supported fields (`asc`/`desc`); server-side pagination.
- **Responsive UI:** Fixed desktop sidebar, slide-over mobile navigation drawer, scrollable data table on tablet/desktop, and clean card layout on mobile.
- **Validation & Security:** Client-side and server-side validation, strict field allowlisting against mass assignment, safe `http://`/`https://` URL checks, centralized error handling, origin-restricted CORS, graceful shutdown, and environment-based credential management.
- **Settings Status View:** Live backend health and MongoDB connectivity check (single-user MVP — JWT authentication is planned for a future milestone).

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
   ```

   > **Important:** Remove any `<` and `>` placeholder brackets around credentials, include `/careertrack` before `?`, and never commit `.env` files to Git.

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

## API Overview

Base URL: `/api`

| Method | Endpoint | Description |
|---|---|---|
| `GET` | `/` | API welcome response |
| `GET` | `/api/health` | Server & MongoDB connection health check |
| `GET` | `/api/applications/stats` | Aggregated counts by status, work mode, and upcoming follow-ups |
| `GET` | `/api/applications` | List applications (`search`, `status`, `workMode`, `sortBy`, `order`, `page`, `limit`) |
| `GET` | `/api/applications/:id` | Fetch a single application by ObjectId |
| `POST` | `/api/applications` | Create a new job application |
| `PATCH` | `/api/applications/:id` | Update allowlisted fields on an application |
| `DELETE` | `/api/applications/:id` | Delete an application by ObjectId |

Responses follow a consistent envelope:
- Success: `{ success: true, message?, data, pagination? }`
- Error: `{ success: false, message, details? }`

## Security Notes

- Database credentials exist only in `server/.env` (ignored by root and backend `.gitignore` files).
- `validateMongoUri()` fails safely on missing/malformed URIs, placeholder `<`/`>` characters, or invalid database names without logging secrets.
- API validation strips unknown properties to prevent mass assignment and validates strict 24-character hex ObjectIds.
- Job URLs only accept `http://` and `https://` protocols on both backend and frontend.

## Roadmap

- JWT authentication and multi-user accounts
- Automated unit and integration test suites (`npm test`)
- Application analytics charts and CSV export
