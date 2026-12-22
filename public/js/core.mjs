// Lògica compartida entre la web (navegador) i la funció de Netlify.
// Format: 2 grups de 4 equips, semifinals Or/Plata, 3r-4t lloc i finals (normativa Growth Project).

export const GROUPS = ['A', 'B'];
export const FORMATS = {
  groups2: { label: '2 grups de 4 · semifinals', groups: ['A', 'B'], size: 4 },
  groups4: { label: '4 grups de 4 · quarts de final', groups: ['A', 'B', 'C', 'D'], size: 4 },
  league8: { label: 'Lligueta de 8 equips · semifinals', groups: ['A'], size: 8 },
  // Benjamí 3x3: grups A(5)/B(4)/C(4), quarts d'Or amb els 2 millors tercers, Plata en lligueta
  bestthirds: { label: '3 grups (5+4+4) · millors tercers · Plata en lligueta', groups: ['A', 'B', 'C'], size: 5, sizes: { A: 5, B: 4, C: 4 } },
  // Aleví 3x3: grups A(5)/B(5), semifinals d'Or, Plata en dos triangulars + final
  triangular: { label: '2 grups de 5 · semifinals d’Or · Plata en 2 triangulars', groups: ['A', 'B'], size: 5, sizes: { A: 5, B: 5 } },
};
export const FIELDS = {
  groups4: ['Camp Ferreteria Tió', 'Camp Subministres Industrials Lloriana'],
  bestthirds: ['Camp Ferreteria Tió', 'Camp Subministres Industrials Lloriana'],
  triangular: ['Camp Ferreteria Tió', 'Camp Subministres Industrials Lloriana'],
  league8: ['Pista 1', 'Pista 2'],
};
export const groupsOf = (t) => t.groups || GROUPS;

export const STAGES = {
  group: { label: 'Fase de grups', ko: false },
  'silver-qf': { label: 'Quarts Plata', ko: true, medal: 'silver' },
  'gold-qf': { label: 'Quarts Or', ko: true, medal: 'gold' },
  'silver-group': { label: 'Fase de Plata', ko: true, medal: 'silver', draw: true },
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

const ORD = { 1: '1r', 2: '2n', 3: '3r', 4: '4t', 5: '5è', 6: '6è', 7: '7è', 8: '8è' };

/** Rondes d'una lliga a una volta (mètode del cercle). Per a 4 equips manté l'ordre clàssic del PDF. */
function roundRobin(n) {
  if (n === 4) return [[[1, 2], [3, 4]], [[1, 3], [2, 4]], [[1, 4], [2, 3]]];
  const N = n % 2 ? n + 1 : n; // si és senar, l'equip 0 és un descans
  const ids = Array.from({ length: N }, (_, i) => (i + 1 <= n ? i + 1 : 0));
  const rounds = [];
  for (let r = 0; r < N - 1; r++) {
    const round = [];
    for (let i = 0; i < N / 2; i++) if (ids[i] && ids[N - 1 - i]) round.push([ids[i], ids[N - 1 - i]]);
    rounds.push(round);
    ids.splice(1, 0, ids.pop());
  }
  return rounds;
}

/**
 * Crea un torneig complet (calendari inclòs).
 * Formats: groups2 (2 grups de 4 + semifinals), groups4 (4 grups + quarts, 2 camps), league8 (lligueta de 8, 2 pistes).
 * Els equips que falten s'omplen amb "Equip X1…" perquè es puguin reanomenar des de l'admin.
 */
export function buildTournament(o) {
  const format = FORMATS[o.format] ? o.format : 'groups2';
  const cfg = FORMATS[format];
  const slotMin = Number(o.slotMinutes) || 15;
  const given = o.groupNames || { A: o.groupA, B: o.groupB };
  const teams = [];
  const sizeOf = {};
  for (const g of cfg.groups) {
    // a 4 grups només es creen els equips que s'han donat (un grup pot tenir 3 equips o cap)
    sizeOf[g] = cfg.sizes ? cfg.sizes[g] : format === 'groups4' ? Math.min(cfg.size, (given[g] || []).filter((x) => x && String(x).trim()).length) : cfg.size;
    for (let i = 0; i < sizeOf[g]; i++) {
      const raw = (given[g] || [])[i];
      const name = raw && String(raw).trim() ? String(raw).trim() : `Equip ${format === 'league8' ? '' : g}${i + 1}`;
      teams.push({ id: `${g.toLowerCase()}${i + 1}`, name, group: g });
    }
  }
  const fields = FIELDS[format] || null;
  const matches = [];
  let cursor = toMin(o.startTime || '15:00');
  let n = 0;
  const mk = (stage, extra) => {
    n += 1;
    const m = {
      id: `m${n}`, stage,
      start: fromMin(cursor), end: fromMin(cursor + slotMin),
      status: 'pending', hs: 0, as: 0, ps: null,
      clock: { running: false, startedAt: 0, elapsed: 0 },
      ...extra,
    };
    matches.push(m);
    return m;
  };
  /** Un o dos partits simultanis (un per camp) i avança el rellotge. */
  const slot = (items) => {
    const out = items.map((it, i) => (it ? mk(it[0], { ...(fields ? { field: fields[i] } : {}), ...it[1] }) : null));
    if (out.some(Boolean)) cursor += slotMin;
    return out;
  };
  const gm = (g, a, b) => ['group', { group: g, home: { team: `${g.toLowerCase()}${a}` }, away: { team: `${g.toLowerCase()}${b}` } }];
  const groupList = (g) => roundRobin(sizeOf[g]).flatMap((r) => r.map(([a, b]) => gm(g, a, b)));
  const slotRef = (group, pos) => ({ group, pos });

  if (format === 'groups2') {
    for (const round of roundRobin(4)) for (const [a, b] of round) for (const g of cfg.groups) slot([gm(g, a, b)]);
    const [ss1] = slot([['silver-semi', { short: 'SF Plata 1', home: slotRef('A', 3), away: slotRef('B', 4) }]]);
    const [ss2] = slot([['silver-semi', { short: 'SF Plata 2', home: slotRef('A', 4), away: slotRef('B', 3) }]]);
    const [gs1] = slot([['gold-semi', { short: 'SF Or 1', home: slotRef('A', 1), away: slotRef('B', 2) }]]);
    const [gs2] = slot([['gold-semi', { short: 'SF Or 2', home: slotRef('A', 2), away: slotRef('B', 1) }]]);
    slot([['silver-3rd', { short: '3r-4t Plata', home: { lose: ss1.id }, away: { lose: ss2.id } }]]);
    slot([['gold-3rd', { short: '3r-4t Or', home: { lose: gs1.id }, away: { lose: gs2.id } }]]);
    slot([['silver-final', { short: 'Final Plata', home: { win: ss1.id }, away: { win: ss2.id } }]]);
    slot([['gold-final', { short: 'Final Or', home: { win: gs1.id }, away: { win: gs2.id } }]]);
    slot([['awards', {}]]);
  } else if (cfg.sizes) {
    planned(format, { slot, gm, slotRef, rest: () => { cursor += slotMin; } });
  } else {
    // Fase de grups: dues cues (una per camp/pista) que s'executen en paral·lel.
    let q1; let q2;
    if (format === 'groups4') {
      q1 = [...groupList('A'), ...groupList('C')];
      q2 = [...groupList('B'), ...groupList('D')];
    } else {
      const all = groupList('A');
      q1 = all.filter((_, i) => i % 2 === 0);
      q2 = all.filter((_, i) => i % 2 === 1);
    }
    for (let i = 0; i < Math.max(q1.length, q2.length); i++) slot([q1[i], q2[i]]);

    let semiOr; let semiPl; let knock; let third; let final;
    if (format === 'groups4') {
      // Un equip que no existeix (grup buit o de 3) deixa el partit sense disputar: l'altre equip passa directe.
      const ex = (g, pos) => (pos <= sizeOf[g] ? slotRef(g, pos) : null);
      const ko = (stage, short, h, a) => (h && a ? [stage, { short, home: h, away: a }] : null);
      const adv = (created, h, a) =>
        created ? { win: { win: created.id }, lose: { lose: created.id } } : { win: h || a || null, lose: null };
      const nm = (medal) => (medal === 'gold' ? 'Or' : 'Plata');
      const round = (medal, k1, pair1, k2, pair2) => {
        const its = [ko(`${medal}-qf`, `QF ${nm(medal)} ${k1}`, ...pair1), ko(`${medal}-qf`, `QF ${nm(medal)} ${k2}`, ...pair2)];
        const [c1, c2] = slot(its);
        return [adv(c1, ...pair1), adv(c2, ...pair2)];
      };
      const [o1, o2] = round('gold', 1, [ex('A', 1), ex('B', 2)], 2, [ex('B', 1), ex('A', 2)]);
      const [o3, o4] = round('gold', 3, [ex('C', 1), ex('D', 2)], 4, [ex('D', 1), ex('C', 2)]);
      const [p1, p2] = round('silver', 1, [ex('A', 3), ex('B', 4)], 2, [ex('B', 3), ex('A', 4)]);
      const [p3, p4] = round('silver', 3, [ex('C', 3), ex('D', 4)], 4, [ex('D', 3), ex('C', 4)]);
      semiOr = [[o1.win, o2.win], [o3.win, o4.win]];
      semiPl = [[p1.win, p2.win], [p3.win, p4.win]];
      knock = (medal, sems) => {
        const [c1, c2] = slot(sems.map(([h, a], i) => ko(`${medal}-semi`, `SF ${nm(medal)} ${i + 1}`, h, a)));
        return [adv(c1, ...sems[0]), adv(c2, ...sems[1])];
      };
      third = (medal, [s1, s2]) => ko(`${medal}-3rd`, `3r-4t ${nm(medal)}`, s1.lose, s2.lose);
      final = (medal, [s1, s2]) => ko(`${medal}-final`, `Final ${nm(medal)}`, s1.win, s2.win);
    } else {
      semiOr = [[slotRef('A', 1), slotRef('A', 4)], [slotRef('A', 2), slotRef('A', 3)]];
      semiPl = [[slotRef('A', 5), slotRef('A', 8)], [slotRef('A', 6), slotRef('A', 7)]];
    }
    if (!knock) {
      const nm = (medal) => (medal === 'gold' ? 'Or' : 'Plata');
      const adv = (c) => ({ win: { win: c.id }, lose: { lose: c.id } });
      knock = (medal, [[h1, a1], [h2, a2]]) => {
        const cs = slot([[`${medal}-semi`, { short: `SF ${nm(medal)} 1`, home: h1, away: a1 }], [`${medal}-semi`, { short: `SF ${nm(medal)} 2`, home: h2, away: a2 }]]);
        return cs.map(adv);
      };
      third = (medal, [s1, s2]) => [`${medal}-3rd`, { short: `3r-4t ${nm(medal)}`, home: s1.lose, away: s2.lose }];
      final = (medal, [s1, s2]) => [`${medal}-final`, { short: `Final ${nm(medal)}`, home: s1.win, away: s2.win }];
    }
    const gold = knock('gold', semiOr);
    const silver = knock('silver', semiPl);
    slot([third('gold', gold), third('silver', silver)]);
    slot([final('gold', gold), final('silver', silver)]);
    slot([['awards', {}]]);
  }
  // els premis no tenen camp
  for (const m of matches) if (m.stage === 'awards') delete m.field;

  return {
    slug: o.slug || slugify(`${o.date}-${o.category || ''}`),
    name: o.name,
    category: o.category || '',
    date: o.date,
    venue: o.venue || '',
    format,
    groups: cfg.groups.filter((g) => teams.some((x) => x.group === g)),
    ...(cfg.sizes ? { rev: PLAN_REV[format] } : {}),
    closed: false,
    teams,
    matches,
    updatedAt: 0,
  };
}


// ---------- Formats amb calendari fix (3x3 de Nadal: Benjamí i Aleví) ----------

// Partits de grup per franja (camp 1 | camp 2). 'A5' = equip 5 del grup A (ordre de la llista d'equips).
/** Versió del calendari fix: es puja quan l'Excel canvia, perquè els dies sense partits començats es refacin sols. */
export const PLAN_REV = { bestthirds: 2, triangular: 3 };
const FIX = {
  bestthirds: [
    ['A5-A2', 'A3-A4'], ['B1-B2', 'B3-B4'], ['A1-A5', 'A2-A3'], ['C2-C1', 'C3-C4'], ['A1-A4', 'A3-A5'], ['B1-B3', 'B2-B4'],
    ['C1-C3', 'C2-C4'], ['A1-A3', 'A4-A2'], ['B1-B4', 'B2-B3'], ['A1-A2', 'A4-A5'], ['C1-C4', 'C2-C3'],
  ],
  triangular: [
    ['A5-A2', 'A3-A4'], ['B2-B5', 'B3-B4'], ['A1-A5', 'A2-A3'], ['B1-B5', 'B3-B2'], ['A4-A1', 'A5-A3'], ['B1-B4', 'B3-B5'],
    ['A1-A3', 'A4-A2'], ['B1-B3', 'B4-B2'], ['A1-A2', 'A4-A5'], ['B1-B2', 'B5-B4'],
  ],
};

function planned(format, { slot, gm, slotRef, rest }) {
  const pair = (txt) => {
    if (!txt) return null;
    const [h, a] = txt.split('-');
    return gm(h[0], Number(h.slice(1)), Number(a.slice(1)));
  };
  for (const [l, r] of FIX[format]) slot([pair(l), pair(r)]);
  const ko = (stage, short, home, away) => [stage, { short, home, away }];
  const adv = (c) => ({ win: { win: c.id }, lose: { lose: c.id } });
  const g = (grp, pos) => slotRef(grp, pos);
  const th = (k) => ({ third: k });
  const sg = (pos, pgroup) => ({ sg: pos, ...(pgroup ? { pg: pgroup } : {}) });
  const pg = (home, away, pgroup) => ['silver-group', { short: pgroup ? `Plata grup ${pgroup}` : 'Fase de Plata', ...(pgroup ? { pgroup } : {}), home, away }];
  const qf = (k, h, a) => ko('gold-qf', `QF Or ${k}`, h, a);
  const semis = (c1, c2, c3, c4) => [
    ko('gold-semi', 'SF Or 1', { win: c1.id }, { win: c2.id }),
    ko('gold-semi', 'SF Or 2', { win: c3.id }, { win: c4.id }),
  ];
  let gold;
  if (format === 'bestthirds') {
    const plata = [
      pg(th(3), g('A', 4)), pg(g('B', 4), g('C', 4)), pg(th(3), g('B', 4)), pg(g('C', 4), g('A', 5)), pg(th(3), g('C', 4)),
      pg(g('A', 4), g('A', 5)), pg(th(3), g('A', 5)), pg(g('A', 4), g('B', 4)), pg(g('B', 4), g('A', 5)), pg(g('A', 4), g('C', 4)),
    ];
    const P = (i) => plata[i];
    slot([P(0), P(1)]);
    const [c1, c2] = slot([qf(1, g('A', 1), g('B', 2)), qf(2, g('B', 1), th(2))]);
    slot([P(2), P(3)]);
    const [c3, c4] = slot([qf(3, g('C', 1), th(1)), qf(4, g('A', 2), g('C', 2))]);
    slot([P(4), P(5)]);
    gold = slot(semis(c1, c2, c3, c4));
    slot([P(6), P(7)]);
    slot([P(8), P(9)]);
  } else {
    // Aleví: 2 grups de 5. Or = semifinals directes; Plata = 2 triangulars (3A,4B,5A i 3B,4A,5B) + final.
    rest();
    gold = slot([ko('gold-semi', 'SF Or 1', g('A', 1), g('B', 2)), ko('gold-semi', 'SF Or 2', g('B', 1), g('A', 2))]);
    slot([pg(g('A', 3), g('B', 4), 'A'), pg(g('B', 3), g('A', 4), 'B')]);
    slot([pg(g('A', 3), g('A', 5), 'A'), pg(g('B', 3), g('B', 5), 'B')]);
    slot([pg(g('A', 5), g('B', 4), 'A'), pg(g('B', 5), g('A', 4), 'B')]);
  }
  gold = gold.map(adv);
  if (format === 'triangular') {
    slot([['silver-final', { short: 'Final Plata', home: sg(1, 'A'), away: sg(1, 'B') }], ['gold-3rd', { short: '3r-4t Or', home: gold[0].lose, away: gold[1].lose }]]);
    slot([['gold-final', { short: 'Final Or', home: gold[0].win, away: gold[1].win }], null]);
  } else {
    slot([['gold-final', { short: 'Final Or', home: gold[0].win, away: gold[1].win }], ['gold-3rd', { short: '3r-4t Or', home: gold[0].lose, away: gold[1].lose }]]);
  }
  slot([['awards', {}]]);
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
  return rankTeams(t.teams.filter((x) => x.group === g), groupMatches(t, g));
}

function rankTeams(teams, ms) {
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

// ---------- Millors tercers i fase de Plata en lligueta ----------

/**
 * Classificació dels tercers de cada grup. Normativa: tots els tercers es comparen amb els mateixos partits (3):
 * als grups de 5 equips no compta el partit del tercer contra el cinquè.
 * Retorna {rows, done}; done = tots els grups acabats (només llavors són definitius).
 */
export function thirdsTable(t) {
  const out = [];
  for (const g of groupsOf(t)) {
    const st = standings(t, g);
    if (st.length < 3) continue;
    const third = st[2];
    const skip = new Set(st.slice(4).map((r) => r.id));
    const rows = Object.fromEntries(st.map((r) => [r.id, emptyRow(r)]));
    const mine = groupMatches(t, g).filter((m) => (m.home.team === third.id || m.away.team === third.id) && !skip.has(m.home.team) && !skip.has(m.away.team));
    tally(rows, mine);
    out.push({ ...rows[third.id], group: g });
  }
  out.sort((a, b) => b.pts - a.pts || b.dg - a.dg || b.gf - a.gf || a.gc - b.gc);
  return { rows: out, done: groupsOf(t).every((g) => groupDone(t, g)) };
}

/** Classificació de la fase de Plata (lligueta/triangular); key = 'A'/'B' si hi ha dos triangulars. Null si encara no se sap qui hi juga. */
export function plataTable(t, key) {
  const ms = t.matches.filter((m) => m.stage === 'silver-group' && m.pgroup === key);
  if (!ms.length) return null;
  const teams = new Map();
  const virt = [];
  for (const m of ms) {
    const h = resolveSlot(t, m.home);
    const a = resolveSlot(t, m.away);
    if (!h.id || !a.id) return null;
    teams.set(h.id, { id: h.id, name: h.name });
    teams.set(a.id, { id: a.id, name: a.name });
    virt.push({ ...m, home: { team: h.id }, away: { team: a.id } });
  }
  return { key, rows: rankTeams([...teams.values()], virt), done: ms.every((m) => m.status === 'finished') };
}

/** Claus de grup de Plata que existeixen (undefined = lligueta única). */
export const plataKeys = (t) => [...new Set(t.matches.filter((m) => m.stage === 'silver-group').map((m) => m.pgroup))];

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
    return { id: null, name: t.format === 'league8' ? `${ORD[slot.pos]} classificat` : `${ORD[slot.pos]} grup ${slot.group}` };
  }
  if (slot.third) {
    const { rows, done } = thirdsTable(t);
    if (done && rows[slot.third - 1]) return { id: rows[slot.third - 1].id, name: rows[slot.third - 1].name };
    return { id: null, name: `${slot.third}${slot.third === 1 ? 'r' : slot.third === 2 ? 'n' : 'r'} millor tercer` };
  }
  if (slot.sg) {
    const pt = plataTable(t, slot.pg);
    if (pt && pt.done) return { id: pt.rows[slot.sg - 1].id, name: pt.rows[slot.sg - 1].name };
    return { id: null, name: `${ORD[slot.sg]} Plata${slot.pg ? ' grup ' + slot.pg : ''}` };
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
  const champ = (k) => {
    const f = t.matches.find((m) => m.stage === `${k}-final`);
    if (!f && k === 'silver') {
      const pt = plataTable(t, undefined);
      return pt && pt.done ? pt.rows[0].name : null;
    }
    const wl = f && winnerLoser(t, f);
    return wl ? wl.winner.name : null;
  };
  return {
    champions: { gold: champ('gold'), silver: champ('silver') },
    slug: t.slug,
    name: t.name,
    category: t.category,
    date: t.date,
    venue: t.venue,
    live: t.matches.some((m) => m.status === 'live'),
    format: t.format || 'groups2',
    // "Pròximament": marcat a mà o, si no, quan tots els equips encara són provisionals (Equip 1, Equip A2…)
    soon: t.soon !== undefined ? !!t.soon : t.teams.length > 0 && t.teams.every((x) => /^Equip [A-D]?\d+$/.test(x.name)),
    finished: !!t.closed || t.matches.filter((m) => m.stage !== 'awards').every((m) => m.status === 'finished'),
  };
}
