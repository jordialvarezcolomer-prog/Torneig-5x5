// Lògica compartida entre la web (navegador) i la funció de Netlify.
// Format: 2 grups de 4 equips, semifinals Or/Plata, 3r-4t lloc i finals (normativa Growth Project).

export const GROUPS = ['A', 'B'];

export const STAGES = {
  group: { label: 'Fase de grups', ko: false },
  'silver-semi': { label: 'Semifinal Plata', ko: true, medal: 'silver' },
  'gold-semi': { label: 'Semifinal Or', ko: true, medal: 'gold' },
  'silver-3rd': { label: '3r-4t lloc Plata', ko: true, medal: 'silver' },
  'gold-3rd': { label: '3r-4t lloc Or', ko: true, medal: 'gold' },
  'silver-final': { label: 'Final Plata', ko: true, medal: 'silver' },
  'gold-final': { label: 'Final Or', ko: true, medal: 'gold' },
  awards: { label: 'Entrega de premis', ko: false },
};

const pad = (n) => String(n).padStart(2, '0');
export const toMin = (s) => {
  const [h, m] = String(s).split(':').map(Number);
  return h * 60 + m;
};
export const fromMin = (m) => `${pad(Math.floor(m / 60) % 24)}:${pad(m % 60)}`;

export function slugify(s) {
  return String(s)
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
}

const ORD = { 1: '1r', 2: '2n', 3: '3r', 4: '4t' };

/** Crea un torneig complet (calendari inclòs) a partir dels noms dels equips. */
export function buildTournament(o) {
  const slotMin = Number(o.slotMinutes) || 15;
  const names = { A: o.groupA, B: o.groupB };
  const teams = [];
  for (const g of GROUPS) {
    names[g].forEach((n, i) => teams.push({ id: `${g.toLowerCase()}${i + 1}`, name: String(n).trim(), group: g }));
  }
  const matches = [];
  let cursor = toMin(o.startTime || '15:00');
  let n = 0;
  const add = (stage, extra) => {
    n += 1;
    const dur = stage === 'awards' ? slotMin : slotMin;
    const m = {
      id: `m${n}`,
      stage,
      start: fromMin(cursor),
      end: fromMin(cursor + dur),
      status: 'pending',
      hs: 0,
      as: 0,
      ps: null,
      clock: { running: false, startedAt: 0, elapsed: 0 },
      ...extra,
    };
    cursor += dur;
    matches.push(m);
    return m;
  };
  const rounds = [
    [[1, 2], [3, 4]],
    [[1, 3], [2, 4]],
    [[1, 4], [2, 3]],
  ];
  for (const round of rounds) {
    for (const [a, b] of round) {
      for (const g of GROUPS) {
        add('group', { group: g, home: { team: `${g.toLowerCase()}${a}` }, away: { team: `${g.toLowerCase()}${b}` } });
      }
    }
  }
  const ss1 = add('silver-semi', { short: 'SF Plata 1', home: { group: 'A', pos: 3 }, away: { group: 'B', pos: 4 } });
  const ss2 = add('silver-semi', { short: 'SF Plata 2', home: { group: 'A', pos: 4 }, away: { group: 'B', pos: 3 } });
  const gs1 = add('gold-semi', { short: 'SF Or 1', home: { group: 'A', pos: 1 }, away: { group: 'B', pos: 2 } });
  const gs2 = add('gold-semi', { short: 'SF Or 2', home: { group: 'A', pos: 2 }, away: { group: 'B', pos: 1 } });
  add('silver-3rd', { short: '3r-4t Plata', home: { lose: ss1.id }, away: { lose: ss2.id } });
  add('gold-3rd', { short: '3r-4t Or', home: { lose: gs1.id }, away: { lose: gs2.id } });
  add('silver-final', { short: 'Final Plata', home: { win: ss1.id }, away: { win: ss2.id } });
  add('gold-final', { short: 'Final Or', home: { win: gs1.id }, away: { win: gs2.id } });
  add('awards', {});

  return {
    slug: o.slug || slugify(`${o.date}-${o.category || ''}`),
    name: o.name,
    category: o.category || '',
    date: o.date,
    venue: o.venue || '',
    teams,
    matches,
    updatedAt: 0,
  };
}

// ---------- Classificació ----------

const groupMatches = (t, g) => t.matches.filter((m) => m.stage === 'group' && m.group === g);

export function groupDone(t, g) {
  const ms = groupMatches(t, g);
  return ms.length > 0 && ms.every((m) => m.status === 'finished');
}

function emptyRow(team) {
  return { id: team.id, name: team.name, pj: 0, g: 0, e: 0, p: 0, gf: 0, gc: 0, dg: 0, pts: 0 };
}

function tally(rows, matches) {
  for (const m of matches) {
    if (m.status !== 'finished') continue;
    const h = rows[m.home.team];
    const a = rows[m.away.team];
    if (!h || !a) continue;
    h.pj++; a.pj++;
    h.gf += m.hs; h.gc += m.as;
    a.gf += m.as; a.gc += m.hs;
    if (m.hs > m.as) { h.g++; a.p++; h.pts += 3; }
    else if (m.hs < m.as) { a.g++; h.p++; a.pts += 3; }
    else { h.e++; a.e++; h.pts++; a.pts++; }
  }
  for (const r of Object.values(rows)) r.dg = r.gf - r.gc;
}

/**
 * Classificació d'un grup.
 * Desempat (normativa): 1) enfrontament directe, 2) diferència de gols, 3) gols a favor, 4) gols en contra.
 */
export function standings(t, g) {
  const teams = t.teams.filter((x) => x.group === g);
  const ms = groupMatches(t, g);
  const rows = Object.fromEntries(teams.map((x) => [x.id, emptyRow(x)]));
  tally(rows, ms);

  const order = Object.fromEntries(teams.map((x, i) => [x.id, i]));
  const list = Object.values(rows).sort((a, b) => b.pts - a.pts || order[a.id] - order[b.id]);
  const out = [];
  for (let i = 0; i < list.length; ) {
    let j = i;
    while (j < list.length && list[j].pts === list[i].pts) j++;
    const cluster = list.slice(i, j);
    if (cluster.length > 1) {
      const ids = new Set(cluster.map((r) => r.id));
      const h2h = Object.fromEntries(cluster.map((r) => [r.id, { ...emptyRow(r) }]));
      tally(h2h, ms.filter((m) => ids.has(m.home.team) && ids.has(m.away.team)));
      cluster.sort(
        (a, b) =>
          h2h[b.id].pts - h2h[a.id].pts ||
          b.dg - a.dg ||
          b.gf - a.gf ||
          a.gc - b.gc ||
          order[a.id] - order[b.id],
      );
    }
    out.push(...cluster);
    i = j;
  }
  return out;
}

// ---------- Resolució d'enfrontaments (eliminatòries) ----------

const teamById = (t, id) => t.teams.find((x) => x.id === id);

export function winnerLoser(t, m) {
  if (!m || m.status !== 'finished') return null;
  const h = resolveSlot(t, m.home);
  const a = resolveSlot(t, m.away);
  if (!h.id || !a.id) return null;
  let homeWins;
  if (m.hs !== m.as) homeWins = m.hs > m.as;
  else if (m.ps && m.ps.h !== m.ps.a) homeWins = m.ps.h > m.ps.a;
  else return null;
  return homeWins ? { winner: h, loser: a } : { winner: a, loser: h };
}

/** Retorna {id, name}. Si encara no es coneix l'equip, id=null i name és una etiqueta ("1r grup A"). */
export function resolveSlot(t, slot) {
  if (!slot) return { id: null, name: '' };
  if (slot.team) {
    const tm = teamById(t, slot.team);
    return { id: tm.id, name: tm.name };
  }
  if (slot.group) {
    if (groupDone(t, slot.group)) {
      const row = standings(t, slot.group)[slot.pos - 1];
      return { id: row.id, name: row.name };
    }
    return { id: null, name: `${ORD[slot.pos]} grup ${slot.group}` };
  }
  const refId = slot.win || slot.lose;
  const ref = t.matches.find((x) => x.id === refId);
  const wl = winnerLoser(t, ref);
  if (wl) return slot.win ? wl.winner : wl.loser;
  return { id: null, name: `${slot.win ? 'Guanyador' : 'Perdedor'} ${ref ? ref.short : ''}`.trim() };
}

export function matchView(t, m) {
  if (m.stage === 'awards') return { ...m, homeTeam: null, awayTeam: null };
  return { ...m, homeTeam: resolveSlot(t, m.home), awayTeam: resolveSlot(t, m.away) };
}

// ---------- Cronòmetre i accions d'admin ----------

export const elapsedMs = (m, now) => (m.clock.elapsed || 0) + (m.clock.running ? Math.max(0, now - m.clock.startedAt) : 0);

export function formatClock(ms) {
  const s = Math.floor(ms / 1000);
  return `${pad(Math.floor(s / 60))}:${pad(s % 60)}`;
}

const clampGoals = (v) => Math.max(0, Math.min(99, Math.trunc(Number(v)) || 0));

/** Aplica una acció d'admin a un partit (muta `m`). Retorna un text d'error o null. */
export function applyAction(m, body, now = Date.now()) {
  if (m.stage === 'awards') return 'Aquest element no és un partit';
  const c = m.clock;
  const pause = () => {
    if (c.running) { c.elapsed = elapsedMs(m, now); c.running = false; }
  };
  switch (body.action) {
    case 'start':
      m.status = 'live';
      m.clock = { running: true, startedAt: now, elapsed: 0 };
      break;
    case 'pause':
      pause();
      break;
    case 'resume':
      if (m.status !== 'live') return 'El partit no està en joc';
      if (!c.running) { c.running = true; c.startedAt = now; }
      break;
    case 'finish':
      pause();
      m.status = 'finished';
      break;
    case 'reopen':
      m.status = 'live';
      c.running = false;
      break;
    case 'result':
      pause();
      m.status = 'finished';
      break;
    case 'reset':
      m.status = 'pending';
      m.hs = 0; m.as = 0; m.ps = null;
      m.clock = { running: false, startedAt: 0, elapsed: 0 };
      break;
    case 'score':
      if (body.hs !== undefined) m.hs = clampGoals(body.hs);
      if (body.as !== undefined) m.as = clampGoals(body.as);
      if (body.ps !== undefined) {
        m.ps = body.ps ? { h: clampGoals(body.ps.h), a: clampGoals(body.ps.a) } : null;
      }
      break;
    default:
      return 'Acció desconeguda';
  }
  return null;
}

export function summary(t) {
  return {
    slug: t.slug,
    name: t.name,
    category: t.category,
    date: t.date,
    venue: t.venue,
    live: t.matches.some((m) => m.status === 'live'),
    finished: t.matches.filter((m) => m.stage !== 'awards').every((m) => m.status === 'finished'),
  };
}
