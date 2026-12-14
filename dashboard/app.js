import { watchUser, signIn, signUp, resetPassword, logOut, authMessage } from './firebase.js';
import { STATUS, listDevices, getDevice, addDevice, removeDevice } from './data.js';
import { pairedColumns, hBars, sparkline } from './charts.js';
import { findPlace, SOURCE } from './weather.js';

const app = document.getElementById('app');
let user = null;
let ro; // ResizeObserver for the charts on the current page

// ---------- helpers ----------
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const ago = (iso) => {
  if (!iso) return 'never connected';
  const m = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (m < 1) return 'just now';
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  return h < 24 ? `${h} h ago` : `${Math.round(h / 24)} d ago`;
};
const md = (date) => { const [, m, d] = date.split('-'); return `${+m}/${+d}`; };
const dayLabel = (date, i) => i === 0 ? 'Today' : new Date(date + 'T00:00').toLocaleDateString('en-US', { weekday: 'short' });
const cm = (v) => v == null ? '—' : v.toFixed(1);
const statusChip = (s) => { const st = STATUS[s] || STATUS.offline; return `<span class="status ${st.tone}"><i></i>${st.label}</span>`; };
const firstName = (u) => (u.displayName || u.email.split('@')[0]).split(' ')[0];
const greeting = () => { const h = new Date().getHours(); return h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening'; };
const todaySnow = (d) => d.snowTodayCm ?? null;
const runsToday = (d) => d.history?.at(-1)?.runs ?? null;
const srcName = (wx) => wx?.source === 'nws' ? 'NWS' : 'Open-Meteo';
const srcOf = (devices) => [...new Set(devices.filter(d => d.forecast).map(d => srcName(d.forecast)))].join(' / ');
const deg = (v) => v == null ? '—' : `${v}°`;

function toast(msg) {
  const t = document.getElementById('toast');
  t.textContent = msg; t.classList.add('on');
  clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove('on'), 2600);
}
const busy = (btn, on, label) => { btn.disabled = on; if (on) { btn.dataset.l = btn.innerHTML; btn.innerHTML = `<span class="spin"></span>${label || ''}`; } else if (btn.dataset.l) btn.innerHTML = btn.dataset.l; };
const failed = (e) => `<div class="card empty"><h2>Couldn’t load data</h2><p>${esc(e.message || e)}</p><div class="actions"><button class="btn" onclick="location.reload()">Try again</button></div></div>`;

const I = {
  snow: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><path d="M10 2v16M3 6l14 8M17 6 3 14"/></svg>',
  runs: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><path d="M3 6h14M3 10h14M3 14h14"/><rect x="7" y="3.5" width="3" height="13" rx="1" fill="currentColor" stroke="none" opacity=".35"/></svg>',
  fault: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><path d="M10 2.5 1.8 17h16.4z"/><path d="M10 8v4M10 14.5v.1"/></svg>',
  status: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><path d="M4.5 11a8 8 0 0 1 11 0M7 13.5a4.5 4.5 0 0 1 6 0"/><circle cx="10" cy="16" r="1" fill="currentColor"/></svg>',
  flake: '<svg viewBox="0 0 40 40" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M20 4v32M6.1 12l27.8 16M33.9 12 6.1 28"/><path d="m15 7 5 4 5-4M15 33l5-4 5 4M5.5 18l6-1-1.8-5.8M34.5 22l-6 1 1.8 5.8M5.5 22l6 1-1.8 5.8M34.5 18l-6-1 1.8-5.8"/></svg>',
  plus: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M10 4v12M4 10h12"/></svg>',
};
const WX = {
  rain: '<svg viewBox="0 0 28 28" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><path d="M8 15a5 5 0 1 1 1.6-9.7A6 6 0 0 1 21 8a4 4 0 0 1-.5 7.9"/><path d="m10 19-1.5 4M15 19l-1.5 4M20 19l-1.5 4"/></svg>',
  snow: '<svg viewBox="0 0 28 28" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><path d="M8 15a5 5 0 1 1 1.6-9.7A6 6 0 0 1 21 8a4 4 0 0 1-.5 7.9"/><path d="M10 19v4M8 21h4M17 19v4M15 21h4"/></svg>',
  'heavy-snow': '<svg viewBox="0 0 28 28" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><path d="M8 13a5 5 0 1 1 1.6-9.7A6 6 0 0 1 21 6a4 4 0 0 1-.5 7.9"/><path d="M8 17v3M6.5 18.5h3M14 18v3M12.5 19.5h3M20 17v3M18.5 18.5h3M11 23v3M9.5 24.5h3M17 23v3M15.5 24.5h3"/></svg>',
  cloudy: '<svg viewBox="0 0 28 28" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><path d="M8 20a5 5 0 1 1 1.6-9.7A6 6 0 0 1 21 13a4 4 0 0 1-.5 7.9z"/></svg>',
  sunny: '<svg viewBox="0 0 28 28" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><circle cx="14" cy="14" r="5"/><path d="M14 3v3M14 22v3M3 14h3M22 14h3M6.2 6.2l2.1 2.1M19.7 19.7l2.1 2.1M6.2 21.8l2.1-2.1M19.7 8.3l2.1-2.1"/></svg>',
};

// ---------- auth popup ----------
const dlg = document.getElementById('auth'), form = document.getElementById('auth-form');
const errEl = document.getElementById('auth-err'), noteEl = document.getElementById('auth-note'), goBtn = document.getElementById('auth-go');
let mode = 'in';

function setMode(m) {
  mode = m;
  document.querySelectorAll('.auth-tabs button').forEach(b => b.classList.toggle('on', b.dataset.mode === m));
  document.getElementById('f-name-wrap').hidden = m !== 'up';
  document.getElementById('forgot').hidden = m !== 'in';
  document.getElementById('auth-title').textContent = m === 'in' ? 'Welcome back' : 'Create your account';
  document.getElementById('auth-sub').textContent = m === 'in' ? 'Sign in to see your greenhouses.' : 'Each account sees only its own greenhouses.';
  goBtn.textContent = m === 'in' ? 'Sign in' : 'Create account';
  form.elements.password.autocomplete = m === 'in' ? 'current-password' : 'new-password';
  document.getElementById('auth-foot').innerHTML = m === 'in' ? 'New here? <a data-switch="up">Create an account</a>' : 'Already have an account? <a data-switch="in">Sign in</a>';
  errEl.textContent = ''; noteEl.textContent = '';
}
export function openAuth(m = 'in') { setMode(m); if (!dlg.open) dlg.showModal(); form.elements[m === 'up' ? 'name' : 'email'].focus(); }

document.querySelectorAll('.auth-tabs button').forEach(b => b.onclick = () => setMode(b.dataset.mode));
document.getElementById('auth-foot').onclick = (e) => { const s = e.target.closest('[data-switch]'); if (s) setMode(s.dataset.switch); };
document.getElementById('auth-close').onclick = () => dlg.close();
document.getElementById('pw-toggle').onclick = (e) => { const p = form.elements.password; p.type = p.type === 'password' ? 'text' : 'password'; e.target.textContent = p.type === 'password' ? 'Show' : 'Hide'; };
document.getElementById('forgot').onclick = async () => {
  errEl.textContent = ''; noteEl.textContent = '';
  const email = form.elements.email.value.trim();
  if (!email) { errEl.textContent = 'Enter your email first, then tap “Forgot password?”.'; form.elements.email.focus(); return; }
  try { await resetPassword(email); noteEl.textContent = `If an account exists for ${email}, a reset link is on its way.`; }
  catch (e) { errEl.textContent = authMessage(e); }
};
form.onsubmit = async (e) => {
  e.preventDefault();
  errEl.textContent = ''; noteEl.textContent = '';
  const { name: nEl, email: eEl, password: pEl } = form.elements;
  const name = nEl.value.trim(), email = eEl.value.trim(), pass = pEl.value;
  if (mode === 'up' && !name) return errEl.textContent = 'Enter your name.';
  if (!email) return errEl.textContent = 'Enter your email.';
  if (pass.length < 6) return errEl.textContent = 'Use at least 6 characters for the password.';
  busy(goBtn, true, mode === 'in' ? 'Signing in…' : 'Creating account…');
  try {
    if (mode === 'in') await signIn(email, pass);
    else { const u = await signUp(name, email, pass); user = u; showMe(u); route(); }
    dlg.close(); form.reset();
    toast(mode === 'in' ? 'Signed in' : 'Account created — welcome!');
  } catch (ex) { errEl.textContent = authMessage(ex); }
  finally { busy(goBtn, false); }
};
document.getElementById('logout').onclick = async () => { setMenu(false); await logOut(); location.hash = '#/'; toast('Signed out'); };

// ---------- mobile menu ----------
const menuBtn = document.getElementById('menu-btn');
const setMenu = (open) => { document.body.classList.toggle('menu-open', open); menuBtn.setAttribute('aria-expanded', open); menuBtn.setAttribute('aria-label', open ? 'Close menu' : 'Open menu'); };
menuBtn.onclick = (e) => { e.stopPropagation(); setMenu(!document.body.classList.contains('menu-open')); };
document.addEventListener('click', (e) => { if (document.body.classList.contains('menu-open') && !e.target.closest('.side')) setMenu(false); });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') setMenu(false); });
document.getElementById('side-body').addEventListener('click', (e) => { if (e.target.closest('a')) setMenu(false); });

// ---------- router ----------
function setTab(name) { document.querySelectorAll('.nav-item').forEach(a => a.classList.toggle('on', a.dataset.tab === name)); }

async function route() {
  ro?.disconnect();
  if (!user) return renderGate();
  const [, rawPage, id] = (location.hash.replace(/^#/, '') || '/').split('/');
  const page = (rawPage || '').split('?')[0];
  scrollTo(0, 0);
  if (page === 'device' && id) return renderDevice(decodeURIComponent(id));
  if (page === 'devices') return renderManage();
  return renderOverview();
}
addEventListener('hashchange', route);

function showMe(u) {
  const name = u.displayName || u.email.split('@')[0];
  document.getElementById('me-name').textContent = name;
  document.getElementById('me-email').textContent = u.email;
  document.getElementById('avatar').textContent = name.trim().slice(0, 1).toUpperCase();
}

watchUser((u) => {
  user = u;
  document.body.classList.toggle('out', !u);
  if (u) showMe(u);
  route();
  if (!u && !dlg.open) openAuth('in');
});

// ---------- signed-out gate ----------
function renderGate() {
  document.title = 'Sign in — SnowFarm IQ';
  app.innerHTML = `<div class="gate"><div class="card empty" style="max-width:520px">
    <div class="ill">${I.flake}</div>
    <h2>Your greenhouses, at a glance</h2>
    <p>Sign in to see snowfall, clearing runs, faults and the forecast for every SnowFarm IQ device on your account.</p>
    <div class="actions"><button class="btn dark" data-auth="in">Sign in</button><button class="btn" data-auth="up">Create account</button></div>
  </div></div>`;
  app.querySelectorAll('[data-auth]').forEach(b => b.onclick = () => openAuth(b.dataset.auth));
}

// ---------- overview ----------
function aggregate(devices) {
  const n = devices[0]?.history?.length || 14;
  return Array.from({ length: n }, (_, i) => {
    const snows = devices.map(d => d.history?.[i]?.snowCm).filter(v => v != null);
    const runs = devices.map(d => d.history?.[i]?.runs).filter(v => v != null);
    return { date: devices[0].history[i].date, snowCm: snows.length ? snows.reduce((a, b) => a + b, 0) / snows.length : null, runs: runs.length ? runs.reduce((a, b) => a + b, 0) : null };
  });
}

async function renderOverview() {
  setTab('overview');
  document.title = 'Overview — SnowFarm IQ';
  app.innerHTML = `<div class="skeleton" style="height:84px;margin-bottom:16px"></div><div class="skeleton" style="height:180px;margin-bottom:16px"></div><div class="skeleton" style="height:320px"></div>`;
  let devices;
  try { devices = await listDevices(user.uid); } catch (e) { app.innerHTML = failed(e); return; }

  const head = `<div class="head"><div><h1>${greeting()}, ${esc(firstName(user))}</h1><p>${new Date().toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' })}</p></div>
    <div class="actions"><a class="btn dark" href="#/devices?register">${I.plus}Register device</a></div></div>`;

  if (!devices.length) {
    app.innerHTML = head + `<div class="card empty">
      <div class="ill">${I.flake}</div><h2>No greenhouses yet</h2>
      <p>Register the SnowFarm IQ device on your greenhouse to start seeing snowfall, clearing runs and faults here.</p>
      <div class="actions"><a class="btn dark" href="#/devices?register">${I.plus}Register device</a></div></div>`;
    return;
  }

  const top = devices.filter(d => todaySnow(d) > 0).sort((a, b) => todaySnow(b) - todaySnow(a))[0];
  // when nothing falls today, point at the next snowy day in the forecast instead
  const next = devices.flatMap(d => (d.forecast?.days || []).slice(1).filter(f => f.snowCm > 0).map(f => ({ ...f, name: d.name })))
    .sort((a, b) => a.date.localeCompare(b.date) || b.snowCm - a.snowCm)[0];
  const headline = top ? `Up to <span class="big">${cm(todaySnow(top))} cm</span> of snow forecast today — most at ${esc(top.name)}.`
    : next ? `No snow today. Next up: <span class="big">${cm(next.snowCm)} cm</span> on ${new Date(next.date + 'T00:00').toLocaleDateString('en-US', { weekday: 'long' })} at ${esc(next.name)}.`
    : devices.some(d => d.forecast) ? 'No snow in the 5-day forecast for your greenhouses.' : 'No snowfall data for your greenhouses yet.';
  const rToday = devices.reduce((a, d) => a + (runsToday(d) || 0), 0);
  const faults = devices.reduce((a, d) => a + (d.faultCount || 0), 0);
  const online = devices.filter(d => !['offline', 'waiting'].includes(d.status)).length;

  app.innerHTML = head + `
    <section class="hero">
      <div class="k">Today across your greenhouses</div>
      <h2>${headline}</h2>
      <div class="facts">
        <div><b>${rToday}</b><span>Clearing runs today</span></div>
        <div><b class="${faults ? 'alert' : ''}">${faults}</b><span>Active fault${faults === 1 ? '' : 's'}</span></div>
        <div><b>${online}<span class="muted" style="font-size:16px"> / ${devices.length}</span></b><span>Devices online</span></div>
      </div>
      ${devices.some(d => d.forecast) ? `<p class="src">Snowfall: ${devices.some(d => d.forecast?.source === 'nws') ? 'National Weather Service (NWS)' : 'Open-Meteo'} data for each greenhouse’s location.</p>` : ''}
    </section>

    <div class="grid-2">
      <section class="card">
        <div class="card-h"><div><h2>Snowfall and clearing runs</h2><div class="sub">All greenhouses · last 14 days · snowfall from ${esc(srcOf(devices) || '—')}</div></div></div>
        <div class="card-b">
          <div class="legend" style="margin-bottom:6px"><span><i style="background:var(--snow)"></i>Avg. snowfall (cm)</span><span><i style="background:var(--runs)"></i>Clearing runs (total)</span></div>
          <div class="chart" id="agg"></div>
        </div>
      </section>
      <section class="card">
        <div class="card-h"><div><h2>Runs by greenhouse</h2><div class="sub">Last 14 days</div></div></div>
        <div class="card-b"><div class="hbars" id="byhouse"></div></div>
      </section>
    </div>

    <div class="section-h"><h2>Your greenhouses</h2><span class="muted" style="font-size:13px">${devices.length} device${devices.length === 1 ? '' : 's'}</span></div>
    <div class="devices">${devices.sort((a, b) => a.name.localeCompare(b.name)).map(deviceCard).join('')}</div>`;

  const agg = aggregate(devices);
  const rows = devices.map(d => ({ label: d.name, value: d.history.reduce((a, h) => a + (h.runs || 0), 0) })).sort((a, b) => b.value - a.value);
  const draw = () => {
    pairedColumns(document.getElementById('agg'), agg, { snowTitle: 'Avg. snowfall (cm)', runsTitle: 'Clearing runs (total)' });
    hBars(document.getElementById('byhouse'), rows);
  };
  draw(); observe(draw);
}

function deviceCard(d) {
  const faults = d.faultCount || 0;
  const hasHistory = d.history?.some(h => h.snowCm != null);
  return `<a class="card dcard" href="#/device/${encodeURIComponent(d.id)}">
    <div class="top"><div><h3>${esc(d.name)}</h3><div class="loc">${esc(d.location?.label)}</div></div>${statusChip(d.status)}</div>
    <div class="mid">
      <div class="snow"><b>${cm(todaySnow(d))}<small>cm</small></b><span>${todaySnow(d) != null ? `Snowfall today · ${srcName(d.forecast)}` : 'No snowfall data'}</span></div>
      ${hasHistory ? sparkline(d.history.map(h => h.snowCm)) : ''}
    </div>
    <div class="nums">
      <div><b>${d.clearingRunsTotal ?? 0}</b>Clearing runs</div>
      <div><b class="${faults ? 'alert' : ''}">${faults}</b>Faults</div>
      <div><b>${d.lastSeen ? ago(d.lastSeen).replace(' ago', '') : '—'}</b>Last seen</div>
    </div>
  </a>`;
}

function observe(draw) {
  ro?.disconnect();
  ro = new ResizeObserver(() => draw());
  app.querySelectorAll('.chart,.hbars').forEach(el => ro.observe(el));
}

// ---------- device detail ----------
async function renderDevice(id) {
  setTab('overview');
  app.innerHTML = `<a class="crumb" href="#/">← Overview</a><div class="skeleton" style="height:120px;margin-bottom:16px"></div><div class="skeleton" style="height:360px"></div>`;
  let d;
  try { d = await getDevice(id); } catch (e) { app.innerHTML = `<a class="crumb" href="#/">← Overview</a>` + (e.code === 'permission-denied' ? `<div class="card empty"><h2>Not your device</h2><p>This device isn’t registered to your account.</p></div>` : failed(e)); return; }
  if (!d) { app.innerHTML = `<a class="crumb" href="#/">← Overview</a><div class="card empty"><h2>Device not found</h2><p>“${esc(id)}” isn’t registered to your account. It may have been removed.</p></div>`; return; }
  document.title = `${d.name} — SnowFarm IQ`;
  const days = d.forecast?.days || [];
  const faults = d.faults || [], nFaults = d.faultCount || 0;
  const rt = runsToday(d);
  const hasHistory = d.history.some(h => h.snowCm != null || h.runs != null);

  app.innerHTML = `
    <a class="crumb" href="#/">← Overview</a>
    <div class="head"><div><h1 style="display:flex;align-items:center;gap:10px">${esc(d.name)}</h1>
      <p>${esc(d.id)} · ${esc(d.location?.label)} · Last seen ${ago(d.lastSeen)}</p></div></div>

    <div class="tiles">
      <div class="card tile snow"><span class="ico">${I.snow}</span><div class="k">Snowfall</div><div class="v">${cm(todaySnow(d))}<small>cm</small></div><div class="s">${d.forecast ? `Today · ${srcName(d.forecast)}` : 'No snowfall data'}</div></div>
      <div class="card tile runs"><span class="ico">${I.runs}</span><div class="k">Clearing runs</div><div class="v">${d.clearingRunsTotal ?? 0}</div><div class="s">${rt != null ? `${rt} today` : 'None recorded today'}</div></div>
      <div class="card tile ${nFaults ? 't-fault' : ''}"><span class="ico">${I.fault}</span><div class="k">Active faults</div><div class="v ${nFaults ? 'alert' : ''}">${nFaults}</div><div class="s">${nFaults ? esc(faults[0]?.code || 'Reported by the device') : 'All checks passing'}</div></div>
      <div class="card tile"><span class="ico">${I.status}</span><div class="k">Status</div>${statusChip(d.status)}<div class="s">${d.firmware ? `Firmware ${esc(d.firmware)}` : 'Firmware —'}</div></div>
    </div>

    <div class="grid-2">
      <div class="stack">
        <section class="card">
          <div class="card-h"><div><h2>Snowfall and clearing runs</h2><div class="sub">Last 14 days${d.forecast ? ` · snowfall from ${srcName(d.forecast)}` : ''}</div></div>
            ${hasHistory ? '<div class="seg" id="view"><button class="on" data-v="chart">Chart</button><button data-v="table">Table</button></div>' : ''}</div>
          <div class="card-b">${hasHistory ? `
            <div class="legend" style="margin-bottom:6px"><span><i style="background:var(--snow)"></i>Snowfall (cm)</span><span><i style="background:var(--runs)"></i>Clearing runs</span></div>
            <div class="chart" id="chart"></div>
            <div id="table" hidden><table class="tbl"><thead><tr><th>Date</th><th class="num">Snowfall (cm)</th><th class="num">Clearing runs</th></tr></thead><tbody>
              ${[...d.history].reverse().map(h => `<tr><td>${md(h.date)}</td><td class="num">${cm(h.snowCm)}</td><td class="num">${h.runs ?? '—'}</td></tr>`).join('')}</tbody></table></div>`
            : '<div class="no-data">No data for the last 14 days yet. Snowfall and clearing runs appear here once the location and device report in.</div>'}
          </div>
        </section>
      </div>
      <div class="stack">
        <section class="card">
          <div class="card-h"><h2>Forecast</h2><span class="k">${esc(d.location?.label)}</span></div>
          <div class="card-b">${days.length ? days.map((f, i) => `
            <div class="fday ${i === 0 ? 'today' : ''}">
              <div class="day">${dayLabel(f.date, i)}<small>${md(f.date)}</small></div>
              ${WX[f.condition] || WX.cloudy}
              <div class="cond">${esc(f.conditionLabel)}<small>${deg(f.highC)} / ${deg(f.lowC)} · ${f.precipProb}%</small></div>
              <div class="snow">${cm(f.snowCm)} cm<small>snow</small></div>
            </div>`).join('') + `<p class="src">${esc(SOURCE[d.forecast.source])}</p>`
            : '<div class="no-data">Couldn’t load the forecast for this location. Try again in a moment.</div>'}
          </div>
        </section>
      </div>
    </div>`;

  if (!hasHistory) return;
  const chartEl = document.getElementById('chart');
  const draw = () => pairedColumns(chartEl, d.history, { snowTitle: 'Snowfall (cm)' });
  draw(); observe(draw);
  document.querySelectorAll('#view button').forEach(b => b.onclick = () => {
    document.querySelectorAll('#view button').forEach(x => x.classList.toggle('on', x === b));
    const table = b.dataset.v === 'table';
    document.getElementById('table').hidden = !table; chartEl.hidden = table;
    app.querySelector('.legend').hidden = table;
  });
}

// ---------- manage devices ----------
async function renderManage() {
  setTab('devices');
  document.title = 'Devices — SnowFarm IQ';
  app.innerHTML = `<div class="skeleton" style="height:64px;margin-bottom:16px"></div><div class="skeleton" style="height:300px"></div>`;
  let devices;
  try { devices = await listDevices(user.uid); } catch (e) { app.innerHTML = failed(e); return; }

  app.innerHTML = `
    <div class="head"><div><h1>Devices</h1><p>Register, check and remove the devices linked to your account.</p></div>
      <div class="actions"><button class="btn dark" id="add">${I.plus}Register device</button></div></div>
    <div class="card tbl-wrap">
      ${devices.length ? `<table class="admin-tbl">
        <thead><tr><th>Device</th><th class="hide-sm">ID</th><th class="hide-sm">Installed</th><th class="hide-sm">Firmware</th><th>Status</th><th></th></tr></thead>
        <tbody>${devices.map(d => `<tr>
          <td class="name"><b>${esc(d.name)}</b><small>${esc(d.location?.label)}</small></td>
          <td class="id hide-sm">${esc(d.id)}</td>
          <td class="hide-sm">${esc(d.installedAt)}</td>
          <td class="hide-sm mono" style="font-size:13px">${esc(d.firmware || '—')}</td>
          <td>${statusChip(d.status)}</td>
          <td class="act"><a class="btn sm ghost" href="#/device/${encodeURIComponent(d.id)}">View</a> <button class="btn sm" data-del="${esc(d.id)}">Remove</button></td>
        </tr>`).join('')}</tbody></table>`
      : `<div class="empty"><div class="ill">${I.flake}</div><h2>No devices yet</h2><p>Register the device on your greenhouse to start seeing its readings.</p></div>`}
    </div>

    <dialog id="dlg-add" aria-labelledby="add-title">
      <form id="form-add" novalidate>
        <div class="dlg-h"><h2 id="add-title">Register device</h2><p>Links the device to your account. The snow forecast uses its location.</p></div>
        <div class="dlg-b">
          <div class="field"><label for="f-id">Device ID</label><input id="f-id" name="deviceId" pattern="[a-z0-9-]{3,32}" placeholder="sf-greenhouse-01" autocomplete="off"><span class="hint">Lowercase letters, numbers and dashes — the ID flashed on the ESP32.</span></div>
          <div class="field"><label for="f-name">Name</label><input id="f-name" name="devName" placeholder="Lettuce house C"></div>
          <div class="field"><label for="f-loc">Location</label><input id="f-loc" name="label" placeholder="Hartford, CT" autocomplete="off"><span class="hint">Town and state, e.g. Hartford, CT or Storrs, CT.</span></div>
          <div class="field"><label for="f-date">Installed</label><input id="f-date" name="installedAt" type="date"></div>
          <div class="err" id="add-err" role="alert"></div>
        </div>
        <div class="dlg-f"><button type="button" class="btn" data-close>Cancel</button><button type="submit" class="btn dark" id="add-go">Register</button></div>
      </form>
    </dialog>
    <dialog id="dlg-del" aria-labelledby="del-title">
      <div class="dlg-h"><h2 id="del-title">Remove device?</h2><p id="del-text"></p></div>
      <div class="dlg-f" style="padding-top:20px"><button type="button" class="btn" data-close>Cancel</button><button type="button" class="btn danger" id="del-go">Remove</button></div>
    </dialog>`;

  const dAdd = document.getElementById('dlg-add'), dDel = document.getElementById('dlg-del'), f = document.getElementById('form-add'), err = document.getElementById('add-err');
  app.querySelectorAll('[data-close]').forEach(b => b.onclick = () => b.closest('dialog').close());
  const openAdd = () => { f.reset(); err.textContent = ''; f.elements.installedAt.value = new Date().toISOString().slice(0, 10); dAdd.showModal(); f.elements.deviceId.focus(); };
  document.getElementById('add').onclick = openAdd;
  if (location.hash.includes('?register')) { history.replaceState(null, '', '#/devices'); openAdd(); }

  f.onsubmit = async (e) => {
    e.preventDefault();
    const v = Object.fromEntries(new FormData(f));
    const id = v.deviceId.trim(), label = v.label.trim();
    if (!/^[a-z0-9-]{3,32}$/.test(id)) return err.textContent = 'Device ID must be 3–32 lowercase letters, numbers or dashes.';
    if (!v.devName.trim() || !label) return err.textContent = 'Name and location are required.';
    if (!v.installedAt) return err.textContent = 'Pick the installation date.';
    const go = document.getElementById('add-go');
    busy(go, true, 'Registering…');
    try {
      const at = await findPlace(label);
      if (!at) { busy(go, false); return err.textContent = `Couldn’t find “${label}”. Try a town and state, like Hartford, CT.`; }
      await addDevice(user.uid, { id, name: v.devName.trim(), location: { label, ...at }, installedAt: v.installedAt });
      dAdd.close(); toast(`Registered ${id}`); renderManage();
    } catch (ex) { busy(go, false); err.textContent = ex.message; }
  };

  let pending = null;
  app.querySelectorAll('[data-del]').forEach(b => b.onclick = () => {
    pending = devices.find(x => x.id === b.dataset.del);
    document.getElementById('del-text').textContent = `“${pending.name}” (${pending.id}) will be removed from your account. Readings the device has already sent are kept, and you can register it again later.`;
    dDel.showModal();
  });
  document.getElementById('del-go').onclick = async (e) => {
    const btn = e.currentTarget;
    busy(btn, true, 'Removing…');
    try { await removeDevice(pending.id); dDel.close(); toast(`Removed ${pending.name}`); renderManage(); }
    catch (ex) { busy(btn, false); toast(ex.message); }
  };
}
