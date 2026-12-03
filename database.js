const sqlite3 = require('sqlite3').verbose();
const crypto = require('crypto');
const path = require('path');

const dbPath = path.join(__dirname, 'ott_platform.db');
const db = new sqlite3.Database(dbPath);

function hashPassword(pw) {
  return crypto.createHash('sha256').update(pw).digest('hex');
}

db.serialize(() => {
  // D1: User Accounts & Profiles + Devices (SRS Table 2: User_Accounts)
  db.run(`CREATE TABLE IF NOT EXISTS user_accounts (
    user_id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    email TEXT UNIQUE NOT NULL,
    mobile_no TEXT NOT NULL,
    password_hash TEXT NOT NULL,
    country TEXT DEFAULT 'India',
    role TEXT DEFAULT 'subscriber'
  )`);

  db.run(`CREATE TABLE IF NOT EXISTS profiles (
    profile_id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    profile_name TEXT NOT NULL,
    is_kids INTEGER DEFAULT 0,
    age_rating_limit TEXT DEFAULT '18+',
    parental_pin TEXT,
    FOREIGN KEY(user_id) REFERENCES user_accounts(user_id)
  )`);

  db.run(`CREATE TABLE IF NOT EXISTS user_devices (
    device_id TEXT PRIMARY KEY,
    user_id INTEGER NOT NULL,
    device_name TEXT NOT NULL,
    last_active TEXT NOT NULL,
    FOREIGN KEY(user_id) REFERENCES user_accounts(user_id)
  )`);

  // D2: Subscriptions & Invoices (SRS Table 2: Subscriptions & Invoice)
  db.run(`CREATE TABLE IF NOT EXISTS subscription_plans (
    plan_id INTEGER PRIMARY KEY AUTOINCREMENT,
    plan_name TEXT NOT NULL,
    price REAL NOT NULL,
    validity_days INTEGER NOT NULL,
    max_quality TEXT NOT NULL,
    max_screens INTEGER NOT NULL,
    offline_allowed INTEGER DEFAULT 1
  )`);

  db.run(`CREATE TABLE IF NOT EXISTS subscriptions (
    subscription_id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    plan_id INTEGER NOT NULL,
    plan_name TEXT NOT NULL,
    start_date TEXT NOT NULL,
    end_date TEXT NOT NULL,
    auto_renew INTEGER DEFAULT 1,
    payment_status TEXT NOT NULL,
    FOREIGN KEY(user_id) REFERENCES user_accounts(user_id)
  )`);

  db.run(`CREATE TABLE IF NOT EXISTS invoices (
    invoice_no TEXT PRIMARY KEY,
    user_id INTEGER NOT NULL,
    plan_name TEXT NOT NULL,
    amount REAL NOT NULL,
    tax REAL NOT NULL,
    payment_method TEXT NOT NULL,
    transaction_id TEXT NOT NULL,
    invoice_date TEXT NOT NULL
  )`);

  // D3: Content Catalogue (SRS Table 2: Content_Catalogue)
  db.run(`CREATE TABLE IF NOT EXISTS content_catalogue (
    title_id INTEGER PRIMARY KEY AUTOINCREMENT,
    title TEXT NOT NULL,
    genre TEXT NOT NULL,
    language TEXT NOT NULL,
    cast_members TEXT NOT NULL,
    duration_mins INTEGER NOT NULL,
    age_rating TEXT NOT NULL,
    region_rights TEXT NOT NULL,
    release_year INTEGER NOT NULL,
    required_plan TEXT DEFAULT 'Mobile',
    status TEXT DEFAULT 'Published',
    poster_color TEXT DEFAULT '#1e293b',
    video_url TEXT NOT NULL,
    synopsis TEXT NOT NULL
  )`);

  // D4: Viewing History & Watchlist (SRS Table 2: Viewing_History)
  db.run(`CREATE TABLE IF NOT EXISTS viewing_history (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    profile_id INTEGER NOT NULL,
    title_id INTEGER NOT NULL,
    last_position INTEGER DEFAULT 0,
    watch_time INTEGER DEFAULT 0,
    updated_at TEXT NOT NULL,
    UNIQUE(profile_id, title_id)
  )`);

  db.run(`CREATE TABLE IF NOT EXISTS watchlist (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    profile_id INTEGER NOT NULL,
    title_id INTEGER NOT NULL,
    added_at TEXT NOT NULL,
    UNIQUE(profile_id, title_id)
  )`);

  // DRM Key Store (SRS Table 2: DRM_Key_Store)
  db.run(`CREATE TABLE IF NOT EXISTS drm_key_store (
    title_id INTEGER PRIMARY KEY,
    key_id TEXT NOT NULL,
    content_key TEXT NOT NULL,
    licence_policy TEXT NOT NULL
  )`);

  // Seed default plans if empty
  db.get("SELECT COUNT(*) as count FROM subscription_plans", (err, row) => {
    if (row && row.count === 0) {
      const stmt = db.prepare("INSERT INTO subscription_plans (plan_name, price, validity_days, max_quality, max_screens, offline_allowed) VALUES (?, ?, ?, ?, ?, ?)");
      stmt.run("Mobile", 149, 30, "480p SD", 1, 1);
      stmt.run("Basic", 299, 30, "720p HD", 2, 1);
      stmt.run("Premium", 499, 30, "1080p Full HD / 4K", 4, 1);
      stmt.finalize();
    }
  });

  // Seed demo users (Subscriber & Content Admin)
  db.get("SELECT COUNT(*) as count FROM user_accounts", (err, row) => {
    if (row && row.count === 0) {
      db.run(
        "INSERT INTO user_accounts (name, email, mobile_no, password_hash, country, role) VALUES (?, ?, ?, ?, ?, ?)",
        ["Ayush Bardhan", "ayush@ott.in", "9876543210", hashPassword("123456"), "India", "subscriber"],
        function () {
          const uid = this.lastID;
          db.run("INSERT INTO profiles (user_id, profile_name, is_kids, age_rating_limit, parental_pin) VALUES (?, ?, ?, ?, ?)", [uid, "Ayush (Main)", 0, "18+", ""]);
          db.run("INSERT INTO profiles (user_id, profile_name, is_kids, age_rating_limit, parental_pin) VALUES (?, ?, ?, ?, ?)", [uid, "Kids Zone", 1, "U", "1234"]);
          db.run("INSERT INTO subscriptions (user_id, plan_id, plan_name, start_date, end_date, auto_renew, payment_status) VALUES (?, ?, ?, ?, ?, ?, ?)",
            [uid, 2, "Basic", "2026-12-01", "2026-12-31", 1, "Active"]);
        }
      );
      db.run(
        "INSERT INTO user_accounts (name, email, mobile_no, password_hash, country, role) VALUES (?, ?, ?, ?, ?, ?)",
        ["Content Admin", "admin@ott.in", "9999988888", hashPassword("admin123"), "India", "admin"]
      );
    }
  });

  // Seed sample licensed OTT catalogue with open-source sample HLS/MP4 streams
  db.get("SELECT COUNT(*) as count FROM content_catalogue", (err, row) => {
    if (row && row.count === 0) {
      const titles = [
        ["Cyber Kolkata 2099", "Sci-Fi", "Hindi", "Arjun Sen, Riya Das", 128, "16+", "India", 2026, "Mobile", "Published", "#1d4ed8",
         "https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/BigBuckBunny.mp4",
         "A rogue systems engineer uncovers a hidden surveillance grid across Salt Lake Sector V."],
        ["The Last Over", "Drama", "Hindi", "Vikramaditya, Kabir Roy", 142, "U", "India", 2025, "Mobile", "Published", "#047857",
         "https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ElephantsDream.mp4",
         "An underdog football club from Kolkata battles odds to reach the national finals."],
        ["Midnight Express Thriller", "Thriller", "English", "Liam Vance, Clara Oswald", 115, "18+", "India, US, UK", 2026, "Basic", "Published", "#b91c1c",
         "https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/TearsOfSteel.mp4",
         "A high-stakes forensic investigation aboard an overnight sleeper train."],
        ["Chhota Bheem & Space Rangers", "Anime", "Bengali", "Voice Cast", 78, "U", "India", 2025, "Mobile", "Published", "#d97706",
         "https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerBlazes.mp4",
         "An animated space adventure specially curated for kids profiles."],
        ["Monsoon Melodies", "Romance", "Tamil", "Karthik S, Meera N", 134, "13+", "India", 2026, "Basic", "Published", "#7c3aed",
         "https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerEscapes.mp4",
         "Two classical musicians reconnect during the monsoon rains in Chennai."],
        ["Haunted Haveli", "Horror", "Hindi", "Manoj K, Tara Sharma", 110, "18+", "India", 2024, "Premium", "Published", "#334155",
         "https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/Sintel.mp4",
         "Paranormal investigators spend three nights inside an abandoned heritage mansion."]
      ];

      const ins = db.prepare(`INSERT INTO content_catalogue 
        (title, genre, language, cast_members, duration_mins, age_rating, region_rights, release_year, required_plan, status, poster_color, video_url, synopsis) 
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
      const drmIns = db.prepare(`INSERT INTO drm_key_store (title_id, key_id, content_key, licence_policy) VALUES (?, ?, ?, ?)`);

      titles.forEach((t, idx) => {
        ins.run(t, function () {
          const tid = this.lastID;
          drmIns.run(tid, `KID-OTT-00${tid}`, crypto.randomBytes(8).toString('hex'), `DRM-WIDE-V1-${t[8].toUpperCase()}`);
        });
      });
      ins.finalize();
    }
  });
});

module.exports = { db, hashPassword };
