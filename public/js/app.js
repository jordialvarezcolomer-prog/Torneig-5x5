import { STAGES, groupsOf, standings, thirdsTable, plataTable, matchView, elapsedMs, formatClock, winnerLoser } from './core.mjs';

// L'animació d'entrada només ha d'endarrerir les targetes la primera vegada; si la classe es queda, en canviar de pestanya el contingut triga ~2 s a sortir.
if (document.documentElement.classList.contains('splash')) {
  const endSplash = () => document.documentElement.classList.remove('splash');
  setTimeout(endSplash, 4000);
  document.getElementById('splash')?.addEventListener('click', endSplash); // toc per saltar-la
}

const $app = document.getElementById('app');
const $head = document.getElementById('head');
const $tabs = document.getElementById('tabs');
const $ind = document.getElementById('ind');
const $ticker = document.getElementById('ticker');
const $hero = document.getElementById('hero');
const slug = new URLSearchParams(location.search).get('t');
const LIVE_MS = 20000; // cada quant es refresca quan hi ha un partit en joc
const IDLE_MS = 45000; // i quan no n'hi ha cap

const svg = (d) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
const SPONSORS = [
  ['Farmàcia Laia Boada Castells', 'farmacia'], ['Ferreteria Tió', 'ferreteria-tio'], ['Metal·lúrgiques Carmona', 'carmona'],
  ['Montserrat Carrera, estanc i queviures', 'montserrat-carrera'], ['Subministres Industrials Lloriana', 'lloriana'],
  ['Llach Grup', 'llach'], ['Susanna, imatge home / dona', 'susanna'], ['De cap a peus, centre de salut integral', 'decapeus'],
  ['Autorentat i pàrquing de caravanes SVT', 'autorentat'],
];
const FIELD_LOGO = { 'Camp Ferreteria Tió': 'ferreteria-tio', 'Camp Subministres Industrials Lloriana': 'lloriana' };
const sponsorImg = (k, n) => `<img src="/img/sp/${k}.png" alt="${esc(n)}" loading="lazy" decoding="async">`;

/* Cinta de patrocinadors: avança sola amb transform (no amb scrollLeft, que a iOS no és fiable).
   Es pot arrossegar amb el dit o el ratolí, o moure amb el trackpad; en deixar-la, l'impuls s'esmorteeix i torna a la velocitat d'abans,
   sempre en el mateix sentit. */
let sponsLoop = false;
function startSpons() {
  if (sponsLoop) return;
  sponsLoop = true;
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const V0 = reduce ? 0 : 0.045; // px per ms
  let x = 0; let v = V0; let last = 0;
  let drag = null; // { id, lastX, samples }
  const roll = () => document.querySelector('.spons-roll');
  const track = () => document.querySelector('.spons-track');
  const period = () => (track()?.offsetWidth || 2) / 2;
  const wrap = () => { const h = period(); x = ((x % h) + h) % h; };
  const inBand = (e) => e.target?.closest?.('.spons-roll');

  document.addEventListener('pointerdown', (e) => {
    const r = inBand(e);
    if (!r || (e.pointerType === 'mouse' && e.button !== 0)) return;
    drag = { id: e.pointerId, lastX: e.clientX, samples: [{ t: performance.now(), x: e.clientX }] };
    r.classList.add('grab');
    try { r.setPointerCapture(e.pointerId); } catch { /* ok */ }
  }, { passive: true });
  document.addEventListener('pointermove', (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    x -= e.clientX - drag.lastX;
    drag.lastX = e.clientX;
    const now = performance.now();
    drag.samples.push({ t: now, x: e.clientX });
    while (drag.samples.length > 2 && now - drag.samples[0].t > 120) drag.samples.shift();
  }, { passive: true });
  const release = (e) => {
    if (!drag || (e && e.pointerId !== drag.id)) return;
    const s = drag.samples;
    const a = s[0]; const b = s[s.length - 1];
    const dt = b.t - a.t;
    // si s'ha deixat anar tard o sense moviment, no hi ha impuls: continua a la velocitat normal
    v = dt > 8 && performance.now() - b.t < 80 ? Math.max(-3, Math.min(3, -(b.x - a.x) / dt)) : V0;
    drag = null;
    roll()?.classList.remove('grab');
  };
  document.addEventListener('pointerup', release, { passive: true });
  document.addEventListener('pointercancel', release, { passive: true });
  // Gest de dos dits al trackpad (o Maj + roda): si té component horitzontal, mou la cinta encara que sigui una mica en diagonal.
  document.addEventListener('wheel', (e) => {
    if (!inBand(e)) return;
    const dx = e.shiftKey && !e.deltaX ? e.deltaY : e.deltaX;
    const dy = e.shiftKey && !e.deltaX ? 0 : e.deltaY;
    if (Math.abs(dx) < 1 || Math.abs(dx) < Math.abs(dy) * 0.4) return; // vertical pur: deixa que es mogui la pàgina
    e.preventDefault();
    x += dx * (e.deltaMode === 1 ? 32 : 1);
  }, { passive: false });

  const tick = (t) => {
    const tr = track();
    if (tr && !document.hidden) {
      const dt = Math.min(64, t - (last || t));
      if (!drag) {
        x += v * dt;
        v += (V0 - v) * (1 - Math.exp(-dt / 700)); // l'impuls s'esmorteeix i torna a la velocitat i sentit d'abans
      }
      wrap();
      tr.style.transform = `translate3d(${-x.toFixed(2)}px,0,0)`;
    }
    last = t;
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}

/* mini menú flotant per tornar a l'inici i saltar a altres dies */
function minimenu() {
  if (document.getElementById('mm')) return;
  const el = document.createElement('div');
  el.id = 'mm';
  el.innerHTML = `<div class="mm-sheet" role="menu" hidden>
      <a class="mm-item home" href="/" role="menuitem">${svg('<path d="M3 11l9-8 9 8M5 10v10h5v-6h4v6h5V10"/>')}<span>Inici<small>Tots els dies</small></span></a>
      <div class="mm-days" id="mmDays"></div>
      <button class="mm-item" id="mmShare" role="menuitem">${svg('<path d="M12 3v12M8 7l4-4 4 4M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7"/>')}<span>Compartir<small>Envia l’enllaç d’aquest dia</small></span></button>
      <a class="mm-item ig" href="https://www.instagram.com/growthpr_/" target="_blank" rel="noopener" role="menuitem">
        <svg viewBox="0 0 24 24" aria-hidden="true"><defs><radialGradient id="igg" cx=".3" cy="1.05" r="1.2"><stop offset="0" stop-color="#fdf497"/><stop offset=".08" stop-color="#fdf497"/><stop offset=".45" stop-color="#fd5949"/><stop offset=".6" stop-color="#d6249f"/><stop offset=".9" stop-color="#285aeb"/></radialGradient></defs>
          <rect x="2" y="2" width="20" height="20" rx="6" fill="url(#igg)"/><circle cx="12" cy="12" r="4.4" fill="none" stroke="#fff" stroke-width="1.9"/><circle cx="17.4" cy="6.6" r="1.25" fill="#fff"/></svg>
        <span>Instagram<small>@growthpr_</small></span></a>
    </div>
    <button class="mm-fab" aria-label="Menú" aria-expanded="false"><i></i><i></i><i></i></button>`;
  document.body.appendChild(el);
  const sheet = el.querySelector('.mm-sheet');
  const fab = el.querySelector('.mm-fab');
  const set = (open) => { sheet.hidden = !open; el.classList.toggle('open', open); fab.setAttribute('aria-expanded', open); };
  fab.addEventListener('click', () => { set(sheet.hidden); navigator.vibrate?.(8); });
  document.addEventListener('click', (e) => { if (!el.contains(e.target)) set(false); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') set(false); });
  el.querySelector('#mmShare').addEventListener('click', () => { document.getElementById('share')?.click(); set(false); });
  getJson('/api/tournaments').then(({ tournaments }) => {
    const others = tournaments.filter((t) => t.slug !== slug).sort((a, b) => a.date.localeCompare(b.date));
    el.querySelector('#mmDays').innerHTML = others.map((t) => {
      const d = new Date(`${t.date}T12:00:00`);
      const lab = `<b>${d.getDate()}</b><span>${esc(t.category || t.name)}<small>${t.soon ? 'Pròximament' : t.live ? 'En directe' : t.finished ? 'Finalitzat' : esc(fmtDate(t.date))}</small></span>`;
      return t.soon ? `<div class="mm-item day off">${lab}</div>` : `<a class="mm-item day" href="/?t=${encodeURIComponent(t.slug)}" role="menuitem">${lab}</a>`;
    }).join('');
  }).catch(() => {});
}

function sponsorBand() {
  const items = SPONSORS.map(([n, k]) => `<li title="${esc(n)}">${sponsorImg(k, n)}</li>`).join('');
  return `<section class="spons" aria-label="Patrocinadors"><h2 class="sec">Amb el suport de</h2>
    <div class="spons-roll"><ul class="spons-track">${items}${items.replace(/<li /g, '<li aria-hidden="true" ')}</ul></div></section>`;
}

const ICON = { arrow: svg('<path d="M5 12h14M13 6l6 6-6 6"/>') };

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const fmtDate = (d) => cap(new Date(`${d}T12:00:00`).toLocaleDateString('ca-ES', { weekday: 'long', day: 'numeric', month: 'long' }));
const todayStr = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Madrid' });

let offset = 0; // servidor - client
let lastFetch = 0;
let T = null;
let tab = 'matches';
let medal = 'gold';
let animate = true;
let fFld = ''; // filtre per camp
let fGrp = ''; // filtre per grup ('A', 'B'… o 'ko')
let fav = slug ? localStorage.getItem(`gp_fav_${slug}`) || '' : '';
let prev = null; // marcadors anteriors per detectar gols
const bumps = new Set();

function toast(msg) {
  const el = document.createElement('div');
  el.className = 'toast';
  el.textContent = msg;
  document.body.appendChild(el);
  setTimeout(() => el.remove(), 2000);
}

async function getJson(url) {
  const r = await fetch(url, { headers: { accept: 'application/json' } });
  if (!r.ok) throw new Error(r.status);
  const d = await r.json();
  offset = d.now - Date.now();
  lastFetch = Date.now();
  return d;
}

function setTicker(text) {
  $ticker.innerHTML = `<div>${(esc(text) + ' &nbsp;✦&nbsp; ').repeat(12)}</div>`;
}

function setShare() {
  document.getElementById('share').onclick = async () => {
    const data = { title: 'Growth Project', text: 'Resultats i classificació en directe', url: location.href };
    try {
      if (navigator.share) await navigator.share(data);
      else { await navigator.clipboard.writeText(location.href); toast('Enllaç copiat'); }
    } catch { /* cancel·lat */ }
  };
}

/* ================= llista de dies ================= */
async function showList() {
  $tabs.hidden = true;
  $head.innerHTML = `<h1><span>Growth</span><span class="o">Project</span></h1><p class="sub">Resultats i classificació en directe. Tria el dia.</p>`;
  setTicker('Resultats en directe  ✦  Classificació  ✦  Quadre Or i Plata  ✦  Normativa');
  $app.innerHTML = '<div class="skel"></div><div class="skel"></div>';
  let first = true;
  let lastHtml = '';
  const load = async () => {
    try {
      const { tournaments } = await getJson('/api/tournaments');
      if (!tournaments.length) {
        $app.innerHTML = '<p class="empty">Encara no hi ha cap torneig publicat.</p>';
        return;
      }
      const today = todayStr();
      const byDate = (x, y) => (y.date === today) - (x.date === today) || x.date.localeCompare(y.date);
      const upcoming = tournaments.filter((t) => t.live || !t.finished).sort(byDate);
      const done = tournaments.filter((t) => !t.live && t.finished).sort((x, y) => y.date.localeCompare(x.date));
      let k = 0;
      const ticket = (t) => {
        const d = new Date(`${t.date}T12:00:00`);
        const fin = !t.live && t.finished;
        if (t.soon && !t.live && !fin) {
          return `<div class="ticket soon ${first ? 'reveal' : ''}" style="--i:${k++}" aria-disabled="true">
            <div class="d"><b>${d.getDate()}</b><span>${d.toLocaleDateString('ca-ES', { month: 'short' }).replace('.', '')}</span></div>
            <div class="i"><div><span class="pill inv">Pròximament</span></div><b>${esc(t.category || t.name)}</b><small>${esc(fmtDate(t.date))}</small><small>Aviat hi trobaràs equips, partits i classificació</small></div>
            <div class="go soon-ic">${svg('<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>')}</div>
          </div>`;
        }
        const pill = t.live
          ? '<span class="pill inv live"><i class="dot"></i>En directe</span>'
          : t.date === today ? '<span class="pill inv">Avui</span>' : '';
        const c = t.champions || {};
        const trophy = fin && (c.gold || c.silver)
          ? `<div class="won">${c.gold ? `<span><i class="medal gold"></i>${esc(c.gold)}</span>` : ''}${c.silver ? `<span><i class="medal silver"></i>${esc(c.silver)}</span>` : ''}</div>`
          : '';
        return `<a class="ticket ${fin ? 'done' : ''} ${first ? 'reveal' : ''}" style="--i:${k++}" href="/?t=${encodeURIComponent(t.slug)}">
          <div class="d"><b>${d.getDate()}</b><span>${d.toLocaleDateString('ca-ES', { month: 'short' }).replace('.', '')}</span></div>
          <div class="i">${pill ? `<div>${pill}</div>` : ''}<b>${esc(t.category || t.name)}</b><small>${esc(fmtDate(t.date))}</small>${t.venue ? `<small>${esc(t.venue)}</small>` : ''}${trophy}</div>
          ${fin ? '<div class="stamp"><span>Fet</span><small>Finalitzat</small></div>' : `<div class="go">${ICON.arrow}</div>`}
        </a>`;
      };
      const html =
        sponsorBand() + (upcoming.length ? '<h2 class="sec">Propers dies</h2>' + upcoming.map(ticket).join('') : '') +
        (done.length ? '<h2 class="sec">Ja s’ha jugat</h2>' + done.map(ticket).join('') : '');
      if (html.replace(/ reveal/g, '') !== lastHtml) { $app.innerHTML = html; lastHtml = html.replace(/ reveal/g, ''); startSpons(); }
      first = false;
    } catch {
      if (first) $app.innerHTML = '<p class="empty">No s’ha pogut carregar.<br>Comprova la connexió i torna-ho a provar.</p>';
    }
  };
  await load();
  setInterval(() => !document.hidden && load(), 60000);
}

/* ================= torneig ================= */
const stageShort = { 'silver-group': 'Fase de grup', 'silver-qf': 'Quarts', 'gold-qf': 'Quarts', 'silver-semi': 'Semifinal', 'gold-semi': 'Semifinal', 'silver-3rd': '3r-4t lloc', 'gold-3rd': '3r-4t lloc', 'silver-final': 'Final', 'gold-final': 'Final' };

function stagePill(m) {
  if (m.stage === 'group') return `<span class="pill">${T.format === 'league8' ? 'Lligueta' : 'Grup ' + m.group}</span>`;
  const medalKey = STAGES[m.stage].medal;
  return `<span class="pill"><span class="medal ${medalKey}"></span>${medalKey === 'gold' ? 'Or' : 'Plata'} · ${stageShort[m.stage]}</span>`;
}

function card(m, i = 0) {
  const a = animate ? `reveal" style="--i:${Math.min(i, 9)}` : '';
  if (m.stage === 'awards') return `<div class="mc award ${a}">🏆 ${m.start} · Entrega de premis</div>`;
  const live = m.status === 'live';
  const fin = m.status === 'finished';
  const pend = m.status === 'pending';
  const homeWin = fin && (m.hs > m.as || (m.hs === m.as && m.ps && m.ps.h > m.ps.a));
  const awayWin = fin && (m.as > m.hs || (m.hs === m.as && m.ps && m.ps.a > m.ps.h));
  const isFav = fav && (m.homeTeam.id === fav || m.awayTeam.id === fav);
  const row = (side) => {
    const x = side === 'h' ? m.homeTeam : m.awayTeam;
    const lose = fin && (side === 'h' ? awayWin : homeWin);
    const score = side === 'h' ? m.hs : m.as;
    const pen = m.ps ? `<small>(${side === 'h' ? m.ps.h : m.ps.a})</small>` : '';
    const sc = pend
      ? '<span class="sc dash">–</span>'
      : `<span class="sc"><span data-sc="${m.id}:${side}" class="${bumps.has(`${m.id}:${side}`) ? 'bump' : ''}">${score}</span>${pen}</span>`;
    return `<div class="row2"><div class="nm ${x.id ? '' : 'tbd'} ${lose ? 'lose' : ''}">${x.id && x.id === fav ? '<span class="star">★</span>' : ''}${esc(x.name)}</div>${sc}</div>`;
  };
  const status = live
    ? `<span class="pill inv live"><i class="dot"></i>En joc</span><span class="clock" data-clock="${m.id}"></span>`
    : fin ? '<span>Acabat</span>' : '';
  const ko = STAGES[m.stage].medal ? `k-${STAGES[m.stage].medal}` : '';
  return `<div class="mc ${ko} ${live ? 'live' : ''} ${fin ? 'done' : ''} ${isFav && !live ? 'fav' : ''} ${a}">
    ${live
      ? `<div class="top lt"><div class="l">${status}</div><div class="l"><span class="when">${m.start}</span>${stagePill(m)}</div></div>`
      : `<div class="top"><div class="l"><span class="when">${m.start}</span>${stagePill(m)}</div><div class="l">${status}</div></div>`}
    ${row('h')}${row('a')}
    ${m.field ? `<div class="fld">${FIELD_LOGO[m.field] ? `<span class="fld-logo">${sponsorImg(FIELD_LOGO[m.field], m.field)}</span>` : ''}<span>${esc(m.field)}</span></div>` : ''}
  </div>`;
}

function champions(only) {
  return ['gold', 'silver']
    .filter((k) => !only || only === k)
    .map((k) => {
      const f = T.matches.find((m) => m.stage === `${k}-final`);
      const wl = f && winnerLoser(T, f);
      const pt = !f && k === 'silver' ? plataTable(T) : null;
      const win = wl ? wl.winner : pt && pt.done ? pt.rows[0] : null;
      if (!win) return '';
      return `<div class="champ ${k} ${animate ? 'reveal' : ''}"><div class="t">🏆</div><small>Campions ${k === 'gold' ? 'd’Or' : 'de Plata'}</small><b>${esc(win.name)}</b></div>`;
    })
    .join('');
}

function viewMatches() {
  const all = T.matches.map((m) => matchView(T, m));
  const fields = [...new Set(T.matches.map((m) => m.field).filter(Boolean))];
  const grps = groupsOf(T).filter((g) => T.teams.some((x) => x.group === g));
  const hasKo = T.matches.some((m) => STAGES[m.stage].ko);
  if (fFld && !fields.includes(fFld)) fFld = '';
  if (fGrp && fGrp !== 'ko' && !grps.includes(fGrp)) fGrp = '';
  const views = all.filter((m) => (!fFld || m.field === fFld) && (!fGrp || (fGrp === 'ko' ? STAGES[m.stage].ko : m.stage === 'group' && m.group === fGrp)));
  const grpLabel = (g) => (T.format === 'league8' ? 'Fase de grups' : `Grup ${g}`);
  const chipRow = (attr, cur, opts) => `<div class="chipbar">${[['', 'Tots'], ...opts].map(([v, l]) => `<button class="cb ${cur === v ? 'on' : ''}" ${attr}="${esc(v)}">${esc(l)}</button>`).join('')}</div>`;
  const filters = (fields.length > 1 ? `<h2 class="sec">Camp</h2>${chipRow('data-ff', fFld, fields.map((f) => [f, f.replace(/^Camp (Subministres Industrials )?/, '')]))}` : '') +
    (grps.length + (hasKo ? 1 : 0) > 1 ? `<h2 class="sec">Grup</h2>${chipRow('data-fg', fGrp, [...grps.map((g) => [g, grpLabel(g)]), ...(hasKo ? [['ko', 'Eliminatòries']] : [])])}` : '');
  const live = views.filter((m) => m.status === 'live');
  const next = views.find((m) => m.status === 'pending' && m.stage !== 'awards');
  const involves = (m) => m.homeTeam?.id === fav || m.awayTeam?.id === fav;
  const list = (fav ? views.filter(involves) : views).filter((m) => m.stage !== 'awards' || (!fFld && !fGrp));

  const chips = [`<button class="cb ${fav ? '' : 'on'}" data-team="">Tots</button>`]
    .concat(T.teams.map((x) => `<button class="cb ${x.id === fav ? 'on' : ''}" data-pick="${x.id}">${esc(x.name)}</button>`))
    .join('');

  let followBox = '';
  if (fav) {
    const mine = views.find((m) => involves(m) && m.status !== 'finished');
    const name = T.teams.find((x) => x.id === fav).name;
    let txt = 'Ja ha acabat el seu torneig.';
    if (mine) {
      const opp = mine.homeTeam.id === fav ? mine.awayTeam : mine.homeTeam;
      txt = mine.status === 'live' ? `Juga ara contra ${esc(opp.name)}` : `Proper partit a les ${mine.start} contra ${esc(opp.name)}`;
    }
    followBox = `<div class="follow"><div><b>${esc(name)}</b><span>${txt}</span></div><button class="x" data-team="" aria-label="Deixar de seguir">${svg('<path d="M6 6l12 12M18 6L6 18"/>')}</button></div>`;
  }

  const groups = list.filter((m) => m.stage === 'group');
  const ko = list.filter((m) => m.stage !== 'group');
  let n = 0;
  const section = (title, arr) => (arr.length ? `<h2 class="sec">${title}</h2>${arr.map((m) => card(m, n++)).join('')}` : '');

  return `${champions()}
    ${live.length ? `<h2 class="sec">Ara mateix</h2>${live.map((m) => card(m, n++)).join('')}` : next ? `<h2 class="sec">Següent partit</h2>${card(next, n++)}` : ''}
    ${filters}
    <h2 class="sec">Segueix el teu equip</h2>
    <div class="chipbar">${chips}</div>${followBox}
    ${section('Fase de grups', groups)}${section('Eliminatòries', ko)}
    ${list.length ? '' : '<p class="empty">Cap partit amb aquest filtre.</p>'}`;
}

function tableHtml(g, idx) {
  const rows = standings(T, g);
  const lg = T.format === 'league8';
  const goldN = lg ? 4 : T.format === 'triangular' ? 4 : 2;
  return `<div class="tbl ${animate ? 'reveal' : ''}" style="--i:${idx}"><h3>${lg ? 'Classificació general' : 'Grup ' + g}</h3>
    <table><thead><tr><th>Equip</th><th>PJ</th><th>G</th><th>E</th><th>P</th><th>GF</th><th>GC</th><th>DG</th><th>Pts</th></tr></thead><tbody>
    ${rows
      .map(
        (r, i) => `<tr class="tr ${r.id === fav ? 'me' : ''} ${i === goldN - 1 ? 'cut' : ''}" data-pick="${r.id}"><td class="name"><div><span class="pos ${i < goldN ? 'gold' : T.format === 'bestthirds' && i === 2 ? 'third' : 'silver'}">${i + 1}</span>${esc(r.name)}</div></td>
        <td>${r.pj}</td><td>${r.g}</td><td>${r.e}</td><td>${r.p}</td><td>${r.gf}</td><td>${r.gc}</td><td>${r.dg > 0 ? '+' : ''}${r.dg}</td><td class="pts">${r.pts}</td></tr>`,
      )
      .join('')}
    </tbody></table></div>`;
}

const miniTable = (title, rows, opts = {}) => `<div class="tbl ${animate ? 'reveal' : ''}"><h3>${title}</h3>
    <table><thead><tr><th>Equip</th>${opts.group ? '<th>Gr</th>' : ''}<th>PJ</th><th>G</th><th>E</th><th>P</th><th>GF</th><th>GC</th><th>DG</th><th>Pts</th></tr></thead><tbody>
    ${rows
      .map(
        (r, i) => `<tr class="tr ${r.id === fav ? 'me' : ''} ${opts.cut === i + 1 ? 'cut' : ''}" data-pick="${r.id}"><td class="name"><div><span class="pos ${opts.cut && i >= opts.cut ? 'silver' : opts.cut ? 'gold' : ''}">${i + 1}</span>${esc(r.name)}</div></td>${opts.group ? `<td>${r.group}</td>` : ''}
        <td>${r.pj}</td><td>${r.g}</td><td>${r.e}</td><td>${r.p}</td><td>${r.gf}</td><td>${r.gc}</td><td>${r.dg > 0 ? '+' : ''}${r.dg}</td><td class="pts">${r.pts}</td></tr>`,
      )
      .join('')}
    </tbody></table></div>`;

function thirdsHtml() {
  if (T.format !== 'bestthirds') return '';
  const { rows, done } = thirdsTable(T);
  if (!rows.length) return '';
  return `<h2 class="sec" id="thirds">Millors tercers</h2>
    ${miniTable('Classificació dels tercers', rows, { group: true, cut: 2 })}
    <div class="legend"><span><i></i>Els 2 millors passen als quarts d’Or</span><span><i class="s"></i>El pitjor juga la fase de Plata</span></div>
    <details class="how"><summary>Com es calcula?</summary>
      <ol>
        <li>Agafem l’equip que ha quedat <b>3r</b> de cada grup.</li>
        <li>Es compten només <b>3 partits</b> de cadascun, perquè els grups no tenen els mateixos equips. Al grup de 5, el partit del 3r contra el 5è <b>no compta</b>.</li>
        <li>S’ordenen per punts, després diferència de gols, gols a favor i gols en contra.</li>
        <li>Els <b>2 primers</b> jugaran els quarts d’Or. El <b>3r</b> jugarà la fase de Plata.</li>
      </ol>
      <p class="hint" style="margin:0 0 6px">${done ? 'Classificació definitiva.' : 'Provisional fins que acabin tots els grups.'}</p>
      <button class="btn-link" data-gotab="rules">Veure la normativa completa →</button>
    </details>`;
}

function viewTable() {
  const nxt = T.format === 'groups4' || T.format === 'bestthirds' || T.format === 'triangular' ? 'quarts' : 'semifinals';
  const th = thirdsHtml();
  const left = `<h2 class="sec">Classificació</h2>${groupsOf(T).filter((g) => T.teams.some((x) => x.group === g)).map((g, i) => tableHtml(g, i)).join('')}
    <div class="legend"><span><i></i>Passen a ${nxt} d’Or</span><span><i class="s"></i>${T.format === 'bestthirds' || T.format === 'triangular' ? 'Fase de Plata' : `Passen a ${nxt} de Plata`}</span></div>`;
  const jump = th ? '<a class="jump" href="#thirds" data-jump>Millors tercers · veure la taula <span>↓</span></a>' : '';
  return `${th ? `<div class="tgrid"><div>${jump}${left}</div><aside class="tside">${th}</aside></div>` : left}
    <p class="hint">Toca un equip per veure només els seus partits.<br>Desempat: enfrontament directe, diferència de gols, gols a favor i gols en contra.</p>`;
}

function viewRules() {
  const bt = T.format === 'bestthirds';
  const tri = T.format === 'triangular';
  const card = (title, body, id) => `<div class="card-r"${id ? ` id="${id}"` : ''}><h3>${title}</h3>${body}</div>`;
  const ul = (items) => `<ul>${items.map((x) => `<li>${x}</li>`).join('')}</ul>`;
  const thirds = `<p><b>Classificació dels millors tercers.</b> Per determinar quins dos equips tercers passen a la fase d’Or, es compararan els resultats dels equips de tots els grups.</p>
      <p>Com que hi ha grups amb un nombre diferent d’equips, en el grup de 5 equips no es tindrà en compte el resultat del partit del tercer classificat contra el cinquè classificat. D’aquesta manera, tots els tercers es compararan tenint en compte els mateixos partits (3).</p>
      <div class="ex"><b>Exemple.</b> Al grup A (5 equips) el 3r juga 4 partits, però només en compten 3: els que juga contra el 1r, el 2n i el 4t. Als grups B i C (4 equips) compten els 3 partits. S’ordenen per punts, diferència de gols, gols a favor i gols en contra.</div>
      <button class="btn-link" data-gotab="table">Veure la taula dels tercers →</button>`;
  const day = bt
    ? 'Benjamí: 3 grups (A de 5 equips, B i C de 4). Els 2 primers de cada grup i els 2 millors tercers juguen els quarts d’Or, amb semifinals i final. La resta d’equips (el pitjor tercer, els quarts i el cinquè) juguen la fase de Plata en lligueta.'
    : tri
      ? 'Aleví: 2 grups (A de 6 equips, B de 5). Els 4 primers de cada grup juguen els quarts d’Or. Els 5è i 6è juguen un triangular de Plata i una final.'
      : '';
  return `<h2 class="sec">Normativa</h2><div class="rules ${animate ? 'reveal' : ''}">
    <p class="hint" style="margin:0 0 12px">Normativa del torneig 3x3 de Nadal.</p>
    ${card('Format de joc', ul(['Partits de 3 contra 3, amb equips formats per mínim 4 jugadors/es i màxim 5.', 'Futbol sala adaptat: amb saques de banda, córners i servei amb el peu.', 'Es juga amb porteries d’hoquei i una zona delimitada davant de cada porteria (l’àrea).']))}
    ${card('Regla de l’àrea', ul(['Només els/les atacants poden estar dins de l’àrea en cada moment.', 'Els/les defensors/es poden trepitjar lleugerament l’àrea si no interfereixen en la jugada.', 'Mentre els/les defensors/es tinguin el control de la pilota, poden passar per dins de la seva pròpia àrea.']))}
    ${card('Penals', ul(['El penal es llençarà des del mig del camp.', 'Cap jugador pot intervenir ni tapar la porteria.']))}
    ${card('Durada dels partits', ul(['Cada partit dura 10 minuts de temps corrent.', 'L’àrbitre podrà afegir fins a 1 minut si es perd molt temps de joc.']))}
    ${card('Canvis', ul(['Canvis il·limitats, però sempre s’han de fer des del mig del camp.', 'Només hi pot haver 3 jugadors de cada equip al camp en tot moment.']))}
    ${card('Sistema de competició', ul(['2 grups de 4 equips i 1 grup de 5 equips.', 'Els 2 primers de cada grup passen a semifinals d’Or.', 'Els 2 segons de cada grup juguen les semifinals de Plata.', 'Les semifinals i la final es disputen a partit únic.']) + (day ? `<div class="ex"><b>En aquest dia.</b> ${day}</div>` : ''))}
    ${card('Millors tercers', thirds, 'rules-thirds')}
    ${card('Empats', ul(['Fase de grups: el resultat pot acabar en empat.', 'Semifinals i final: en cas d’empat, es decidirà amb una ronda de 3 penals (mateixa normativa que durant el partit).']))}
    ${card('Faltes', ul(['Les faltes es xuten des del punt on s’han comès.', 'No hi ha targetes ni faltes acumulatives. Tot i això, l’àrbitre pot expulsar un jugador per actitud antiesportiva o deixar l’equip amb un jugador menys durant 1 minut o fins que rebi un gol.']))}
    ${card('Material i equipament', ul(['Es juga en una pista coberta; per tant, cal portar calçat esportiu de sola llisa (sense tacs).', 'Cada equip ha de portar la seva pròpia equipació o samarretes del mateix color.']))}
    ${card('Altres aspectes', ul(['El sorteig inicial es farà amb un pedra, paper, tisores al centre del camp.', 'L’organització es reserva el dret d’admissió i de modificar la normativa si ho considera necessari.', 'Es demana respecte i joc net a tots els participants, entrenadors i espectadors.']))}
  </div>`;
}

function viewBracket() {
  const pick = (suffix) => T.matches.filter((m) => m.stage === `${medal}-${suffix}`).map((m) => matchView(T, m));
  let n = 0;
  const cards = (arr) => arr.map((m) => card(m, n++)).join('');
  const pt = medal === 'silver' ? plataTable(T) : null;
  const plataBlock = medal === 'silver' && pick('group').length
    ? `<h2 class="sec">Fase de Plata</h2>${pt ? miniTable('Classificació de Plata', pt.rows) : '<p class="hint">Es coneixerà quan acabi la fase de grups.</p>'}${cards(pick('group'))}`
    : '';
  return `<h2 class="sec">Quadre</h2>
    <div class="seg ${medal === 'silver' ? 'r' : ''}"><span class="thumb"></span>
      <button data-medal="gold" class="${medal === 'gold' ? 'on' : ''}"><i class="medal gold"></i>Or</button><button data-medal="silver" class="${medal === 'silver' ? 'on' : ''}"><i class="medal silver"></i>Plata</button></div>
    ${champions(medal)}
    ${plataBlock}
    ${pick('qf').length ? `<h2 class="sec">Quarts de final</h2>${cards(pick('qf'))}` : ''}
    ${pick('semi').length ? `<h2 class="sec">Semifinals</h2>${cards(pick('semi'))}` : ''}
    ${pick('final').length ? `<h2 class="sec">Final</h2><div class="finalwrap">${cards(pick('final'))}</div>` : ''}
    ${pick('3rd').length ? `<h2 class="sec">3r i 4t lloc</h2>${cards(pick('3rd'))}` : ''}
    <p class="hint">Eliminatòries a partit únic. En cas d’empat: 3 penals i, si cal, mort sobtada.</p>`;
}

function render() {
  if (!T) return;
  const nm = esc(T.name);
  $head.innerHTML = `<h1>${nm.replace(/(\dx\d)/i, '<span class="o">$1</span>')}</h1>
    <div class="chips">${T.category ? `<span class="chip solid">${esc(T.category)}</span>` : ''}<span class="chip">${esc(fmtDate(T.date))}</span>${T.venue ? `<span class="chip">${esc(T.venue)}</span>` : ''}${T.closed ? '<span class="chip solid">Finalitzat</span>' : ''}</div>`;
  $hero.classList.add('compact');
  const any = T.matches.some((m) => m.status === 'live');
  $tabs.querySelector('[data-tab=matches] .live-dot')?.remove();
  if (any) $tabs.querySelector('[data-tab=matches]').insertAdjacentHTML('beforeend', '<i class="live-dot"></i>');
  const y = window.scrollY;
  $app.innerHTML =
    (tab === 'matches' ? viewMatches() : tab === 'table' ? viewTable() : tab === 'rules' ? viewRules() : viewBracket()) +
    `<div class="updated"><span id="upd"></span> · <button id="refresh">Actualitzar</button> · <a href="/">Altres dies</a></div>`;
  window.scrollTo(0, y);
  animate = false;
  bumps.clear();
  tickClocks();
}

const $ballload = document.createElement('div');
$ballload.id = 'ballload';
$ballload.setAttribute('aria-hidden', 'true');
$ballload.innerHTML = '<div class="b"><svg viewBox="0 0 100 100" fill="none" stroke="currentColor" stroke-width="3" stroke-linejoin="round"><circle cx="50" cy="50" r="46" fill="#fff"/><path d="M50 30l19 14-7 22H38l-7-22z" fill="currentColor"/><path d="M50 30V6M69 44l24-8M62 66l14 20M38 66L24 86M31 44L7 36"/></svg><i class="sh"></i></div>';
document.body.appendChild($ballload);
let ballTimer;
/** Mostra la pilota botant al mig de la pantalla: mentre duri `p` (si n'hi ha) i com a mínim `min` ms. */
function bounceLogo(p, min = 600) {
  const t0 = Date.now();
  $ballload.classList.add('on');
  clearTimeout(ballTimer);
  const stop = () => { ballTimer = setTimeout(() => $ballload.classList.remove('on'), Math.max(0, min - (Date.now() - t0))); };
  if (p && p.finally) p.finally(stop); else stop();
}

function setTab(t) {
  tab = t;
  $tabs.querySelectorAll('button').forEach((x) => x.classList.toggle('on', x.dataset.tab === t));
  $ind.style.transform = `translateX(${['matches', 'table', 'bracket', 'rules'].indexOf(t) * 100}%)`;
}

function setFav(id) {
  fav = id;
  localStorage.setItem(`gp_fav_${slug}`, id);
  const wasTab = tab;
  if (tab !== 'matches') setTab('matches');
  animate = true;
  window.scrollTo(0, wasTab === 'matches' ? window.scrollY : 0);
  render();
}

$app.addEventListener('click', (e) => {
  const gt = e.target.closest('[data-gotab]');
  if (gt) { bounceLogo(); setTab(gt.dataset.gotab); window.scrollTo({ top: 0 }); animate = true; render(); return; }
  const jp = e.target.closest('[data-jump]');
  if (jp) { e.preventDefault(); document.getElementById('thirds')?.scrollIntoView({ behavior: 'smooth' }); return; }
  const ff = e.target.closest('[data-ff]');
  if (ff) { fFld = ff.dataset.ff; animate = false; render(); return; }
  const fg = e.target.closest('[data-fg]');
  if (fg) { fGrp = fg.dataset.fg; animate = false; render(); return; }
  const p = e.target.closest('[data-pick]');
  if (p) return setFav(p.dataset.pick === fav ? '' : p.dataset.pick);
  const t = e.target.closest('[data-team]');
  if (t) return setFav('');
  const m = e.target.closest('[data-medal]');
  if (m) { medal = m.dataset.medal; animate = true; render(); return; }
  if (e.target.closest('#refresh')) refresh(true);
});

function tickClocks() {
  if (!T) return;
  const now = Date.now() + offset;
  document.querySelectorAll('[data-clock]').forEach((el) => {
    const m = T.matches.find((x) => x.id === el.dataset.clock);
    if (!m) return;
    el.textContent = formatClock(Math.min(elapsedMs(m, now), 99 * 60000)) + (m.clock.running ? '' : ' ⏸');
  });
  const u = document.getElementById('upd');
  if (u) {
    const s = Math.max(0, Math.round((Date.now() - lastFetch) / 1000));
    u.textContent = s < 4 ? 'Actualitzat ara mateix' : `Actualitzat fa ${s} s`;
  }
}

/* avís de gol */
function detectGoals(next) {
  const snap = Object.fromEntries(next.matches.map((m) => [m.id, { hs: m.hs, as: m.as, st: m.status }]));
  if (prev) {
    for (const m of next.matches) {
      const p = prev[m.id];
      if (!p || m.status !== 'live' || p.st !== 'live') continue;
      const scored = m.hs > p.hs ? 'h' : m.as > p.as ? 'a' : null;
      if (!scored) continue;
      bumps.add(`${m.id}:${scored}`);
      const v = matchView(next, m);
      showGoal(scored === 'h' ? v.homeTeam.name : v.awayTeam.name, `${v.homeTeam.name} ${m.hs} - ${m.as} ${v.awayTeam.name}`);
    }
  }
  prev = snap;
}
function showGoal(who, line) {
  if (navigator.vibrate) navigator.vibrate(120);
  window.gpConfetti?.(innerWidth / 2, 110, 70);
  const el = document.createElement('div');
  el.className = 'goal';
  el.innerHTML = `<div class="g">GOL</div><div><b>${esc(who)}</b><small>${esc(line)}</small></div>`;
  document.body.appendChild(el);
  setTimeout(() => el.classList.add('out'), 3800);
  setTimeout(() => el.remove(), 4300);
}

async function refresh(manual = false) {
  try {
    const req = getJson(`/api/tournaments/${encodeURIComponent(slug)}${manual ? `?fresh=${Date.now()}` : ''}`);
    if (manual || !T) bounceLogo(req, 500);
    const { tournament } = await req;
    const changed = !T || tournament.updatedAt !== T.updatedAt;
    detectGoals(tournament);
    T = tournament;
    if (changed) render();
    else if (manual) toast('Tot al dia');
  } catch {
    if (!T) $app.innerHTML = '<p class="empty">No s’ha trobat aquest torneig.<br><a href="/">Veure tots els dies</a></p>';
    else if (manual) toast('Sense connexió');
  }
}

async function showTournament() {
  $tabs.hidden = false;
  $app.innerHTML = '<div class="skel"></div><div class="skel"></div><div class="skel"></div>';
  setTicker('Resultats en directe  ✦  Classificació  ✦  Quadre Or i Plata  ✦  Normativa');
  $tabs.addEventListener('click', (e) => {
    const b = e.target.closest('button[data-tab]');
    if (!b || b.dataset.tab === tab) return;
    bounceLogo();
    setTab(b.dataset.tab);
    window.scrollTo({ top: 0 });
    animate = true;
    render();
  });
  setTab('matches');
  await refresh();
  setInterval(tickClocks, 1000);
  // refresc adaptatiu: més ràpid només quan hi ha un partit en joc (així s'estalvien peticions)
  const loop = () => {
    const live = T && T.matches.some((m) => m.status === 'live');
    setTimeout(async () => {
      if (!document.hidden) await refresh();
      loop();
    }, live ? LIVE_MS : IDLE_MS);
  };
  loop();
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && Date.now() - lastFetch > 10000) refresh();
  });
}

setShare();
if (slug) { showTournament(); minimenu(); }
else showList();
