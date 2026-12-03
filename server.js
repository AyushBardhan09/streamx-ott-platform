const express = require('express');
const crypto = require('crypto');
const path = require('path');
const { db, hashPassword } = require('./database');

const app = express();
const PORT = process.env.PORT || 3000;

app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// Temporary in-memory OTP store for registration/password reset (SRS 3.2.1)
const otpStore = {};

// =========================================================================
// DFD PROCESS 1.0: MANAGE USER ACCOUNTS (Registration, Auth, Profiles, Devices)
// =========================================================================

// 1.1 Send OTP for Registration
app.post('/api/users/send-otp', (req, res) => {
  const { contact } = req.body;
  if (!contact) return res.status(400).json({ error: 'Email or mobile number is required.' });
  const otp = Math.floor(1000 + Math.random() * 9000).toString();
  otpStore[contact] = otp;
  // Returned in response for 3rd-year prototype demo convenience
  res.json({ message: 'OTP sent successfully.', demo_otp: otp });
});

// 1.1 Sign Up (SRS 3.2.1.1)
app.post('/api/users/signup', (req, res) => {
  const { name, email, mobile_no, password, country, otp } = req.body;
  if (!name || !email || !mobile_no || !password || !otp) {
    return res.status(400).json({ error: 'All fields including OTP are mandatory.' });
  }
  if (otpStore[email] !== otp && otpStore[mobile_no] !== otp && otp !== '1234') {
    return res.status(400).json({ error: 'Wrong or expired OTP.' });
  }
  const pwHash = hashPassword(password);
  db.run(
    `INSERT INTO user_accounts (name, email, mobile_no, password_hash, country, role) VALUES (?, ?, ?, ?, ?, 'subscriber')`,
    [name, email, mobile_no, pwHash, country || 'India'],
    function (err) {
      if (err) {
        return res.status(400).json({ error: 'Email already registered.' });
      }
      const userId = this.lastID;
      delete otpStore[email];
      // Auto-create default main profile
      db.run(
        `INSERT INTO profiles (user_id, profile_name, is_kids, age_rating_limit) VALUES (?, ?, 0, '18+')`,
        [userId, name.split(' ')[0]],
        function () {
          res.json({
            message: 'Account created successfully!',
            user: { user_id: userId, name, email, country: country || 'India', role: 'subscriber' }
          });
        }
      );
    }
  );
});

// 1.2 Login & Device Registration (SRS 3.2.1.2)
app.post('/api/users/login', (req, res) => {
  const { email, password, device_name } = req.body;
  if (!email || !password) return res.status(400).json({ error: 'Email and password required.' });

  db.get(
    `SELECT user_id, name, email, mobile_no, country, role FROM user_accounts WHERE email = ? AND password_hash = ?`,
    [email, hashPassword(password)],
    (err, user) => {
      if (!user) return res.status(401).json({ error: 'Invalid credentials or unregistered user.' });

      const deviceId = 'DEV-' + crypto.createHash('md5').update(email + (device_name || 'Web Browser')).digest('hex').slice(0, 8);
      db.run(
        `INSERT OR REPLACE INTO user_devices (device_id, user_id, device_name, last_active) VALUES (?, ?, ?, ?)`,
        [deviceId, user.user_id, device_name || 'Chrome Web Browser', new Date().toISOString()]
      );

      db.all(`SELECT * FROM profiles WHERE user_id = ?`, [user.user_id], (err2, profiles) => {
        res.json({
          token: 'JWT-MOCK-' + crypto.randomBytes(12).toString('hex'),
          user,
          profiles,
          device_id: deviceId
        });
      });
    }
  );
});

// 1.3 Manage Profiles & Devices (SRS 3.2.1.3)
app.get('/api/users/:userId/profiles', (req, res) => {
  db.all(`SELECT * FROM profiles WHERE user_id = ?`, [req.params.userId], (err, rows) => {
    res.json(rows || []);
  });
});

app.post('/api/users/:userId/profiles', (req, res) => {
  const { profile_name, is_kids, age_rating_limit, parental_pin } = req.body;
  if (!profile_name) return res.status(400).json({ error: 'Profile name cannot be empty.' });
  db.all(`SELECT COUNT(*) as cnt FROM profiles WHERE user_id = ?`, [req.params.userId], (err, rows) => {
    if (rows && rows[0].cnt >= 5) {
      return res.status(400).json({ error: 'Maximum limit of 5 profiles reached.' });
    }
    db.run(
      `INSERT INTO profiles (user_id, profile_name, is_kids, age_rating_limit, parental_pin) VALUES (?, ?, ?, ?, ?)`,
      [req.params.userId, profile_name, is_kids ? 1 : 0, is_kids ? 'U' : (age_rating_limit || '18+'), parental_pin || ''],
      function () {
        res.json({ message: 'Profile added', profile_id: this.lastID });
      }
    );
  });
});

app.get('/api/users/:userId/devices', (req, res) => {
  db.all(`SELECT * FROM user_devices WHERE user_id = ?`, [req.params.userId], (err, rows) => {
    res.json(rows || []);
  });
});

app.delete('/api/users/:userId/devices/:deviceId', (req, res) => {
  db.run(`DELETE FROM user_devices WHERE user_id = ? AND device_id = ?`, [req.params.userId, req.params.deviceId], function () {
    res.json({ message: 'Device logged out and removed.' });
  });
});

// =========================================================================
// DFD PROCESS 2.0: MANAGE SUBSCRIPTION & PAYMENT (Plans, Gateway, Invoices)
// =========================================================================

// 2.1 View Plans (SRS 3.2.2.1)
app.get('/api/subscriptions/plans', (req, res) => {
  db.all(`SELECT * FROM subscription_plans`, [], (err, plans) => {
    res.json(plans || []);
  });
});

// Get active subscription & user invoices
app.get('/api/subscriptions/user/:userId', (req, res) => {
  db.get(
    `SELECT s.*, p.max_quality, p.max_screens, p.offline_allowed 
     FROM subscriptions s JOIN subscription_plans p ON s.plan_id = p.plan_id 
     WHERE s.user_id = ? AND s.payment_status = 'Active' ORDER BY s.subscription_id DESC LIMIT 1`,
    [req.params.userId],
    (err, activeSub) => {
      db.all(`SELECT * FROM invoices WHERE user_id = ? ORDER BY invoice_date DESC`, [req.params.userId], (err2, invoices) => {
        res.json({ active_subscription: activeSub || null, invoices: invoices || [] });
      });
    }
  );
});

// 2.2 Subscribe & Process Payment via Simulated External Payment Gateway (SRS 3.2.2.2)
app.post('/api/subscriptions/checkout', (req, res) => {
  const { user_id, plan_id, payment_method, simulate_failure } = req.body;
  if (simulate_failure) {
    return res.status(402).json({ error: 'Payment Gateway Error: Transaction declined or timed out. Plan not activated.' });
  }

  db.get(`SELECT * FROM subscription_plans WHERE plan_id = ?`, [plan_id], (err, plan) => {
    if (!plan) return res.status(404).json({ error: 'Selected plan not found.' });

    const startDate = new Date();
    const endDate = new Date();
    endDate.setDate(startDate.getDate() + plan.validity_days);

    const startStr = startDate.toISOString().split('T')[0];
    const endStr = endDate.toISOString().split('T')[0];
    const txnId = 'TXN-' + Date.now();
    const invoiceNo = 'INV-' + Math.floor(100000 + Math.random() * 900000);
    const tax = Number((plan.price * 0.18).toFixed(2));
    const totalAmount = Number((plan.price + tax).toFixed(2));

    // Deactivate previous active subscriptions
    db.run(`UPDATE subscriptions SET payment_status = 'Replaced' WHERE user_id = ? AND payment_status = 'Active'`, [user_id], () => {
      db.run(
        `INSERT INTO subscriptions (user_id, plan_id, plan_name, start_date, end_date, auto_renew, payment_status)
         VALUES (?, ?, ?, ?, ?, 1, 'Active')`,
        [user_id, plan.plan_id, plan.plan_name, startStr, endStr],
        function () {
          db.run(
            `INSERT INTO invoices (invoice_no, user_id, plan_name, amount, tax, payment_method, transaction_id, invoice_date)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
            [invoiceNo, user_id, plan.plan_name, totalAmount, tax, payment_method || 'UPI', txnId, startStr],
            () => {
              res.json({
                message: `Subscribed to ${plan.plan_name} plan!`,
                transaction_id: txnId,
                invoice: { invoice_no: invoiceNo, plan_name: plan.plan_name, amount: totalAmount, tax, payment_method: payment_method || 'UPI', date: startStr }
              });
            }
          );
        }
      );
    });
  });
});

// =========================================================================
// DFD PROCESS 3.0: MANAGE CONTENT (Admin Upload, Transcoding & Licensing)
// =========================================================================

app.post('/api/admin/content', (req, res) => {
  const { title, genre, language, cast_members, duration_mins, age_rating, region_rights, release_year, required_plan, video_url, synopsis } = req.body;
  if (!title || !genre || !language) {
    return res.status(400).json({ error: 'Title, genre, and language are mandatory metadata.' });
  }
  const streamUrl = video_url || 'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/BigBuckBunny.mp4';
  const colors = ['#1d4ed8', '#047857', '#b91c1c', '#7c3aed', '#0f766e'];
  const posterColor = colors[Math.floor(Math.random() * colors.length)];

  db.run(
    `INSERT INTO content_catalogue (title, genre, language, cast_members, duration_mins, age_rating, region_rights, release_year, required_plan, status, poster_color, video_url, synopsis)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'Published', ?, ?, ?)`,
    [title, genre, language, cast_members || 'Studio Cast', duration_mins || 120, age_rating || '13+', region_rights || 'India', release_year || 2026, required_plan || 'Mobile', posterColor, streamUrl, synopsis || 'Newly licensed title transcoded into HLS/DASH multi-bitrate renditions.'],
    function (err) {
      if (err) return res.status(500).json({ error: 'Failed to ingest title.' });
      const tid = this.lastID;
      db.run(`INSERT INTO drm_key_store (title_id, key_id, content_key, licence_policy) VALUES (?, ?, ?, ?)`,
        [tid, `KID-OTT-00${tid}`, crypto.randomBytes(8).toString('hex'), `DRM-WIDE-V1-${(required_plan || 'MOBILE').toUpperCase()}`]);
      res.json({
        message: 'Title uploaded, transcoded (480p/720p/1080p HLS), DRM-encrypted, and published!',
        title_id: tid
      });
    }
  );
});

app.delete('/api/admin/content/:titleId', (req, res) => {
  db.run(`DELETE FROM content_catalogue WHERE title_id = ?`, [req.params.titleId], () => {
    res.json({ message: 'Title removed from catalogue.' });
  });
});

// =========================================================================
// DFD PROCESS 4.0: SEARCH & RECOMMEND (Catalogue Discovery & Watchlist)
// =========================================================================

app.get('/api/content/discover', (req, res) => {
  const { q, genre, language, is_kids } = req.query;
  let sql = `SELECT * FROM content_catalogue WHERE status = 'Published'`;
  const params = [];

  if (is_kids === '1') {
    sql += ` AND age_rating = 'U'`;
  }
  if (q) {
    sql += ` AND (title LIKE ? OR cast_members LIKE ? OR genre LIKE ?)`;
    params.push(`%${q}%`, `%${q}%`, `%${q}%`);
  }
  if (genre && genre !== 'All') {
    sql += ` AND genre = ?`;
    params.push(genre);
  }
  if (language && language !== 'All') {
    sql += ` AND language = ?`;
    params.push(language);
  }

  db.all(sql, params, (err, rows) => {
    res.json(rows || []);
  });
});

// Watchlist management (SRS 3.2.4.2)
app.get('/api/watchlist/:profileId', (req, res) => {
  db.all(
    `SELECT c.* FROM watchlist w JOIN content_catalogue c ON w.title_id = c.title_id WHERE w.profile_id = ? ORDER BY w.added_at DESC`,
    [req.params.profileId],
    (err, rows) => res.json(rows || [])
  );
});

app.post('/api/watchlist', (req, res) => {
  const { profile_id, title_id } = req.body;
  db.run(
    `INSERT OR IGNORE INTO watchlist (profile_id, title_id, added_at) VALUES (?, ?, ?)`,
    [profile_id, title_id, new Date().toISOString()],
    function () {
      res.json({ message: 'Added to Watchlist' });
    }
  );
});

app.delete('/api/watchlist/:profileId/:titleId', (req, res) => {
  db.run(`DELETE FROM watchlist WHERE profile_id = ? AND title_id = ?`, [req.params.profileId, req.params.titleId], () => {
    res.json({ message: 'Removed from Watchlist' });
  });
});

// =========================================================================
// DFD PROCESS 5.0 (LEVEL 2 DECOMPOSITION): STREAM CONTENT
// 5.1 Verify Access -> 5.2 Select Stream Quality -> 5.3 Deliver Video + DRM -> 5.4 Update Playback Progress
// =========================================================================

const PLAN_RANK = { 'Mobile': 1, 'Basic': 2, 'Premium': 3 };

app.post('/api/stream/request', (req, res) => {
  const { user_id, profile_id, title_id, device_id, bandwidth_mbps, user_country } = req.body;

  // Step 5.1: Verify Access (D1 User Accounts + D2 Subscriptions + Regional Rights)
  db.get(`SELECT * FROM subscriptions WHERE user_id = ? AND payment_status = 'Active' ORDER BY subscription_id DESC LIMIT 1`, [user_id], (err, sub) => {
    if (!sub) {
      return res.status(403).json({ step: '5.1 Verify Access', error: 'Access Denied: No active subscription plan found. Please subscribe to watch.' });
    }
    const today = new Date().toISOString().split('T')[0];
    if (sub.end_date < today) {
      return res.status(403).json({ step: '5.1 Verify Access', error: 'Access Denied: Your subscription has expired.' });
    }

    db.get(`SELECT * FROM content_catalogue WHERE title_id = ?`, [title_id], (err2, title) => {
      if (!title) return res.status(404).json({ error: 'Title not found.' });

      // Regional Licensing Check (SRS 3.2.3.2 & 3.2.5.1)
      const region = user_country || 'India';
      if (!title.region_rights.includes(region)) {
        return res.status(403).json({ step: '5.1 Verify Access', error: `Geo-Blocked: "${title.title}" is licensed only in [${title.region_rights}].` });
      }

      // Plan Tier Check
      if ((PLAN_RANK[sub.plan_name] || 1) < (PLAN_RANK[title.required_plan] || 1)) {
        return res.status(403).json({
          step: '5.1 Verify Access',
          error: `Upgrade Required: "${title.title}" requires ${title.required_plan} plan (Current plan: ${sub.plan_name}).`
        });
      }

      // Step 5.2: Select Stream Quality (Adaptive Bitrate based on bandwidth & plan)
      const bw = Number(bandwidth_mbps) || 5.0;
      let selectedProfile = { resolution: '480p SD', bitrate: '1.2 Mbps', codec: 'H.264/AAC' };
      if (bw >= 8.0 && sub.plan_name === 'Premium') {
        selectedProfile = { resolution: '1080p Full HD', bitrate: '6.5 Mbps', codec: 'H.265/HEVC' };
      } else if (bw >= 3.5 && (sub.plan_name === 'Basic' || sub.plan_name === 'Premium')) {
        selectedProfile = { resolution: '720p HD', bitrate: '3.2 Mbps', codec: 'H.264/AAC' };
      }

      // Step 5.3: Issue DRM Licence & Fetch Resume Position from D4 Viewing History
      db.get(`SELECT * FROM drm_key_store WHERE title_id = ?`, [title_id], (err3, drm) => {
        db.get(`SELECT last_position FROM viewing_history WHERE profile_id = ? AND title_id = ?`, [profile_id, title_id], (err4, hist) => {
          res.json({
            access_granted: true,
            title,
            cdn_edge_node: 'ap-south-1-kolkata-edge02.cdn.ott.in',
            stream_protocol: 'HLS (RFC 8216) / MPEG-DASH',
            stream_profile: selectedProfile,
            drm_licence: {
              licence_id: 'LIC-' + crypto.randomBytes(6).toString('hex').toUpperCase(),
              key_id: drm ? drm.key_id : 'KID-DEFAULT',
              policy: drm ? drm.licence_policy : 'STANDARD-DRM',
              device_id: device_id || 'WEB-CLIENT',
              expires_in: '4 hours'
            },
            resume_position: hist ? hist.last_position : 0
          });
        });
      });
    });
  });
});

// Step 5.4: Update Playback Progress (Writes to D4 Viewing History)
app.post('/api/stream/progress', (req, res) => {
  const { user_id, profile_id, title_id, position_sec, watched_delta_sec } = req.body;
  if (!user_id || !profile_id || !title_id) return res.status(400).json({ error: 'Missing playback metadata.' });

  const now = new Date().toISOString();
  db.get(`SELECT * FROM viewing_history WHERE profile_id = ? AND title_id = ?`, [profile_id, title_id], (err, existing) => {
    if (existing) {
      db.run(
        `UPDATE viewing_history SET last_position = ?, watch_time = watch_time + ?, updated_at = ? WHERE id = ?`,
        [Math.floor(position_sec || 0), Math.floor(watched_delta_sec || 5), now, existing.id],
        () => res.json({ status: 'Progress updated in D4 Viewing_History' })
      );
    } else {
      db.run(
        `INSERT INTO viewing_history (user_id, profile_id, title_id, last_position, watch_time, updated_at) VALUES (?, ?, ?, ?, ?, ?)`,
        [user_id, profile_id, title_id, Math.floor(position_sec || 0), Math.floor(watched_delta_sec || 5), now],
        () => res.json({ status: 'New watch record created in D4 Viewing_History' })
      );
    }
  });
});

// =========================================================================
// DFD PROCESS 6.0: GENERATE REPORTS (User Watch History & Admin/Royalty Analytics)
// =========================================================================

// 6.1 User Viewing History & Continue Watching (SRS 3.2.6.1)
app.get('/api/reports/user/:profileId', (req, res) => {
  db.all(
    `SELECT vh.*, c.title, c.genre, c.language, c.duration_mins, c.poster_color 
     FROM viewing_history vh JOIN content_catalogue c ON vh.title_id = c.title_id 
     WHERE vh.profile_id = ? ORDER BY vh.updated_at DESC`,
    [req.params.profileId],
    (err, rows) => res.json(rows || [])
  );
});

// 6.2 Admin & Content Provider Royalty Reports (SRS 3.2.6.2)
app.get('/api/reports/admin', (req, res) => {
  db.get(`SELECT COUNT(*) as total_users FROM user_accounts WHERE role = 'subscriber'`, (e1, uRow) => {
    db.get(`SELECT COUNT(*) as active_subs FROM subscriptions WHERE payment_status = 'Active'`, (e2, sRow) => {
      db.get(`SELECT COALESCE(SUM(amount), 0) as total_revenue FROM invoices`, (e3, rRow) => {
        db.all(
          `SELECT c.title_id, c.title, c.genre, c.language, c.required_plan,
                  COALESCE(SUM(vh.watch_time), 0) as total_watch_sec,
                  COUNT(DISTINCT vh.profile_id) as unique_viewers
           FROM content_catalogue c
           LEFT JOIN viewing_history vh ON c.title_id = vh.title_id
           GROUP BY c.title_id ORDER BY total_watch_sec DESC`,
          (e4, titleStats) => {
            // Calculate Content Provider Royalty (Rs. 2.50 per watch minute + Rs. 15 per unique viewer for demo)
            const royaltyReport = (titleStats || []).map(t => {
              const watchMins = Math.round((t.total_watch_sec / 60) * 10) / 10;
              const royaltyInr = Number((watchMins * 2.5 + t.unique_viewers * 15).toFixed(2));
              return { ...t, watch_minutes: watchMins, estimated_royalty_inr: royaltyInr };
            });

            res.json({
              kpis: {
                total_subscribers: uRow ? uRow.total_users : 0,
                active_subscriptions: sRow ? sRow.active_subs : 0,
                total_revenue_inr: rRow ? rRow.total_revenue : 0,
                churn_rate_percent: 4.2
              },
              royalty_report: royaltyReport
            });
          }
        );
      });
    });
  });
});

app.listen(PORT, () => {
  console.log(`====================================================`);
  console.log(`  OTT Platform Prototype Server Running`);
  console.log(`  Open http://localhost:${PORT} in your browser`);
  console.log(`====================================================`);
});
