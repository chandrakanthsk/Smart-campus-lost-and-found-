# CampFound (CD01) — Requirements Coverage & Traceability Matrix

**Project:** CampFound — Smart Campus Lost and Found Management System  
**Tagline:** Lost on Campus. Found with CampFound.  
**Project ID:** CD01  
**Institution:** Bannari Amman Institute of Technology  
**Stack:** React (Vite) + React Router DOM + Recharts · Node.js / Express · SQLite (`node:sqlite`)

---

## Compulsory 7 Functional Requirements Traceability Matrix

| # | Functional Requirement | Status | Frontend Page(s) | Backend API Endpoint(s) | Database Table(s) | Test Case | Actual Result | Remaining Issues |
|---|---|---|---|---|---|---|---|---|
| **1** | **User Registration & Login** (Students & Faculty common portal, separate Admin login, no public admin registration, forgot/reset password, profile edit, RBAC) | **Completed** | `/` (`StudentLoginPage`), `/register` (`RegisterPage`), `/forgot-password` (`ForgotPasswordPage`), `/student/profile` (`ProfilePage`), `/admin/login` (`AdminLoginPage`) | `POST /api/auth/register`, `POST /api/auth/login`, `POST /api/auth/logout`, `GET /api/auth/me`, `GET /api/auth/config`, `POST /api/auth/forgot-password`, `POST /api/auth/reset-password`, `PATCH /api/profile` | `users`, `sessions`, `password_reset_requests`, `audit_logs` | Student reg, Faculty reg, Duplicate reject, Public admin reg reject, Invalid login reject, Real password recovery & reset, Student/Faculty login, Unauthorized admin access block, Profile update | **PASS** (9/9) | Production SMTP email transport not wired; dev recovery URL is returned directly when `NODE_ENV !== 'production'`. |
| **2** | **Lost Item Reporting** (11 categories, brand, colour, date/time, preset+custom location, image upload+preview, unique ID, private details, auto-matching, edit & status tracking) | **Completed** | `/student/report-lost` (`ReportLostPage`), `/student/my-reports` (`MyReportsPage`) | `POST /api/lost-items`, `PATCH /api/lost-items/:id`, `GET /api/my-reports`, `GET /api/uploads/:filename` | `lost_items`, `item_matches`, `status_history`, `notifications` | Lost report + PNG upload, Image retrieval via `/api/uploads/:filename`, Unique `LST-` ID, Auto-match trigger | **PASS** (2/2) | None. |
| **3** | **Found Item Reporting** (storage location options, confidential clues & verification question, image upload+preview, unique ID, auto-matching & owner notification) | **Completed** | `/student/report-found` (`ReportFoundPage`), `/student/my-reports` (`MyReportsPage`) | `POST /api/found-items`, `PATCH /api/found-items/:id`, `GET /api/my-reports` | `found_items`, `item_matches`, `status_history`, `notifications` | Found report submission, Auto-match trigger, Confidential `private_details` hidden on public browse | **PASS** (2/2) | None. |
| **4** | **Search & Filter System** (combined search across name/keywords/desc/category/brand/colour/location/ID, Lost/Found, category, location, date range, status, sort, grid/list, pagination, detail modal) | **Completed** | `/student/browse-items` (`BrowseItemsPage`), `ItemDetailModal` | `GET /api/browse`, `GET /api/items/detail/:kind/:id`, `GET /api/meta` | `lost_items`, `found_items`, `status_history` | Combined keyword + type + category + location browse, Confidential field exclusion | **PASS** (2/2) | None. |
| **5** | **Intelligent Rule-Based Matching System** (25% name, 20% category, 20% description, 15% location, 5% brand, 5% colour, 10% date/time; Strong ≥85%, Possible 60–84%, Low <60%; deduped storage & notifications) | **Completed** | `/student/matches` (`SmartMatchesPage`), `/admin/matches` (`AdminMatchesPage`) | `GET /api/matches`, `recalculateMatchesForLost()`, `recalculateMatchesForFound()` | `item_matches`, `notifications` | Casio calculator lost vs found automatic match (`>=85%` Strong Match) | **PASS** (1/1) | Rule-based weighted text/fuzzy engine (not a trained ML/AI model). |
| **6** | **Claim Verification & OTP Handover** (hidden questions, proof photo, admin review, approve/reject/request evidence, AES-256-GCM private 6-digit OTP, expiry, max 5 attempts, atomic handover transaction, receipt, close competing claims) | **Completed** | `ClaimModal`, `/student/my-claims` (`MyClaimsPage`), `/admin/claims` (`AdminClaimsPage`), `/admin/handover` (`AdminHandoverPage`) | `POST /api/claims`, `PATCH /api/claims/:id/evidence`, `GET /api/claims/mine`, `GET /api/admin/claims`, `PATCH /api/admin/claims/:id`, `GET /api/admin/handovers`, `POST /api/admin/handovers/:claimId/verify` | `ownership_claims`, `handover_verifications`, `status_history`, `notifications` | Claim submit, Admin approve + OTP gen, Raw OTP hidden from admin list, Claimant sees private OTP, Expired OTP reject, OTP verify + receipt, Duplicate handover block, Admin reject | **PASS** (8/8) | None. |
| **7** | **Admin Dashboard** (10 real KPI cards, User Mgmt, Lost/Found Mgmt, Moderation, Matching Mgmt, Claim Verification, OTP Handover, 7 Recharts Analytics panels, Audit & Status History) | **Completed** | `/admin/dashboard`, `/admin/users`, `/admin/lost-items`, `/admin/found-items`, `/admin/matches`, `/admin/claims`, `/admin/handover`, `/admin/analytics`, `/admin/activity` | `GET /api/admin/overview`, `GET/PATCH /api/admin/users*`, `GET/PATCH/DELETE /api/admin/lost-items*`, `GET/PATCH/DELETE /api/admin/found-items*`, `GET /api/admin/claims`, `GET/POST /api/admin/handovers*`, `GET /api/admin/analytics`, `GET /api/admin/activity` | All tables (`users`, `lost_items`, `found_items`, `item_matches`, `ownership_claims`, `handover_verifications`, `audit_logs`, `status_history`) | Admin login, Inappropriate report removal, Overview real stats, Analytics payload | **PASS** (4/4) | None. |

---

## Additional Platform Requirements

| Feature | Status | Evidence / Test |
|---|---|---|
| **In-App Notifications** (DB-backed, unread count, mark read, mark all read, link navigation) | **Completed** | **PASS** (`GET /api/notifications`, `PATCH /api/notifications/read-all`) |
| **URL-Based Routing** (22 routes across `5173` & `5000`, refresh-safe SPA fallback) | **Completed** | **PASS** (22/22 routes returned `200 OK` on both Vite & Express) |
| **Production Build** (`vite build`) | **Completed** | **PASS** (2,635 modules transformed, zero build errors) |
| **Automated Visual/Browser UI Check** | **Not Executed** | Chrome remote debugging (`chrome://inspect/#remote-debugging`) is not enabled on this machine; manual browser check recommended on `http://localhost:5173`. |

**Executed Automated Suite Summary:** `30 / 30 PASS` (`node server/scripts/test-suite.js`).
