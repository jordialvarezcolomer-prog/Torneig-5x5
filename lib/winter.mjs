// Dies 3x3 de Nadal: si a la base de dades encara hi ha la versió antiga (sense partits començats),
// es reconstrueix automàticament amb el format i els equips nous de l'Excel.
import { buildTournament, PLAN_REV } from '../public/js/core.mjs';

const NEW = {
  '2026-12-22': { category: 'Benjamí', format: 'bestthirds', groupNames: {
    A: ['BORUSSIA DONUT', 'ELS MINIONS', 'DRACS DEL GOL', 'SÚPER XUT', 'SUPEREQUIP'],
    B: ["LES 4 PILOTES D'OR", 'SUPERCOPA', 'GEORGE EL MATADOR', 'STRANGER TEAM'],
    C: ['F.C. ONE PIECE', 'EL PITJOR EQUIP DE LA HISTÒRIA', 'MAGIC TEAM', 'GOLMANÍACS'] } },
  '2026-12-23': { category: 'Aleví', format: 'triangular', groupNames: {
    A: ['ORCOS FC', '4 FANTÀSTICS', 'ELS REIS DE LA PISTA', 'ELS CULERS', 'ELS GUERRERS'],
    B: ['ESCORPINS DE NIT', 'TORECRAKS', 'EQUIP FC', 'SPORTING DE SANTVI', 'ELS FUTBOLISSIMS'] } },
};

/** Retorna el torneig nou si cal migrar-lo, o null. */
export function upgradeWinter(t) {
  const n = t && NEW[t.date];
  if (!n || t.category !== n.category) return null;
  if ((t.format || 'groups2') === n.format && (t.rev || 1) >= PLAN_REV[n.format]) return null;
  if (!t.matches.every((m) => m.status === 'pending')) return null;
  const nt = buildTournament({
    slug: t.slug, name: t.name, category: t.category, date: t.date, venue: t.venue,
    format: n.format, groupNames: n.groupNames, startTime: '15:00', slotMinutes: 15,
  });
  if (t.soon !== undefined) nt.soon = t.soon;
  if (t.closed) nt.closed = true;
  return nt;
}
