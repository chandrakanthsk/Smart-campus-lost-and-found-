# CampFound (CD01) — Smart Campus Lost and Found Management System

**Tagline:** *Lost on Campus. Found with CampFound.*  
**Institution:** Bannari Amman Institute of Technology  
**Project ID:** CD01

CampFound is a full-stack Smart Campus Lost and Found Management System featuring a unified Student/Faculty portal, a separate purple/indigo Administrator portal, an intelligent rule-based weighted matching engine, confidential claim verification, and single-use 6-digit OTP physical handover verification.

---

## Technology Stack
- **Frontend:** React 18, Vite 6, React Router DOM 7, Framer Motion, Lucide React, Recharts
- **Backend:** Node.js 24, Express 4, Helmet, Express Rate Limit, Cookie Parser
- **Database:** SQLite (`node:sqlite` with WAL mode & foreign keys)
- **Security:** Salted `crypto.scrypt` password hashing, `HttpOnly` SHA-256 hashed sessions, CSRF tokens (`X-CSRF-Token`), AES-256-GCM encrypted private handover OTPs, magic-byte validated image uploads stored in `server/uploads/`

---

## Architecture & Database Tables
- `users` — Students, faculty, and administrators (`role`, `email`, `identifier`, `department`, `year_of_study`, `password_hash`, `profile_image`, `is_active`, `last_login`)
- `sessions` — Server-side hashed session tokens + CSRF tokens
- `password_reset_requests` — Expiring hashed recovery tokens (`used_at`)
- `lost_items` — Unique `LST-YYYYMMDD-XXXX` reports with photo URL, attributes, private details, status, archive/moderation fields
- `found_items` — Unique `FND-YYYYMMDD-XXXX` reports with storage location, confidential details, verification question, status
- `item_matches` — Weighted matching scores (`0–100%`), tier, JSON breakdown, explanation (`UNIQUE(lost_item_id, found_item_id)`)
- `ownership_claims` — Claims with proof image, verification answers, remarks, status
- `handover_verifications` — 6-digit OTP hash, encrypted private copy, expiry, attempts, atomic receipt code
- `notifications` — DB-backed in-app notifications with deduplication keys
- `status_history` & `audit_logs` — Complete status and administrator audit trail
- *(Legacy `items` and `claims` tables are preserved non-destructively.)*

---

## Setup & Startup Commands (Windows PowerShell)

```powershell
# 1. Install dependencies (already installed)
npm.cmd --prefix server install
npm.cmd --prefix client install

# 2. Build production frontend bundle
npm.cmd --prefix client run build

# 3. Provision an Administrator account securely (no hardcoded passwords)
npm.cmd --prefix server run create-admin

# 4. (Optional) Load realistic hackathon demo dataset
npm.cmd --prefix server run seed-demo

# 5. Start Backend API (port 5000)
npm.cmd --prefix server start

# 6. Start Frontend Dev Server (port 5173, proxies /api -> 5000)
npm.cmd --prefix client run dev

# 7. Run automated end-to-end test suite (30 checks)
node server/scripts/test-suite.js
```

### Optional Environment Variables (`server/.env`)
- `PORT=5000`
- `ALLOWED_EMAIL_DOMAIN=bitsathy.ac.in` *(optional college domain restriction)*
- `MATCH_WEIGHT_NAME=25`, `MATCH_WEIGHT_CATEGORY=20`, `MATCH_WEIGHT_DESCRIPTION=20`, `MATCH_WEIGHT_LOCATION=15`, `MATCH_WEIGHT_BRAND=5`, `MATCH_WEIGHT_COLOR=5`, `MATCH_WEIGHT_DATETIME=10`
- `MATCH_THRESHOLD_STRONG=85`, `MATCH_THRESHOLD_POSSIBLE=60`
- `OTP_SECRET=...` *(optional override; otherwise auto-generated at `server/data/.otp_key`)*

---

## Working URLs

### User Portal (Common for Students & Faculty)
- `http://localhost:5173/` — User Login (with subtle `Administrator Login ↗` link)
- `http://localhost:5173/register` — Student / Faculty Registration
- `http://localhost:5173/forgot-password` — Password Recovery & Reset
- `http://localhost:5173/student/dashboard` — User Dashboard
- `http://localhost:5173/student/report-lost` — Report Lost Item
- `http://localhost:5173/student/report-found` — Report Found Item
- `http://localhost:5173/student/browse-items` — Search & Filter
- `http://localhost:5173/student/matches` — Smart Matches
- `http://localhost:5173/student/my-reports` — My Reports
- `http://localhost:5173/student/my-claims` — My Claims & Private Collection OTP
- `http://localhost:5173/student/notifications` — Notifications
- `http://localhost:5173/student/profile` — Profile

### Admin Portal
- `http://localhost:5173/admin/login` — Separate Administrator Login
- `http://localhost:5173/admin/dashboard` — Overview (10 real KPI cards)
- `http://localhost:5173/admin/users` — User Management
- `http://localhost:5173/admin/lost-items` — Lost Report Management
- `http://localhost:5173/admin/found-items` — Found Report Management
- `http://localhost:5173/admin/matches` — Matching Management
- `http://localhost:5173/admin/claims` — Claim Verification
- `http://localhost:5173/admin/handover` — Secure OTP Handover
- `http://localhost:5173/admin/analytics` — Analytics Charts (Recharts)
- `http://localhost:5173/admin/activity` — Audit & Status History

*(All URLs are also served directly on `http://localhost:5000` from the production build.)*

---

## Live Hackathon Demonstration Script
1. Register a **Student** account at `/register`.
2. Log in at `/` and open **Report Lost Item** (`/student/report-lost`) — submit a *Black Casio fx-991EX Scientific Calculator* lost at *AS Block (Academic Block)*.
3. Log out, register/log in as a **Faculty** member (or second student), and report a matching **Found** *Casio fx-991EX Calculator* at *AS Block* with a hidden verification question & answer.
4. Open **Browse Items** (`/student/browse-items`) and test keyword, category, location, date, and Grid/List filters.
5. Switch back to the Student and open **Smart Matches** (`/student/matches`) — show the **Strong Match** percentage and rule-based breakdown.
6. Click **Submit Claim**, answer the hidden verification question, and upload proof.
7. Sign in via `/admin/login` using the account created via `npm.cmd --prefix server run create-admin`.
8. Open **Claim Verification** (`/admin/claims`) → review private details side-by-side → **Approve & Generate OTP**.
9. In the Student session, open **My Claims** (`/student/my-claims`) to read the private **6-digit Collection OTP**.
10. In the Admin session, open **Secure Handover** (`/admin/handover`) → enter the 6-digit OTP → verify physical return and generate the receipt code (`RCP-...`).
11. Open **Admin Dashboard** (`/admin/dashboard`) and **Analytics** (`/admin/analytics`) to show updated live recovery statistics and charts.

---

## Novelty Features
- **Rule-Based Weighted Matching Engine** with configurable weights, fuzzy Levenshtein keyword similarity, date/time compatibility scoring, and transparent attribute explanations (not falsely represented as a trained AI model).
- **Confidential Blind Verification** separating hidden finder clues from public listings while presenting claimants with verification prompts.
- **OTP-Verified Physical Handover** using AES-256-GCM encrypted claimant-only codes, 48-hour expiry, 5-attempt lockout, atomic SQLite transactions, automatic closing of competing claims, and receipt codes.

## Known Limitations
- Password recovery currently returns a development link when `NODE_ENV !== 'production'` rather than sending outbound SMTP emails.
- Matching uses rule-based weighted text/fuzzy similarity rather than computer vision or a trained ML model.
- Automated visual Chrome screenshot verification was skipped because Chrome remote debugging is not enabled locally.

See [REQUIREMENTS_COVERAGE.md](./REQUIREMENTS_COVERAGE.md) for the full traceability matrix and actual test results.
