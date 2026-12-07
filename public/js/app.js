import { STAGES, standings, matchView, elapsedMs, formatClock, winnerLoser } from './core.mjs';

const $app = document.getElementById('app');
const $head = document.getElementById('head');
const $tabs = document.getElementById('tabs');
const slug = new URLSearchParams(location.search).get('t');
const POLL_MS = 8000;

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmtDate = (d) => {
  const s = new Date(`${d}T12:00:00`).toLocaleDateString('ca-ES', { weekday: 'long', day: 'numeric', month: 'long' });
  return s.charAt(0).toUpperCase() + s.slice(1);
};
const todayStr = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Madrid' });

let offset = 0; // servidor - client
let T = null;
let tab = 'matches';
let teamFilter = '';
let timer = null;

async function getJson(url) {
  const r = await fetch(url, { headers: { accept: 'application/json' } });
  if (!r.ok) throw new Error(r.status);
  const d = await r.json();
  offset = d.now - Date.now();
  return d;
}

/* ---------- llista de dies ---------- */
async function showList() {
  $tabs.hidden = true;
  $head.innerHTML = '<h1>Growth Project <em>5x5</em></h1><div class="sub">Resultats i classificació en directe. Tria el dia.</div>';
  setMarquee();
  const load = async () => {
    try {
      const { tournaments } = await getJson('/api/tournaments');
      if (!tournaments.length) {
        $app.innerHTML = '<p class="empty">Encara no hi ha cap torneig publicat.</p>';
        return;
      }
      const today = todayStr();
      const sorted = [...tournaments].sort((a, b) => (b.date === today) - (a.date === today) || a.date.localeCompare(b.date));
      $app.innerHTML = sorted
        .map((t) => `
          <a class="card ticket ${t.date === today ? 'is-today' : ''}" href="/?t=${encodeURIComponent(t.slug)}">
            <div class="d"><b>${new Date(t.date + 'T12:00:00').getDate()}</b><span>${new Date(t.date + 'T12:00:00').toLocaleDateString('ca-ES', { month: 'short' }).replace('.', '')}</span></div>
            <div class="i">
              <div class="row"><b>${t.category ? esc(t.category) : esc(t.name)}</b>
                ${t.live ? '<span class="badge live">En directe</span>' : t.date === today ? '<span class="badge today">Avui</span>' : t.finished ? '<span class="badge soft" style="color:#aaa;border-color:#444">Finalitzat</span>' : ''}
              </div>
              <div class="sub">${esc(fmtDate(t.date))}</div>
              ${t.venue ? `<div class="sub">${esc(t.venue)}</div>` : ''}
            </div>
          </a>`)
        .join('');
    } catch {
      $app.innerHTML = '<p class="empty">No s’ha pogut carregar. Torna-ho a provar.</p>';
    }
  };
  await load();
  setInterval(() => !document.hidden && load(), 20000);
}

/* ---------- torneig ---------- */
const stageLabel = (m) => (m.stage === 'group' ? `Grup ${m.group}` : STAGES[m.stage].label);
const stageClass = (m) => STAGES[m.stage].medal || '';

function setMarquee() {
  const t = 'Growth Project 5x5  ✦  Resultats en directe  ✦  Classificació  ✦  ';
  document.getElementById('marq').textContent = t.repeat(8);
}

function champions() {
  return ['gold', 'silver']
    .map((medal) => {
      const f = T.matches.find((m) => m.stage === `${medal}-final`);
      const wl = f && winnerLoser(T, f);
      if (!wl) return '';
      return `<div class="champ ${medal}"><div class="t">🏆</div><div><small>Campions ${medal === 'gold' ? 'd’Or' : 'de Plata'}</small><b>${esc(wl.winner.name)}</b></div></div>`;
    })
    .join('');
}

function teamHtml(side, t, m, right) {
  const x = side === 'h' ? m.homeTeam : m.awayTeam;
  const wl = m.status === 'finished' && STAGES[m.stage].ko ? winnerLoser(T, m) : null;
  const win = wl && wl.winner.id === x.id;
  return `<div class="team ${right ? 'r' : ''} ${x.id ? '' : 'tbd'} ${win ? 'win' : ''}">${esc(x.name)}</div>`;
}

function scoreHtml(m) {
  if (m.status === 'pending') return `<div class="score pend">vs</div>`;
  const pen = m.ps ? `<span class="pen">pen. ${m.ps.h}-${m.ps.a}</span>` : '';
  return `<div class="score">${m.hs} - ${m.as}${pen}</div>`;
}

function clockHtml(m) {
  return `<span class="clock" data-clock="${m.id}"></span>`;
}

function matchCard(m) {
  if (m.stage === 'awards') {
    return `<div class="card match"><div class="meta"><span>${m.start} - ${m.end}</span><span class="stage">🏆 ${STAGES.awards.label}</span></div></div>`;
  }
  const status =
    m.status === 'live'
      ? `<span class="badge live">En joc</span> ${clockHtml(m)}`
      : m.status === 'finished'
        ? '<span>Finalitzat</span>'
        : '';
  return `<div class="card match g-${stageClass(m)} ${m.status === 'live' ? 'live' : ''} ${m.status === 'finished' ? 'done' : ''}">
    <div class="meta"><span>${m.start} - ${m.end} · <span class="stage ${stageClass(m)}">${esc(stageLabel(m))}</span></span><span>${status}</span></div>
    <div class="teams">${teamHtml('h', T, m)}${scoreHtml(m)}${teamHtml('a', T, m, true)}</div>
  </div>`;
}

function liveBox(m) {
  return `<div class="card match livebox live">
    <div class="meta"><span><span class="badge live">En directe</span> · ${esc(stageLabel(m))}</span><span>${clockHtml(m)}</span></div>
    <div class="bigscore">${teamHtml('h', T, m)}<div class="n">${m.hs} - ${m.as}</div>${teamHtml('a', T, m, true)}</div>
  </div>`;
}

function viewMatches() {
  const views = T.matches.map((m) => matchView(T, m));
  const live = views.filter((m) => m.status === 'live');
  const opts = ['<option value="">Tots els equips</option>']
    .concat(T.teams.map((x) => `<option value="${x.id}" ${x.id === teamFilter ? 'selected' : ''}>${esc(x.name)}</option>`))
    .join('');
  let list = views;
  if (teamFilter) list = views.filter((m) => m.homeTeam?.id === teamFilter || m.awayTeam?.id === teamFilter);
  const next = views.find((m) => m.status === 'pending' && m.stage !== 'awards');
  return `
    ${champions()}
    ${live.length ? `<h2>Ara mateix</h2>${live.map(liveBox).join('')}` : next ? `<h2>Següent partit</h2>${matchCard(next)}` : ''}
    <h2>Calendari</h2>
    <select id="filter" aria-label="Filtrar per equip">${opts}</select>
    <div style="height:10px"></div>
    ${list.map(matchCard).join('') || '<p class="empty">Cap partit encara.</p>'}`;
}

function tableHtml(g) {
  const rows = standings(T, g);
  return `<div class="card"><div class="row" style="margin-bottom:4px"><b>Grup ${g}</b></div>
    <table><thead><tr><th>Equip</th><th>PJ</th><th>G</th><th>E</th><th>P</th><th>GF</th><th>GC</th><th>DG</th><th>Pts</th></tr></thead><tbody>
    ${rows
      .map(
        (r, i) => `<tr class="${i < 2 ? 'gold' : 'silver'}"><td class="name"><span class="pos">${i + 1}</span>${esc(r.name)}</td>
        <td>${r.pj}</td><td>${r.g}</td><td>${r.e}</td><td>${r.p}</td><td>${r.gf}</td><td>${r.gc}</td><td>${r.dg > 0 ? '+' : ''}${r.dg}</td><td class="pts">${r.pts}</td></tr>`,
      )
      .join('')}
    </tbody></table></div>`;
}

function viewTable() {
  return `${tableHtml('A')}${tableHtml('B')}
    <div class="legend"><span><i style="background:var(--gold)"></i>Semifinals d’Or</span><span><i style="background:var(--silver)"></i>Semifinals de Plata</span></div>
    <p class="hint">Desempat: enfrontament directe, diferència de gols, gols a favor i gols en contra.</p>`;
}

function viewBracket() {
  const block = (medal, title, stages) => {
    const ms = T.matches.filter((m) => stages.includes(m.stage)).map((m) => matchView(T, m));
    return `<h2 style="color:var(--${medal})">${title}</h2>${ms.map(matchCard).join('')}`;
  };
  return `${champions()}${block('gold', 'Or', ['gold-semi', 'gold-3rd', 'gold-final'])}${block('silver', 'Plata', ['silver-semi', 'silver-3rd', 'silver-final'])}
    <p class="hint">Les semifinals i la final són a partit únic. Si hi ha empat, es decideix amb 3 penals (i mort sobtada).</p>`;
}

function render() {
  if (!T) return;
  setMarquee();
  const nm = esc(T.name).replace(/(5x5)/i, '<em>$1</em>');
  $head.innerHTML = `<h1>${nm}</h1>
    <div class="chips">${T.category ? `<span class="chip hot">${esc(T.category)}</span>` : ''}<span class="chip">${esc(fmtDate(T.date))}</span>${T.venue ? `<span class="chip">📍 ${esc(T.venue)}</span>` : ''}</div>`;
  const y = window.scrollY;
  $app.innerHTML = (tab === 'matches' ? viewMatches() : tab === 'table' ? viewTable() : viewBracket()) +
    `<div class="updated">Actualitzat automàticament · <a href="/">Altres dies</a></div>`;
  window.scrollTo(0, y);
  const f = document.getElementById('filter');
  if (f) f.onchange = () => { teamFilter = f.value; render(); };
  tickClocks();
}

function tickClocks() {
  if (!T) return;
  const now = Date.now() + offset;
  document.querySelectorAll('[data-clock]').forEach((el) => {
    const m = T.matches.find((x) => x.id === el.dataset.clock);
    if (!m) return;
    const ms = elapsedMs(m, now);
    el.textContent = formatClock(Math.min(ms, 99 * 60000)) + (m.clock.running ? '' : ' ⏸');
  });
}

async function refresh() {
  try {
    const { tournament } = await getJson(`/api/tournaments/${encodeURIComponent(slug)}`);
    const changed = !T || tournament.updatedAt !== T.updatedAt;
    T = tournament;
    if (changed) render();
  } catch (e) {
    if (!T) $app.innerHTML = '<p class="empty">No s’ha trobat aquest torneig. <a href="/">Veure tots els dies</a></p>';
  }
}

async function showTournament() {
  $tabs.hidden = false;
  $tabs.addEventListener('click', (e) => {
    const b = e.target.closest('button[data-tab]');
    if (!b) return;
    tab = b.dataset.tab;
    $tabs.querySelectorAll('button').forEach((x) => x.classList.toggle('on', x === b));
    window.scrollTo(0, 0);
    render();
  });
  await refresh();
  setInterval(tickClocks, 1000);
  timer = setInterval(() => !document.hidden && refresh(), POLL_MS);
  document.addEventListener('visibilitychange', () => !document.hidden && refresh());
}

if (slug) showTournament();
else showList();
