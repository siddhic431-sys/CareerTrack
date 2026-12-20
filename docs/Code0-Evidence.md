# CodeZero (Code0) Evidence Report — CareerTrack

This document summarizes the **four actual CodeZero activities** performed during the CareerTrack Frigga Cloud Labs Software Developer Intern assessment. Because embedded screenshot rendering in [Code0-Evidence.pdf](Code0-Evidence.pdf) may not preview reliably in every PDF viewer, this Markdown report serves as the primary readable reference while the PDF is retained as supplementary evidence.

> **Transparency Note:** CareerTrack was built using **two distinct AI-assisted workflows**:
> - **Antigravity-assisted development** handled step-by-step scaffolding, feature implementation, test authoring, and documentation across Phases 1–3.
> - **CodeZero** was used specifically for the four targeted review and debugging activities documented below.
>
> No screenshots, test executions, or independent third-party audits are fabricated in this report. Every verification result reflects actual recorded outputs.

---

## Activity 1 — Architecture Exploration

- **Objective:** Inspect the repository structure, trace frontend-to-backend data flow, and evaluate architectural boundaries for maintainability and scalability.
- **AI Assistance (CodeZero):** Explored the modular layout across `client/src/` (pages, components, contexts, hooks, services, constants, utilities) and `server/` (routes, controllers, middleware, models, config, utilities), tracing how authenticated requests flow from the React 19 SPA through Express 5 middleware into Mongoose models.
- **Findings:** Confirmed clear separation of concerns between presentation, API client, routing/validation, controllers, business utilities, and persistence layers, and identified targeted architectural improvements and documentation details worth highlighting.
- **Verification Performed:** Cross-checked the architectural review against the actual tracked repository files and `server/server.js` single-service request pipeline.
- **Outcome:** Confirmed the existing modular architecture and informed the system architecture overview, Mermaid diagrams, and folder structure documented in [README.md](../README.md).

---

## Activity 2 — Security Review

- **Objective:** Review authentication, session lifecycle management, CSRF protection, and per-user data isolation to confirm there were no weak security boundaries.
- **AI Assistance (CodeZero):** Audited HttpOnly cookie settings (`ct_access`, `ct_refresh`, `ct_csrf`), JWT `ver`/`sid` revocation logic, refresh-token rotation and replay protection, double-submit `X-CSRF-Token` validation, CORS origin allowlisting, Helmet headers/CSP, and strict `owner` scoping across protected endpoints.
- **Findings:** Confirmed that core security controls aligned with the documented design (no tokens returned in JSON bodies or stored in `localStorage`, fail-closed CSRF and origin checks, server-assigned `owner` IDs, and no weakening of replay protection or CSP).
- **Verification Performed:** Verified against the automated backend regression suite executed prior to the UI-only fix (`61/61` tests passed across `23` suites on isolated loopback `MongoMemoryReplSet`). Independent third-party penetration testing was not performed.
- **Outcome:** Confirmed core security boundaries remained intact with no regressions introduced during the review.

---

## Activity 3 — Database Integrity Review

- **Objective:** Verify MongoDB transaction boundaries, concurrency guards, cascading deletion rules, and indexing across CareerTrack's 12 collections.
- **AI Assistance (CodeZero):** Reviewed `withTransaction()` boundaries, optimistic concurrency checks (`statusVersion` / `version`), write-conflict serialization for concurrent resume deletion vs. linking/analysis creation, atomic quota counters (`ResumeQuota`, `AnalysisQuota`), cascading deletion behavior (application, interview, reminder, resume unlink, and 12-collection account deletion), and owner-scoped indexes.
- **Findings:** Confirmed transactional consistency, quota safety, and index coverage across the separate owner-scoped collections without unbounded embedded arrays.
- **Verification Performed:** Aligned with the pre-fix automated backend regression suite (`61/61` tests passed across `23` suites, including cross-feature E2E lifecycle Workflows A–D and concurrent race-condition tests). No production database migrations or Atlas modifications were executed.
- **Outcome:** Reinforced confidence in database integrity, cascading cleanup, and indexing behavior prior to final submission.

---

## Activity 4 — Debugging (Applications Table Dark-Mode Styling)

- **Objective:** Fix dark-mode styling and contrast defects observed in the Applications table so rows, headers, dividers, and work-mode badges display cleanly in Dark mode without breaking Light mode.
- **AI Assistance (CodeZero):** Diagnosed missing dark-mode utility classes and surface mapping in three frontend styling files and applied targeted fixes:
  - [`client/src/components/ApplicationsTable.jsx`](../client/src/components/ApplicationsTable.jsx) — added dark variants for the table container, header row, body dividers, and row hover (`dark:border-slate-700`, `dark:bg-slate-900`, `dark:bg-slate-800`, `dark:text-slate-300`, `dark:divide-slate-700`, `dark:hover:bg-slate-800/70`).
  - [`client/src/constants/applications.js`](../client/src/constants/applications.js) — added dark-mode badge variants for `WORK_MODE_BADGE_STYLES` (`Remote`, `Hybrid`, `Onsite`).
  - [`client/src/index.css`](../client/src/index.css) — added `html.dark .bg-slate-50\/75` surface token override mapping to `--ct-surface-elevated`.
- **Findings:** The table header tint (`bg-slate-50/75`), table container/divider classes, and work-mode badges lacked explicit dark-mode contrast rules.
- **Verification Performed:**
  - **After the UI fix:** Frontend lint passed (`0` warnings, `0` errors across `100` files via `oxlint`) and production build passed (`vite build` in `2.34s`).
  - **Visual check:** The Applications table was visually checked in **Dark** and **Light** modes after the fix.
  - **Pre-fix backend suite:** The `61/61` backend test suite (`23` suites) ran **before** this UI-only fix and was not re-run afterward.
  - **Still unverified:** **System mode** and full manual regression testing across all routes/viewports remain unverified.
- **Outcome:** Resolved the Applications table dark-mode styling defects with zero changes to backend logic, API contracts, or business rules.

---

## Summary of Verification Status

| Check | Scope / Timing | Recorded Result |
| --- | --- | --- |
| Backend regression suite (`npm --prefix server test`) | **Before** Activity 4 UI fix (isolated `MongoMemoryReplSet`) | **61/61 passed** across **23 suites** |
| Frontend lint (`npm --prefix client run lint`) | **After** Activity 4 UI fix | **Passed** (`0` warnings, `0` errors, `100` files) |
| Production build (`npm --prefix client run build`) | **After** Activity 4 UI fix | **Passed** (`vite build`, `2.34s`) |
| Visual check — Applications table | **After** Activity 4 UI fix | **Checked in Dark & Light modes** |
| System mode & full manual regression QA | All routes & viewports | **Unverified** |
| Live Render HTTPS & independent pen-test | Production deployment | **Unverified** |

## Supplementary Evidence

- [Code0-Evidence.pdf](Code0-Evidence.pdf) — original PDF export retained as supplementary evidence (`9` pages, `17` embedded JPEG images).
