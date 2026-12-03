let currentUser = null;
let currentProfile = null;
let currentDeviceId = null;
let activeSub = null;
let playerModalInstance = null;
let progressInterval = null;
let activeTitleId = null;

function showAlert(msg, type = 'info') {
  const box = document.getElementById('alertBox');
  box.className = `alert alert-${type}`;
  box.textContent = msg;
  box.classList.remove('d-none');
  setTimeout(() => box.classList.add('d-none'), 5000);
}

function switchAuthTab(tab) {
  if (tab === 'login') {
    document.getElementById('loginForm').classList.remove('d-none');
    document.getElementById('signupForm').classList.add('d-none');
    document.getElementById('loginTabBtn').className = 'nav-link active text-dark fw-bold';
    document.getElementById('signupTabBtn').className = 'nav-link text-light';
  } else {
    document.getElementById('loginForm').classList.add('d-none');
    document.getElementById('signupForm').classList.remove('d-none');
    document.getElementById('signupTabBtn').className = 'nav-link active text-dark fw-bold';
    document.getElementById('loginTabBtn').className = 'nav-link text-light';
  }
}

async function requestOtp() {
  const email = document.getElementById('regEmail').value;
  if (!email) return showAlert('Enter email first to receive OTP.', 'warning');
  const res = await fetch('/api/users/send-otp', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ contact: email })
  });
  const data = await res.json();
  if (res.ok) {
    document.getElementById('regOtp').value = data.demo_otp;
    showAlert(`OTP sent to ${email}! (Auto-filled demo OTP: ${data.demo_otp})`, 'success');
  } else {
    showAlert(data.error, 'danger');
  }
}

async function handleSignup(e) {
  e.preventDefault();
  const payload = {
    name: document.getElementById('regName').value,
    email: document.getElementById('regEmail').value,
    mobile_no: document.getElementById('regMobile').value,
    otp: document.getElementById('regOtp').value,
    country: document.getElementById('regCountry').value,
    password: document.getElementById('regPassword').value
  };
  const res = await fetch('/api/users/signup', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload)
  });
  const data = await res.json();
  if (res.ok) {
    showAlert(data.message + ' Please login now.', 'success');
    switchAuthTab('login');
    document.getElementById('loginEmail').value = payload.email;
  } else {
    showAlert(data.error, 'danger');
  }
}

async function handleLogin(e) {
  e.preventDefault();
  const payload = {
    email: document.getElementById('loginEmail').value,
    password: document.getElementById('loginPassword').value,
    device_name: document.getElementById('loginDevice').value
  };
  const res = await fetch('/api/users/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload)
  });
  const data = await res.json();
  if (!res.ok) return showAlert(data.error, 'danger');

  currentUser = data.user;
  currentDeviceId = data.device_id;
  currentProfile = data.profiles && data.profiles.length > 0
    ? data.profiles[0]
    : { profile_id: 1, profile_name: currentUser.name, is_kids: 0 };

  document.getElementById('authSection').classList.add('d-none');
  document.getElementById('mainNavLinks').style.display = 'flex';
  document.getElementById('navUserControls').style.display = 'flex';
  document.getElementById('navProfileBadge').textContent = `Profile: ${currentProfile.profile_name}`;

  if (currentUser.role === 'admin') {
    document.getElementById('adminNavItem').style.display = 'block';
    showSection('admin');
  } else {
    document.getElementById('adminNavItem').style.display = 'none';
    await refreshSubscriptionStatus();
    showSection('home');
  }
}

function logoutUser() {
  currentUser = null;
  currentProfile = null;
  activeSub = null;
  document.getElementById('mainNavLinks').style.display = 'none';
  document.getElementById('navUserControls').style.display = 'none';
  ['homeSection', 'watchlistSection', 'plansSection', 'profilesSection', 'adminSection'].forEach(id => {
    document.getElementById(id).classList.add('d-none');
  });
  document.getElementById('authSection').classList.remove('d-none');
}

function showSection(sec) {
  ['homeSection', 'watchlistSection', 'plansSection', 'profilesSection', 'adminSection'].forEach(id => {
    document.getElementById(id).classList.add('d-none');
  });
  document.getElementById(`${sec}Section`).classList.remove('d-none');

  if (sec === 'home') {
    loadCatalogue();
    loadContinueWatching();
  } else if (sec === 'watchlist') {
    loadWatchlistAndHistory();
  } else if (sec === 'plans') {
    loadPlansAndInvoices();
  } else if (sec === 'profiles') {
    loadProfilesAndDevices();
  } else if (sec === 'admin') {
    loadAdminConsole();
  }
}

async function refreshSubscriptionStatus() {
  if (!currentUser) return;
  const res = await fetch(`/api/subscriptions/user/${currentUser.user_id}`);
  const data = await res.json();
  activeSub = data.active_subscription;
  document.getElementById('navPlanBadge').textContent = activeSub
    ? `Plan: ${activeSub.plan_name} (${activeSub.max_quality})`
    : 'Plan: None (Free)';
}

// DFD 4.1: Search & Browse Catalogue
async function loadCatalogue() {
  const q = document.getElementById('searchQuery').value;
  const genre = document.getElementById('filterGenre').value;
  const language = document.getElementById('filterLang').value;
  const isKids = currentProfile && currentProfile.is_kids ? '1' : '0';

  const params = new URLSearchParams({ q, genre, language, is_kids: isKids });
  const res = await fetch(`/api/content/discover?${params.toString()}`);
  const titles = await res.json();

  const grid = document.getElementById('catalogueGrid');
  if (titles.length === 0) {
    grid.innerHTML = `<div class="col-12"><div class="alert alert-secondary">No titles matched your filters.</div></div>`;
    return;
  }

  grid.innerHTML = titles.map(t => `
    <div class="col-md-4">
      <div class="card bg-black border-secondary text-light h-100 movie-card">
        <div class="poster-banner" style="background-color: ${t.poster_color};">
          <div class="d-flex justify-content-between">
            <span class="badge bg-dark">${t.age_rating}</span>
            <span class="badge bg-warning text-dark">${t.required_plan} Plan</span>
          </div>
          <h5 class="fw-bold mb-0">${t.title}</h5>
        </div>
        <div class="card-body d-flex flex-column justify-content-between">
          <div>
            <div class="small text-info mb-1">${t.genre} • ${t.language} • ${t.duration_mins} mins (${t.release_year})</div>
            <p class="small text-secondary mb-2">${t.synopsis}</p>
            <div class="small text-muted mb-3">Cast: ${t.cast_members} | Region: ${t.region_rights}</div>
          </div>
          <div class="d-flex gap-2">
            <button class="btn btn-danger btn-sm flex-grow-1 fw-bold" onclick="playTitle(${t.title_id})">▶ Watch Now</button>
            <button class="btn btn-outline-light btn-sm" onclick="addToWatchlist(${t.title_id})">+ Watchlist</button>
          </div>
        </div>
      </div>
    </div>
  `).join('');
}

async function loadContinueWatching() {
  if (!currentProfile) return;
  const res = await fetch(`/api/reports/user/${currentProfile.profile_id}`);
  const rows = await res.json();
  const block = document.getElementById('continueWatchingBlock');
  const grid = document.getElementById('continueWatchingGrid');

  if (!rows || rows.length === 0) {
    block.classList.add('d-none');
    return;
  }
  block.classList.remove('d-none');
  grid.innerHTML = rows.slice(0, 3).map(r => `
    <div class="col-md-4">
      <div class="card bg-black border-danger text-light p-3">
        <div class="d-flex justify-content-between align-items-center">
          <div>
            <h6 class="mb-1">${r.title}</h6>
            <small class="text-warning">Resume from ${r.last_position}s • Watched ${r.watch_time}s</small>
          </div>
          <button class="btn btn-danger btn-sm" onclick="playTitle(${r.title_id})">Resume</button>
        </div>
      </div>
    </div>
  `).join('');
}

// LEVEL 2 DFD PROCESS 5.0: Verify Access -> Select Quality -> Stream + DRM -> Update Progress
async function playTitle(titleId) {
  const bw = document.getElementById('simBandwidth').value;
  const country = document.getElementById('simCountry').value;

  const res = await fetch('/api/stream/request', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      user_id: currentUser.user_id,
      profile_id: currentProfile.profile_id,
      title_id: titleId,
      device_id: currentDeviceId,
      bandwidth_mbps: bw,
      user_country: country
    })
  });

  const data = await res.json();
  if (!res.ok) {
    showAlert(data.error, 'danger');
    return;
  }

  activeTitleId = titleId;
  document.getElementById('playerTitle').textContent = `${data.title.title} (${data.stream_profile.resolution})`;
  document.getElementById('streamTelemetry').innerHTML = `
    <div><strong>Subscription &amp; Region:</strong> ${activeSub ? activeSub.plan_name : 'Admin'} Plan (${country})</div>
    <div><strong>Adaptive Quality:</strong> ${bw} Mbps → <code>${data.stream_profile.resolution}</code> (${data.stream_profile.bitrate}, ${data.stream_profile.codec})</div>
    <div><strong>CDN &amp; DRM:</strong> Server <code>${data.cdn_edge_node}</code> | Licence <code>${data.drm_licence.licence_id}</code></div>
    <div><strong>Playback Resume:</strong> Starting from <code>${data.resume_position}s</code></div>
  `;

  const videoEl = document.getElementById('html5Video');
  videoEl.src = data.title.video_url;
  videoEl.currentTime = data.resume_position || 0;

  playerModalInstance = new bootstrap.Modal(document.getElementById('playerModal'));
  playerModalInstance.show();
  videoEl.play().catch(() => {});

  // Periodically send playback events (DFD 5.4 Update Playback Progress)
  clearInterval(progressInterval);
  progressInterval = setInterval(() => {
    if (!videoEl.paused && activeTitleId) {
      fetch('/api/stream/progress', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          user_id: currentUser.user_id,
          profile_id: currentProfile.profile_id,
          title_id: activeTitleId,
          position_sec: videoEl.currentTime,
          watched_delta_sec: 5
        })
      });
    }
  }, 5000);
}

function stopPlayer() {
  const videoEl = document.getElementById('html5Video');
  if (activeTitleId && videoEl.currentTime > 0) {
    fetch('/api/stream/progress', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        user_id: currentUser.user_id,
        profile_id: currentProfile.profile_id,
        title_id: activeTitleId,
        position_sec: videoEl.currentTime,
        watched_delta_sec: 3
      })
    }).then(() => loadContinueWatching());
  }
  videoEl.pause();
  videoEl.src = '';
  clearInterval(progressInterval);
  activeTitleId = null;
}

// DFD 4.2: Watchlist & Viewing History
async function addToWatchlist(titleId) {
  await fetch('/api/watchlist', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ profile_id: currentProfile.profile_id, title_id: titleId })
  });
  showAlert('Added title to your profile Watchlist!', 'success');
}

async function removeFromWatchlist(titleId) {
  await fetch(`/api/watchlist/${currentProfile.profile_id}/${titleId}`, { method: 'DELETE' });
  loadWatchlistAndHistory();
}

async function loadWatchlistAndHistory() {
  const wRes = await fetch(`/api/watchlist/${currentProfile.profile_id}`);
  const wList = await wRes.json();
  document.getElementById('watchlistGrid').innerHTML = wList.length === 0
    ? '<div class="col-12 text-secondary">Your watchlist is empty.</div>'
    : wList.map(t => `
      <div class="col-md-4">
        <div class="card bg-black border-secondary p-3">
          <h6>${t.title}</h6>
          <small class="text-info mb-2">${t.genre} • ${t.language}</small>
          <div class="d-flex gap-2">
            <button class="btn btn-danger btn-sm" onclick="playTitle(${t.title_id})">▶ Watch</button>
            <button class="btn btn-outline-secondary btn-sm" onclick="removeFromWatchlist(${t.title_id})">Remove</button>
          </div>
        </div>
      </div>
    `).join('');

  const hRes = await fetch(`/api/reports/user/${currentProfile.profile_id}`);
  const hRows = await hRes.json();
  document.getElementById('historyTableBody').innerHTML = hRows.length === 0
    ? '<tr><td colspan="6" class="text-center text-secondary">No viewing history recorded yet.</td></tr>'
    : hRows.map(r => `
      <tr>
        <td>${r.title}</td>
        <td>${r.genre}</td>
        <td>${r.language}</td>
        <td>${r.last_position} sec</td>
        <td>${r.watch_time} sec</td>
        <td>${new Date(r.updated_at).toLocaleString()}</td>
      </tr>
    `).join('');
}

// DFD 2.0: Subscriptions & Payment Gateway
async function loadPlansAndInvoices() {
  const pRes = await fetch('/api/subscriptions/plans');
  const plans = await pRes.json();

  document.getElementById('plansGrid').innerHTML = plans.map(p => `
    <div class="col-md-4">
      <div class="card bg-black ${activeSub && activeSub.plan_id === p.plan_id ? 'border-success' : 'border-secondary'} p-3 h-100">
        <div class="d-flex justify-content-between">
          <h5 class="text-warning">${p.plan_name}</h5>
          ${activeSub && activeSub.plan_id === p.plan_id ? '<span class="badge bg-success">Active Plan</span>' : ''}
        </div>
        <h3>Rs. ${p.price} <small class="fs-6 text-secondary">/ ${p.validity_days} days</small></h3>
        <ul class="small text-light mt-2">
          <li>Max Video Quality: <strong>${p.max_quality}</strong></li>
          <li>Concurrent Screens: <strong>${p.max_screens}</strong></li>
          <li>Offline Downloads: <strong>Included</strong></li>
        </ul>
      </div>
    </div>
  `).join('');

  document.getElementById('checkoutPlanId').innerHTML = plans.map(p =>
    `<option value="${p.plan_id}">${p.plan_name} — Rs. ${p.price}/mo</option>`
  ).join('');

  const uRes = await fetch(`/api/subscriptions/user/${currentUser.user_id}`);
  const uData = await uRes.json();
  document.getElementById('invoicesTableBody').innerHTML = uData.invoices.length === 0
    ? '<tr><td colspan="6" class="text-center text-secondary">No invoices yet.</td></tr>'
    : uData.invoices.map(inv => `
      <tr>
        <td><code>${inv.invoice_no}</code></td>
        <td>${inv.plan_name}</td>
        <td>Rs. ${inv.amount} (Tax: Rs. ${inv.tax})</td>
        <td>${inv.payment_method}</td>
        <td><code>${inv.transaction_id}</code></td>
        <td>${inv.invoice_date}</td>
      </tr>
    `).join('');
}

async function processPayment() {
  const payload = {
    user_id: currentUser.user_id,
    plan_id: document.getElementById('checkoutPlanId').value,
    payment_method: document.getElementById('checkoutMethod').value,
    simulate_failure: document.getElementById('simPayFail').checked
  };
  const res = await fetch('/api/subscriptions/checkout', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload)
  });
  const data = await res.json();
  if (!res.ok) return showAlert(data.error, 'danger');

  showAlert(`${data.message} Invoice ${data.invoice.invoice_no} generated!`, 'success');
  await refreshSubscriptionStatus();
  loadPlansAndInvoices();
}

// DFD 1.3: Profiles & Devices
async function loadProfilesAndDevices() {
  const pRes = await fetch(`/api/users/${currentUser.user_id}/profiles`);
  const profiles = await pRes.json();
  document.getElementById('profilesList').innerHTML = profiles.map(p => `
    <button class="btn ${currentProfile && currentProfile.profile_id === p.profile_id ? 'btn-danger' : 'btn-outline-light'}"
            onclick='switchProfile(${JSON.stringify(p)})'>
      ${p.profile_name} ${p.is_kids ? '(Kids U)' : ''}
    </button>
  `).join('');

  const dRes = await fetch(`/api/users/${currentUser.user_id}/devices`);
  const devices = await dRes.json();
  document.getElementById('devicesTableBody').innerHTML = devices.map(d => `
    <tr>
      <td><code>${d.device_id}</code></td>
      <td>${d.device_name}</td>
      <td><button class="btn btn-outline-danger btn-sm" onclick="removeDevice('${d.device_id}')">Sign Out</button></td>
    </tr>
  `).join('');
}

function switchProfile(profile) {
  if (profile.is_kids === 0 && currentProfile && currentProfile.is_kids === 1) {
    const pin = prompt('Enter Parental PIN to exit Kids Profile (Default: 1234):');
    if (pin !== '1234') return showAlert('Incorrect Parental PIN!', 'danger');
  }
  currentProfile = profile;
  document.getElementById('navProfileBadge').textContent = `Profile: ${profile.profile_name}`;
  showAlert(`Switched active profile to ${profile.profile_name}`, 'info');
  loadProfilesAndDevices();
}

async function createProfile() {
  const name = document.getElementById('newProfileName').value;
  const isKids = document.getElementById('newProfileKids').checked;
  const res = await fetch(`/api/users/${currentUser.user_id}/profiles`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ profile_name: name, is_kids: isKids })
  });
  const data = await res.json();
  if (!res.ok) return showAlert(data.error, 'danger');
  document.getElementById('newProfileName').value = '';
  showAlert('Profile created!', 'success');
  loadProfilesAndDevices();
}

async function removeDevice(deviceId) {
  await fetch(`/api/users/${currentUser.user_id}/devices/${deviceId}`, { method: 'DELETE' });
  showAlert('Device removed from account.', 'warning');
  loadProfilesAndDevices();
}

// DFD 3.0 & 6.2: Admin Content Ingestion & Royalty Analytics
async function loadAdminConsole() {
  const res = await fetch('/api/reports/admin');
  const data = await res.json();
  document.getElementById('kpiUsers').textContent = data.kpis.total_subscribers;
  document.getElementById('kpiSubs').textContent = data.kpis.active_subscriptions;
  document.getElementById('kpiRev').textContent = `Rs. ${data.kpis.total_revenue_inr}`;
  document.getElementById('kpiChurn').textContent = `${data.kpis.churn_rate_percent}%`;

  document.getElementById('royaltyTableBody').innerHTML = data.royalty_report.map(r => `
    <tr>
      <td>${r.title_id}</td>
      <td>${r.title}</td>
      <td>${r.language} / ${r.genre}</td>
      <td>${r.required_plan}</td>
      <td>${r.unique_viewers}</td>
      <td>${r.watch_minutes} mins</td>
      <td class="text-warning fw-bold">Rs. ${r.estimated_royalty_inr}</td>
      <td><button class="btn btn-outline-danger btn-sm" onclick="deleteTitle(${r.title_id})">Remove</button></td>
    </tr>
  `).join('');
}

async function uploadContent(e) {
  e.preventDefault();
  const payload = {
    title: document.getElementById('admTitle').value,
    genre: document.getElementById('admGenre').value,
    language: document.getElementById('admLang').value,
    age_rating: document.getElementById('admRating').value,
    required_plan: document.getElementById('admPlan').value,
    region_rights: document.getElementById('admRegion').value,
    cast_members: document.getElementById('admCast').value,
    synopsis: document.getElementById('admSynopsis').value
  };
  const res = await fetch('/api/admin/content', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload)
  });
  const data = await res.json();
  if (res.ok) {
    showAlert(data.message, 'success');
    e.target.reset();
    loadAdminConsole();
  } else {
    showAlert(data.error, 'danger');
  }
}

async function deleteTitle(titleId) {
  await fetch(`/api/admin/content/${titleId}`, { method: 'DELETE' });
  showAlert('Title removed from catalogue.', 'warning');
  loadAdminConsole();
}
