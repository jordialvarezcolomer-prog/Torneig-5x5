// API del torneig, independent de la plataforma (Netlify, Cloudflare...).
// Cada plataforma només aporta: store (get/put/remove/list), getPassword() i cdnHeaders.
import { upgradeWinter } from './winter.mjs';
import { buildTournament, applyAction, slugify, summary, FORMATS } from '../public/js/core.mjs';

const enc = new TextEncoder();

async function sha(s) {
  return new Uint8Array(await crypto.subtle.digest('SHA-256', enc.encode(String(s))));
}

async function sameSecret(a, b) {
  const [x, y] = await Promise.all([sha(a), sha(b)]);
  let diff = 0;
  for (let i = 0; i < x.length; i++) diff |= x[i] ^ y[i];
  return diff === 0;
}

const str = (v, max) => String(v ?? '').trim().slice(0, max);
const TIME = /^\d{2}:\d{2}$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

function cleanNames(list) {
  if (!Array.isArray(list) || list.length !== 4) return null;
  const names = list.map((n) => str(n, 40));
  return names.every(Boolean) ? names : null;
}

export function createHandler({ store, getPassword, cdnHeaders = {} }) {
  function json(data, status = 200, { cdn = false } = {}) {
    const headers = { 'content-type': 'application/json; charset=utf-8' };
    if (cdn) {
      headers['cache-control'] = 'public, max-age=0, must-revalidate';
      Object.assign(headers, cdnHeaders);
    } else {
      headers['cache-control'] = 'no-store';
    }
    return new Response(JSON.stringify(data), { status, headers });
  }
  const fail = (msg, status = 400) => json({ error: msg }, status);

  async function isAdmin(req) {
    const pw = getPassword();
    if (!pw) return false;
    return sameSecret(pw, req.headers.get('x-admin-password') || '');
  }

  async function save(t) {
    t.updatedAt = Date.now();
    await store.put(t);
    return t;
  }

  return async (req) => {
    const url = new URL(req.url);
    const parts = url.pathname.replace(/^\/api\/?/, '').split('/').filter(Boolean).map(decodeURIComponent);
    const method = req.method;
    const fresh = url.searchParams.has('fresh');

    try {
      // POST /api/login
      if (parts[0] === 'login' && method === 'POST') {
        if (!getPassword()) return fail('Falta configurar ADMIN_PASSWORD', 500);
        return (await isAdmin(req)) ? json({ ok: true }) : fail('Contrasenya incorrecta', 401);
      }

      if (parts[0] !== 'tournaments') return fail('No trobat', 404);

      // GET /api/tournaments
      if (parts.length === 1 && method === 'GET') {
        const all = await store.list();
        for (let i = 0; i < all.length; i++) {
          const up = upgradeWinter(all[i]);
          if (up) all[i] = await save(up);
        }
        all.sort((a, b) => a.date.localeCompare(b.date));
        return json({ now: Date.now(), tournaments: all.map(summary) }, 200, { cdn: !fresh });
      }

      // POST /api/tournaments  (crear)
      if (parts.length === 1 && method === 'POST') {
        if (!(await isAdmin(req))) return fail('No autoritzat', 401);
        const b = await req.json();
        const format = ['groups2', 'groups4', 'league8', 'bestthirds', 'triangular'].includes(b.format) ? b.format : 'groups2';
        const groupNames = {};
        if (format === 'groups2') {
          groupNames.A = cleanNames(b.groupA);
          groupNames.B = cleanNames(b.groupB);
          if (!groupNames.A || !groupNames.B) return fail('Cal posar 4 equips a cada grup');
        } else {
          const cfgF = FORMATS[format];
          for (const g of cfgF.groups) {
            const size = cfgF.sizes ? cfgF.sizes[g] : format === 'league8' ? 8 : 4;
            const l = (Array.isArray(b['group' + g]) ? b['group' + g] : []).map((x) => str(x, 40)).filter(Boolean);
            if (l.length > size) return fail(`Massa equips al grup ${g}`);
            groupNames[g] = l;
          }
        }
        if (!DATE.test(b.date || '')) return fail('Data no vàlida');
        if (!str(b.name, 80)) return fail('Falta el nom del torneig');
        const startTime = TIME.test(b.startTime || '') ? b.startTime : '15:00';
        const slug = slugify(b.slug || `${b.date}-${b.category || b.name}`);
        if (!slug) return fail('Identificador no vàlid');
        if (await store.get(slug)) return fail('Ja existeix un torneig amb aquest identificador', 409);
        const t = buildTournament({
          slug, name: str(b.name, 80), category: str(b.category, 40), date: b.date, venue: str(b.venue, 80),
          format, groupNames, startTime, slotMinutes: Math.min(60, Math.max(5, Number(b.slotMinutes) || 15)),
        });
        if (b.soon) t.soon = true;
        return json(await save(t), 201);
      }

      const slug = parts[1];
      let t = slug ? await store.get(slug) : null;
      const up = t && upgradeWinter(t);
      if (up) t = await save(up);
      if (!t) return fail('Torneig no trobat', 404);

      // GET /api/tournaments/:slug
      if (parts.length === 2 && method === 'GET') {
        return json({ now: Date.now(), tournament: t }, 200, { cdn: !fresh });
      }

      if (!(await isAdmin(req))) return fail('No autoritzat', 401);

      // DELETE /api/tournaments/:slug
      if (parts.length === 2 && method === 'DELETE') {
        await store.remove(slug);
        return json({ ok: true });
      }

      // PUT /api/tournaments/:slug  (nom, equips, horaris)
      if (parts.length === 2 && method === 'PUT') {
        const b = await req.json();
        if (b.name !== undefined) t.name = str(b.name, 80) || t.name;
        if (b.category !== undefined) t.category = str(b.category, 40);
        if (b.venue !== undefined) t.venue = str(b.venue, 80);
        if (b.date !== undefined && DATE.test(b.date)) t.date = b.date;
        if (b.closed !== undefined) t.closed = !!b.closed;
        if (b.soon !== undefined) t.soon = b.soon === null ? undefined : !!b.soon;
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
}
