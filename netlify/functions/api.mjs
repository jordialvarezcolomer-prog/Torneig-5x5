import { getStore } from '@netlify/blobs';
import { createHash, timingSafeEqual } from 'node:crypto';
import { buildTournament, applyAction, slugify, summary } from '../../public/js/core.mjs';

const store = () => getStore({ name: 'tournaments', consistency: 'strong' });
const key = (slug) => `t/${slug}`;

function json(data, status = 200, { cdn = false } = {}) {
  const headers = { 'content-type': 'application/json; charset=utf-8' };
  if (cdn) {
    // Moltes persones consultant el mateix URL = una sola execució cada ~5 s.
    headers['cache-control'] = 'public, max-age=0, must-revalidate';
    headers['netlify-cdn-cache-control'] = 'public, s-maxage=5';
  } else {
    headers['cache-control'] = 'no-store';
  }
  return new Response(JSON.stringify(data), { status, headers });
}
const fail = (msg, status = 400) => json({ error: msg }, status);

const sha = (s) => createHash('sha256').update(String(s)).digest();
function isAdmin(req) {
  const pw = process.env.ADMIN_PASSWORD;
  if (!pw) return false;
  return timingSafeEqual(sha(pw), sha(req.headers.get('x-admin-password') || ''));
}

async function load(slug) {
  return store().get(key(slug), { type: 'json' });
}
async function save(t) {
  t.updatedAt = Date.now();
  await store().setJSON(key(t.slug), t);
  return t;
}

const str = (v, max) => String(v ?? '').trim().slice(0, max);
const TIME = /^\d{2}:\d{2}$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

function cleanNames(list) {
  if (!Array.isArray(list) || list.length !== 4) return null;
  const names = list.map((n) => str(n, 40));
  return names.every(Boolean) ? names : null;
}

export default async (req) => {
  const url = new URL(req.url);
  const parts = url.pathname.replace(/^\/api\/?/, '').split('/').filter(Boolean).map(decodeURIComponent);
  const method = req.method;
  const fresh = url.searchParams.has('fresh');

  try {
    // POST /api/login
    if (parts[0] === 'login' && method === 'POST') {
      if (!process.env.ADMIN_PASSWORD) return fail('Falta configurar ADMIN_PASSWORD a Netlify', 500);
      return isAdmin(req) ? json({ ok: true }) : fail('Contrasenya incorrecta', 401);
    }

    if (parts[0] !== 'tournaments') return fail('No trobat', 404);

    // GET /api/tournaments
    if (parts.length === 1 && method === 'GET') {
      const { blobs } = await store().list({ prefix: 't/' });
      const all = (await Promise.all(blobs.map((b) => store().get(b.key, { type: 'json' })))).filter(Boolean);
      all.sort((a, b) => a.date.localeCompare(b.date));
      return json({ now: Date.now(), tournaments: all.map(summary) }, 200, { cdn: !fresh });
    }

    // POST /api/tournaments  (crear)
    if (parts.length === 1 && method === 'POST') {
      if (!isAdmin(req)) return fail('No autoritzat', 401);
      const b = await req.json();
      const groupA = cleanNames(b.groupA);
      const groupB = cleanNames(b.groupB);
      if (!groupA || !groupB) return fail('Cal posar 4 equips a cada grup');
      if (!DATE.test(b.date || '')) return fail('Data no vàlida');
      if (!str(b.name, 80)) return fail('Falta el nom del torneig');
      const startTime = TIME.test(b.startTime || '') ? b.startTime : '15:00';
      const slug = slugify(b.slug || `${b.date}-${b.category || b.name}`);
      if (!slug) return fail('Identificador no vàlid');
      if (await load(slug)) return fail('Ja existeix un torneig amb aquest identificador', 409);
      const t = buildTournament({
        slug, name: str(b.name, 80), category: str(b.category, 40), date: b.date, venue: str(b.venue, 80),
        groupA, groupB, startTime, slotMinutes: Math.min(60, Math.max(5, Number(b.slotMinutes) || 15)),
      });
      return json(await save(t), 201);
    }

    const slug = parts[1];
    const t = slug ? await load(slug) : null;
    if (!t) return fail('Torneig no trobat', 404);

    // GET /api/tournaments/:slug
    if (parts.length === 2 && method === 'GET') {
      return json({ now: Date.now(), tournament: t }, 200, { cdn: !fresh });
    }

    if (!isAdmin(req)) return fail('No autoritzat', 401);

    // DELETE /api/tournaments/:slug
    if (parts.length === 2 && method === 'DELETE') {
      await store().delete(key(slug));
      return json({ ok: true });
    }

    // PUT /api/tournaments/:slug  (nom, equips, horaris)
    if (parts.length === 2 && method === 'PUT') {
      const b = await req.json();
      if (b.name !== undefined) t.name = str(b.name, 80) || t.name;
      if (b.category !== undefined) t.category = str(b.category, 40);
      if (b.venue !== undefined) t.venue = str(b.venue, 80);
      if (b.date !== undefined && DATE.test(b.date)) t.date = b.date;
      if (b.teams) {
        for (const tm of t.teams) {
          const n = str(b.teams[tm.id], 40);
          if (n) tm.name = n;
        }
      }
      if (b.times) {
        for (const m of t.matches) {
          const x = b.times[m.id];
          if (x && TIME.test(x.start) && TIME.test(x.end)) { m.start = x.start; m.end = x.end; }
        }
      }
      return json(await save(t));
    }

    // POST /api/tournaments/:slug/matches/:id
    if (parts.length === 4 && parts[2] === 'matches' && method === 'POST') {
      const m = t.matches.find((x) => x.id === parts[3]);
      if (!m) return fail('Partit no trobat', 404);
      const err = applyAction(m, await req.json(), Date.now());
      if (err) return fail(err);
      return json(await save(t));
    }

    return fail('No trobat', 404);
  } catch (e) {
    console.error(e);
    return fail('Error del servidor', 500);
  }
};

export const config = { path: '/api/*' };
