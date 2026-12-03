# StreamX — OTT Platform Prototype (3rd Year CSE Software Engineering Project)

A full-stack web application prototype of the **OTT Platform** built using **Node.js, Express, SQLite3, HTML5, CSS3, Bootstrap 5, and Vanilla JavaScript**, strictly aligned with the Data Flow Diagrams (Level 0, Level 1, and Level 2) and Data Dictionary in `OTT_Platform_SRS.docx`.

## Folder Structure
```
ott_platform_prototype/
├── package.json          # Node.js dependencies (express, sqlite3)
├── database.js           # Relational schema (D1–D4 + DRM_Key_Store) & seed data
├── server.js             # Backend REST APIs organized by DFD Processes 1.0–6.0
├── README.md             # Setup instructions & DFD mapping
└── public/
    ├── index.html        # Multi-view UI (Auth, Discovery, Player, Billing, Admin)
    ├── style.css         # Custom styling
    └── app.js            # Frontend state, telemetry & API integration
```

## How to Run Locally
1. Ensure **Node.js** (v16+) is installed.
2. Open a terminal inside `ott_platform_prototype/` and run:
   ```bash
   npm install
   npm start
   ```
3. Open **http://localhost:3000** in your browser.

## Pre-Seeded Demo Accounts
- **Subscriber Account:** `ayush@ott.in` / Password: `123456` (Includes Main Profile + PIN-protected Kids Profile `1234` and active Basic Plan)
- **Content Admin Account:** `admin@ott.in` / Password: `admin123`

## Mapping to SRS Data Flow Diagrams (DFD)
- **Process 1.0 (Manage User Accounts → `D1 User_Accounts`):** OTP-verified Sign Up, Login with SHA-256 password hashing, Multi-Profile management (with Kids `U`-rating filter & Parental PIN), and Active Device tracking/logout.
- **Process 2.0 (Manage Subscription & Payment → `D2 Subscriptions`):** Plan comparison (Mobile/Basic/Premium), simulated external Payment Gateway checkout (UPI, Cards, Net Banking, Wallets + simulated failure mode), and GST Invoice generation.
- **Process 3.0 (Manage Content → `D3 Content_Catalogue` & `DRM_Key_Store`):** Admin content ingestion, simulated HLS/DASH transcoding, regional geo-licensing rules, and DRM key assignment.
- **Process 4.0 (Search & Recommend):** Keyword search, Genre & Audio Language filters, and Profile Watchlist management.
- **Process 5.0 (Level 2 Decomposition — Stream Content):**
  - `5.1 Verify Access`: Validates active subscription, plan tier, and regional licensing rights.
  - `5.2 Select Stream Quality`: Adaptive Bitrate (ABR) selector based on simulated client bandwidth (`1.5` / `5.0` / `12.0` Mbps).
  - `5.3 Deliver Video Stream`: Simulates CDN edge node routing and issues a session DRM Licence ID.
  - `5.4 Update Playback Progress`: Saves watch timestamps to `D4 Viewing_History` for Continue Watching resume.
- **Process 6.0 (Generate Reports):** Subscriber Viewing History table and Admin/Content Provider KPI & Royalty report.
