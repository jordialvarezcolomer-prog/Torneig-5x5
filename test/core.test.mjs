import test from 'node:test';
import assert from 'node:assert/strict';
import { buildTournament, standings, resolveSlot, applyAction, matchView, winnerLoser } from '../public/js/core.mjs';

const mk = () =>
  buildTournament({
    slug: 't', name: 'T', date: '2026-12-08', startTime: '15:00', slotMinutes: 15,
    groupA: ['Pescagols', 'Beicon Team', 'Los Pollos del KFC', 'Nottingam Pressió'],
    groupB: ['100% Futbol', 'Black Team', 'Nomos del Jardin', 'Tiki Taka F.C.'],
  });

const play = (t, id, hs, as, ps) => {
  const m = t.matches.find((x) => x.id === id);
  applyAction(m, { action: 'start' }, 1000);
  applyAction(m, { action: 'score', hs, as, ps });
  applyAction(m, { action: 'finish' }, 2000);
};

test('calendari: 12 de grup + 8 eliminatòries + premis, horaris del PDF', () => {
  const t = mk();
  assert.equal(t.matches.length, 21);
  assert.equal(t.matches[0].start, '15:00');
  assert.equal(t.matches[11].end, '18:00');
  assert.equal(t.matches[20].stage, 'awards');
  assert.equal(t.matches[20].start, '20:00');
  const names = (m) => `${resolveSlot(t, m.home).name} vs ${resolveSlot(t, m.away).name}`;
  assert.equal(names(t.matches[0]), 'Pescagols vs Beicon Team');
  assert.equal(names(t.matches[1]), '100% Futbol vs Black Team');
  assert.equal(names(t.matches[4]), 'Pescagols vs Los Pollos del KFC');
  assert.equal(names(t.matches[11]), 'Black Team vs Nomos del Jardin');
  assert.equal(names(t.matches[12]), '3r grup A vs 4t grup B');
});

test('classificació i desempat per enfrontament directe', () => {
  const t = mk();
  // A: a1 guanya a a2, a2 guanya a a3, a3 guanya a a1 -> tots 3 punts entre ells
  play(t, 'm1', 1, 0); // a1-a2
  play(t, 'm5', 0, 1); // a1-a3 (a3 guanya)
  play(t, 'm9', 3, 0); // a1-a4
  play(t, 'm3', 5, 0); // a3-a4 -> a3 guanya
  play(t, 'm7', 4, 0); // a2-a4
  play(t, 'm11', 0, 1); // a2-a3 (a3 guanya)
  const s = standings(t, 'A');
  assert.deepEqual(s.map((r) => r.id), ['a3', 'a1', 'a2', 'a4']);
  assert.equal(s[0].pts, 9);
  // el grup A ja és tancat (1r = a3); el B no, així que l'altre costat segueix com a etiqueta
  assert.equal(resolveSlot(t, t.matches[14].home).id, 'a3');
  assert.equal(resolveSlot(t, t.matches[14].away).name, '2n grup B');
});

test('quadre: resolució d’eliminatòries, penals i accions', () => {
  const t = mk();
  const order = [['m1',1,0],['m2',1,0],['m3',1,0],['m4',1,0],['m5',1,0],['m6',1,0],['m7',1,0],['m8',1,0],['m9',1,0],['m10',1,0],['m11',1,0],['m12',1,0]];
  for (const [id, h, a] of order) play(t, id, h, a);
  const sf = matchView(t, t.matches.find((m) => m.id === 'm15')); // Or 1: 1r A vs 2n B
  assert.equal(sf.homeTeam.id, 'a1');
  assert.equal(sf.awayTeam.id, 'b2');
  play(t, 'm15', 2, 2, { h: 3, a: 2 });
  assert.equal(winnerLoser(t, t.matches.find((m) => m.id === 'm15')).winner.id, 'a1');
  assert.equal(resolveSlot(t, t.matches.find((m) => m.id === 'm20').home).id, 'a1');
  assert.equal(resolveSlot(t, t.matches.find((m) => m.id === 'm18').home).id, 'b2');
  // empat sense penals => encara no hi ha guanyador
  play(t, 'm16', 1, 1);
  assert.equal(winnerLoser(t, t.matches.find((m) => m.id === 'm16')), null);
});

test('cronòmetre', () => {
  const t = mk();
  const m = t.matches[0];
  applyAction(m, { action: 'start' }, 0);
  applyAction(m, { action: 'pause' }, 60000);
  applyAction(m, { action: 'resume' }, 100000);
  applyAction(m, { action: 'finish' }, 130000);
  assert.equal(m.clock.elapsed, 90000);
  assert.equal(m.status, 'finished');
  assert.ok(applyAction(t.matches[20], { action: 'start' }));
});

test('format groups4: 24 de grup en 12 franges x 2 camps, quarts, semis, finals', () => {
  const t = buildTournament({ slug: 'b', name: 'B', date: '2026-12-22', format: 'groups4', startTime: '15:00', slotMinutes: 15,
    groupNames: { A: ['a1', 'a2', 'a3', 'a4'], B: ['b1', 'b2', 'b3', 'b4'], C: ['c1', 'c2', 'c3', 'c4'], D: ['d1', 'd2', 'd3', 'd4'] } });
  assert.equal(t.teams.length, 16);
  assert.equal(t.matches.filter((m) => m.stage === 'group').length, 24);
  const qf = t.matches.filter((m) => m.stage.endsWith('-qf'));
  assert.equal(qf.length, 8);
  assert.equal(qf[0].start, '18:00');
  assert.equal(qf[0].field, 'Camp Ferreteria Tió');
  assert.equal(qf[1].field, 'Camp Subministres Industrials Lloriana');
  const last = t.matches[t.matches.length - 1];
  assert.equal(last.stage, 'awards');
  assert.equal(last.start, '20:00');
  assert.equal(matchView(t, qf[0]).homeTeam.name, '1r grup A');
  // cap equip juga dos partits alhora
  for (const m of t.matches.filter((x) => x.stage === 'group')) {
    const same = t.matches.filter((x) => x.stage === 'group' && x.start === m.start && x.id !== m.id);
    for (const o of same) assert.notEqual(o.group, m.group);
  }
});

test('format league8: 28 partits en 14 franges, semis 1v4 2v3 / 5v8 6v7, premis 19:30', () => {
  const t = buildTournament({ slug: 'p', name: 'P', date: '2026-12-28', format: 'league8', groupNames: { A: [] } });
  assert.equal(t.matches.filter((m) => m.stage === 'group').length, 28);
  const sf = t.matches.filter((m) => m.stage.endsWith('-semi'));
  assert.equal(sf[0].start, '18:30');
  assert.equal(matchView(t, sf[0]).homeTeam.name, '1r classificat');
  assert.equal(matchView(t, sf[0]).awayTeam.name, '4t classificat');
  assert.equal(matchView(t, sf[3]).awayTeam.name, '7è classificat');
  assert.equal(t.matches.at(-1).start, '19:30');
  // en una mateixa franja no es repeteix cap equip
  const by = {};
  for (const m of t.matches.filter((x) => x.stage === 'group')) (by[m.start] ||= []).push(m.home.team, m.away.team);
  for (const v of Object.values(by)) assert.equal(new Set(v).size, v.length);
  assert.equal(new Set(t.matches.filter((x) => x.stage === 'group').map((m) => [m.home.team, m.away.team].sort().join())).size, 28);
});

test('groups4 amb grup D buit i grup C de 3: sense equips inventats, partits sense rival no es juguen', () => {
  const t = buildTournament({ slug: 'a', name: 'A', date: '2026-12-23', format: 'groups4',
    groupNames: { A: ['a1', 'a2', 'a3', 'a4'], B: ['b1', 'b2', 'b3', 'b4'], C: ['c1', 'c2', 'c3'], D: [] } });
  assert.equal(t.teams.length, 11);
  assert.deepEqual(t.groups, ['A', 'B', 'C']);
  assert.equal(t.matches.filter((m) => m.stage === 'group').length, 15);
  // quarts: Or 1,2 + Plata 1,2 (els amb grup D no existeixen)
  assert.equal(t.matches.filter((m) => m.stage.endsWith('-qf')).length, 4);
  const sf = t.matches.filter((m) => m.stage.endsWith('-semi'));
  assert.equal(sf.length, 3); // la SF Plata 2 no té rival
  // 1r grup C passa directe a la semifinal d'Or 2
  const v = matchView(t, sf.find((m) => m.short === 'SF Or 2'));
  assert.equal(v.homeTeam.name, '1r grup C');
  assert.equal(v.awayTeam.name, '2n grup C');
  assert.equal(t.matches.at(-1).stage, 'awards');
  assert.ok(t.matches.every((m) => m.stage === 'awards' || (m.home && m.away)));
});

test('bestthirds (Benjamí): calendari, millors tercers amb 3 partits comparables i Plata en lligueta', async () => {
  const { thirdsTable, plataTable } = await import('../public/js/core.mjs');
  const t = buildTournament({ slug: 'b', name: 'B', date: '2026-12-22', format: 'bestthirds',
    groupNames: { A: ['a1', 'a2', 'a3', 'a4', 'a5'], B: ['b1', 'b2', 'b3', 'b4'], C: ['c1', 'c2', 'c3', 'c4'] } });
  const g = t.matches.filter((m) => m.stage === 'group');
  assert.equal(g.length, 22);
  assert.equal(t.matches.filter((m) => m.stage === 'silver-group').length, 10);
  // l'equip de menys índex guanya sempre; el 3r contra el 5è no compta
  for (const m of g) { m.status = 'finished'; const h = +m.home.team.slice(1), a = +m.away.team.slice(1); m.hs = h < a ? 2 : 0; m.as = h < a ? 0 : 2; }
  const th = thirdsTable(t);
  assert.ok(th.done);
  assert.deepEqual(th.rows.map((r) => r.pj), [3, 3, 3]);
  assert.equal(plataTable(t).rows.length, 5);
  const m = matchView(t, t.matches.find((x) => x.short === 'QF Or 3'));
  assert.ok(m.awayTeam.id);
});

test('triangular (Aleví): 20 de grup, 2 triangulars de Plata amb empats i final de Plata', async () => {
  const { plataTable } = await import('../public/js/core.mjs');
  const t = buildTournament({ slug: 'a', name: 'A', date: '2026-12-23', format: 'triangular',
    groupNames: { A: ['1', '2', '3', '4', '5'], B: ['1', '2', '3', '4', '5'] } });
  assert.equal(t.matches.filter((m) => m.stage === 'group').length, 20);
  assert.equal(t.matches.filter((m) => m.stage === 'silver-group').length, 6);
  assert.equal(t.matches.filter((m) => m.stage === 'gold-semi').length, 2);
  assert.ok(t.matches.some((m) => m.stage === 'silver-final'));
  for (const m of t.matches.filter((x) => x.stage === 'group')) { m.status = 'finished'; m.hs = 1; m.as = 1; }
  for (const m of t.matches.filter((x) => x.stage === 'silver-group')) { m.status = 'finished'; m.hs = 2; m.as = 2; }
  const a = plataTable(t, 'A');
  assert.equal(a.rows.length, 3);
  assert.ok(a.done);
  assert.ok(matchView(t, t.matches.find((x) => x.stage === 'silver-final')).homeTeam.id);
});
