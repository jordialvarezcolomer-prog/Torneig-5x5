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
