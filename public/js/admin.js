import { STAGES, matchView, elapsedMs, formatClock } from './core.mjs';

const $app = document.getElementById('app');
const $tabs = document.getElementById('tabs');
const $logout = document.getElementById('logout');

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmtDate = (d) => new Date(`${d}T12:00:00`).toLocaleDateString('ca-ES', { weekday: 'short', day: 'numeric', month: 'short' });

let pw = localStorage.getItem('gp_admin') || '';
let list = [];
let T = null;
let slug = localStorage.getItem('gp_slug') || '';
let tab = 'control';
let offset = 0;
let busy = false;

function toast(msg, err = false) {
  const el = document.createElement('div');
  el.className = 'toast' + (err ? ' err' : '');
  el.textContent = msg;
  document.body.appendChild(el);
  setTimeout(() => el.remove(), 2200);
}

async function api(path, { method = 'GET', body } = {}) {
  const r = await fetch(path, {
    method,
    headers: { 'content-type': 'application/json', 'x-admin-password': pw },
    body: body ? JSON.stringify(body) : undefined,
  });
  const d = await r.json().catch(() => ({}));
  if (r.status === 401 && path !== '/api/login') { logout(); throw new Error('Sessió caducada'); }
  if (!r.ok) throw new Error(d.error || 'Error');
  return d;
}

/* ---------- login ---------- */
function showLogin(msg = '') {
  $tabs.hidden = true; $logout.hidden = true;
  $app.innerHTML = `<h1>Panell d’admin</h1><p class="sub">Només per a l’organització.</p>
    <form id="lf" class="card">
      <label for="pw">Contrasenya</label>
      <input id="pw" type="password" autocomplete="current-password" autofocus>
      <p class="sub" style="color:var(--live)">${esc(msg)}</p>
      <button class="btn accent" style="width:100%">Entrar</button>
    </form>`;
  document.getElementById('lf').onsubmit = async (e) => {
    e.preventDefault();
    pw = document.getElementById('pw').value;
    try {
      await api('/api/login', { method: 'POST' });
      localStorage.setItem('gp_admin', pw);
      start();
    } catch (err) { showLogin(err.message); }
  };
}
function logout() {
  pw = ''; localStorage.removeItem('gp_admin'); showLogin();
}
$logout.onclick = logout;

/* ---------- dades ---------- */
async function loadList() {
  const d = await api(`/api/tournaments?fresh=${Date.now()}`);
  list = d.tournaments;
  if (!list.find((t) => t.slug === slug)) slug = list.length ? list[0].slug : '';
}
async function loadT() {
  if (!slug) { T = null; return; }
  const d = await api(`/api/tournaments/${encodeURIComponent(slug)}?fresh=${Date.now()}`);
  T = d.tournament; offset = d.now - Date.now();
  localStorage.setItem('gp_slug', slug);
}
async function start() {
  try {
    await loadList(); await loadT();
    $tabs.hidden = false; $logout.hidden = false;
    if (!T) tab = 'new';
    render();
  } catch (e) { if (pw) $app.innerHTML = `<p class="empty">${esc(e.message)}</p>`; }
}

async function act(id, body) {
  if (busy) return;
  busy = true;
  try {
    const t = await api(`/api/tournaments/${encodeURIComponent(slug)}/matches/${id}`, { method: 'POST', body });
    T = t;
    render();
  } catch (e) { toast(e.message, true); } finally { busy = false; }
}

/* ---------- vistes ---------- */
function picker() {
  if (!list.length) return '';
  return `<select id="pick" aria-label="Dia">${list.map((t) => `<option value="${t.slug}" ${t.slug === slug ? 'selected' : ''}>${esc(fmtDate(t.date))} · ${esc(t.name)}${t.category ? ' · ' + esc(t.category) : ''}</option>`).join('')}</select>`;
}

function stepper(label, val, key, id) {
  return `<div><div class="tn">${esc(label)}</div><div class="stepper">
    <button data-a="dec" data-id="${id}" data-k="${key}">−</button><b>${val}</b><button class="plus" data-a="inc" data-id="${id}" data-k="${key}">+</button></div></div>`;
}

function controlCard(m) {
  if (m.stage === 'awards') return '';
  const v = matchView(T, m);
  const ready = v.homeTeam.id && v.awayTeam.id;
  const head = `<div class="meta"><span>${m.start}-${m.end} · <span class="stage ${STAGES[m.stage].medal || ''}">${m.stage === 'group' ? 'Grup ' + m.group : STAGES[m.stage].label}</span></span>
    <span>${m.status === 'live' ? `<span class="badge live">En joc</span> <span class="clock" data-clock="${m.id}"></span>` : m.status === 'finished' ? '<span class="badge soft">Finalitzat</span>' : '<span class="badge soft">Pendent</span>'}</span></div>`;
  if (!ready) {
    return `<div class="card match">${head}<div class="teams"><div class="team tbd">${esc(v.homeTeam.name)}</div><div class="score pend">vs</div><div class="team r tbd">${esc(v.awayTeam.name)}</div></div></div>`;
  }
  let body = '';
  if (m.status === 'pending') {
    body = `<div class="teams"><div class="team">${esc(v.homeTeam.name)}</div><div class="score pend">vs</div><div class="team r">${esc(v.awayTeam.name)}</div></div>
      <div class="actions"><button class="btn accent" data-a="start" data-id="${m.id}">▶ Començar</button><button class="btn ghost" data-a="result" data-id="${m.id}">Posar resultat directe</button></div>`;
  } else {
    const ko = STAGES[m.stage].ko;
    const tie = ko && m.hs === m.as;
    body = `<div class="admin-teams">${stepper(v.homeTeam.name, m.hs, 'hs', m.id)}${stepper(v.awayTeam.name, m.as, 'as', m.id)}</div>
      ${tie ? `<div class="hint" style="margin:6px 0 2px"><b>Empat → penals</b></div><div class="admin-teams">${stepper('Penals', m.ps ? m.ps.h : 0, 'ph', m.id)}${stepper('Penals', m.ps ? m.ps.a : 0, 'pa', m.id)}</div>` : ''}
      <div class="actions">
        ${m.status === 'live'
          ? `${m.clock.running ? `<button class="btn ghost" data-a="pause" data-id="${m.id}">⏸ Pausa</button>` : `<button class="btn ghost" data-a="resume" data-id="${m.id}">▶ Reprendre</button>`}
             <button class="btn accent" data-a="finish" data-id="${m.id}">■ Acabar partit</button>`
          : `<button class="btn ghost" data-a="reopen" data-id="${m.id}">Reobrir</button>`}
        <button class="btn danger sm" data-a="reset" data-id="${m.id}">Reiniciar</button>
      </div>`;
  }
  return `<div class="card match ${m.status === 'live' ? 'live' : ''}">${head}${body}</div>`;
}

function viewControl() {
  const live = T.matches.filter((m) => m.status === 'live');
  const rest = T.matches.filter((m) => m.status !== 'live');
  return `${picker()}
    ${live.length ? `<h2>En joc</h2>${live.map(controlCard).join('')}` : ''}
    <h2>Calendari</h2>${rest.map(controlCard).join('')}
    <p class="hint">Els canvis es veuen al mòbil de tothom en pocs segons. <a href="/?t=${encodeURIComponent(slug)}" target="_blank">Veure la web pública</a></p>`;
}

function viewEdit() {
  return `${picker()}
    <h2>Dades del dia</h2>
    <div class="card">
      <label>Nom</label><input id="e_name" type="text" value="${esc(T.name)}">
      <div class="grid2"><div><label>Categoria</label><input id="e_cat" type="text" value="${esc(T.category)}"></div>
      <div><label>Data</label><input id="e_date" type="date" value="${esc(T.date)}"></div></div>
      <label>Lloc</label><input id="e_venue" type="text" value="${esc(T.venue)}">
    </div>
    <h2>Equips</h2>
    <div class="card grid2">${T.teams.map((x) => `<div><label>Grup ${x.group}</label><input data-team="${x.id}" type="text" value="${esc(x.name)}"></div>`).join('')}</div>
    <h2>Horaris</h2>
    <div class="card">${T.matches.map((m) => `<div class="timegrid"><span>${m.stage === 'group' ? 'Grup ' + m.group + ' · ' + m.id.slice(1) : esc(STAGES[m.stage].label)}</span>
      <input data-start="${m.id}" type="time" value="${m.start}"><input data-end="${m.id}" type="time" value="${m.end}"></div>`).join('')}</div>
    <button class="btn accent" id="save" style="width:100%;margin-top:6px">Desar canvis</button>
    <button class="btn danger" id="del" style="width:100%;margin-top:14px">Eliminar aquest dia</button>`;
}

const DEFAULT_A = ['Pescagols', 'Beicon Team', 'Los Pollos del KFC', 'Nottingam Pressió'];
const DEFAULT_B = ['100% Futbol', 'Black Team', 'Nomos del Jardin', 'Tiki Taka F.C.'];
function viewNew() {
  const base = T || {};
  return `<h1 style="font-size:22px">Crear un dia nou</h1>
    <p class="sub">Genera tot el calendari (12 partits de grup + semifinals, 3r-4t lloc, finals i premis) amb els equips que posis. Cada dia és independent.</p>
    <form id="nf">
      <div class="card">
        <label>Nom</label><input name="name" type="text" value="${esc(base.name || 'Growth Project 5x5')}" required>
        <div class="grid2"><div><label>Categoria</label><input name="category" type="text" value="${esc(base.category || 'Infantil')}"></div>
        <div><label>Data</label><input name="date" type="date" value="${list.length ? '' : '2026-12-08'}" required></div></div>
        <label>Lloc</label><input name="venue" type="text" value="${esc(base.venue || 'Pavelló de Sant Vicenç de Torelló')}">
        <div class="grid2"><div><label>Primer partit</label><input name="startTime" type="time" value="15:00"></div>
        <div><label>Minuts per partit</label><input name="slotMinutes" type="number" min="5" max="60" value="15"></div></div>
      </div>
      <div class="card">
        <label>Grup A (4 equips, un per línia)</label><textarea name="groupA" required>${esc((list.length ? ['', '', '', ''] : DEFAULT_A).join('\n'))}</textarea>
        <label>Grup B (4 equips, un per línia)</label><textarea name="groupB" required>${esc((list.length ? ['', '', '', ''] : DEFAULT_B).join('\n'))}</textarea>
      </div>
      <button class="btn accent" style="width:100%">Crear dia</button>
    </form>`;
}

function render() {
  const y = window.scrollY;
  if (tab === 'new' || !T) $app.innerHTML = viewNew();
  else $app.innerHTML = tab === 'control' ? viewControl() : viewEdit();
  window.scrollTo(0, y);
  $tabs.querySelectorAll('button').forEach((b) => b.classList.toggle('on', b.dataset.tab === tab));
  document.getElementById('ind').style.transform = `translateX(${['control', 'edit', 'new'].indexOf(tab) * 100}%)`;
  tickClocks();
}

function tickClocks() {
  if (!T) return;
  const now = Date.now() + offset;
  document.querySelectorAll('[data-clock]').forEach((el) => {
    const m = T.matches.find((x) => x.id === el.dataset.clock);
    if (m) el.textContent = formatClock(elapsedMs(m, now)) + (m.clock.running ? '' : ' ⏸');
  });
}
setInterval(tickClocks, 1000);

/* ---------- esdeveniments ---------- */
$tabs.addEventListener('click', (e) => {
  const b = e.target.closest('button[data-tab]');
  if (!b) return;
  tab = b.dataset.tab; window.scrollTo(0, 0); render();
});

$app.addEventListener('change', async (e) => {
  if (e.target.id === 'pick') {
    slug = e.target.value;
    try { await loadT(); render(); } catch (err) { toast(err.message, true); }
  }
});

$app.addEventListener('click', async (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  if (b.dataset.a) {
    const { a, id, k } = b.dataset;
    const m = T.matches.find((x) => x.id === id);
    if (a === 'inc' || a === 'dec') {
      const d = a === 'inc' ? 1 : -1;
      const ps = m.ps || { h: 0, a: 0 };
      if (k === 'hs') return act(id, { action: 'score', hs: Math.max(0, m.hs + d) });
      if (k === 'as') return act(id, { action: 'score', as: Math.max(0, m.as + d) });
      if (k === 'ph') return act(id, { action: 'score', ps: { h: Math.max(0, ps.h + d), a: ps.a } });
      if (k === 'pa') return act(id, { action: 'score', ps: { h: ps.h, a: Math.max(0, ps.a + d) } });
    }
    if (a === 'reset' && !confirm('Reiniciar aquest partit? Es perd el resultat.')) return;
    if (a === 'finish') {
      if (STAGES[m.stage].ko && m.hs === m.as && (!m.ps || m.ps.h === m.ps.a)) {
        return toast('Empat: posa el resultat dels penals abans d’acabar', true);
      }
    }
    return act(id, { action: a });
  }
  if (b.id === 'save') return saveEdit();
  if (b.id === 'del') return del();
});

async function saveEdit() {
  const teams = {}; const times = {};
  $app.querySelectorAll('[data-team]').forEach((i) => (teams[i.dataset.team] = i.value));
  $app.querySelectorAll('[data-start]').forEach((i) => {
    const id = i.dataset.start;
    times[id] = { start: i.value, end: $app.querySelector(`[data-end="${id}"]`).value };
  });
  try {
    T = await api(`/api/tournaments/${encodeURIComponent(slug)}`, {
      method: 'PUT',
      body: {
        name: document.getElementById('e_name').value, category: document.getElementById('e_cat').value,
        date: document.getElementById('e_date').value, venue: document.getElementById('e_venue').value, teams, times,
      },
    });
    await loadList(); render(); toast('Desat');
  } catch (e) { toast(e.message, true); }
}

async function del() {
  if (!confirm(`Eliminar definitivament "${T.name}" (${T.date})?`)) return;
  try {
    await api(`/api/tournaments/${encodeURIComponent(slug)}`, { method: 'DELETE' });
    slug = ''; await loadList(); await loadT(); tab = T ? 'control' : 'new'; render(); toast('Eliminat');
  } catch (e) { toast(e.message, true); }
}

$app.addEventListener('submit', async (e) => {
  if (e.target.id !== 'nf') return;
  e.preventDefault();
  const f = Object.fromEntries(new FormData(e.target));
  const lines = (s) => s.split('\n').map((x) => x.trim()).filter(Boolean);
  try {
    const t = await api('/api/tournaments', {
      method: 'POST',
      body: { ...f, groupA: lines(f.groupA), groupB: lines(f.groupB), slug: `${f.date}-${f.category || f.name}` },
    });
    slug = t.slug; await loadList(); await loadT(); tab = 'control'; render(); toast('Dia creat');
  } catch (err) { toast(err.message, true); }
});

if (pw) {
  api('/api/login', { method: 'POST' }).then(start).catch(() => showLogin());
} else showLogin();
