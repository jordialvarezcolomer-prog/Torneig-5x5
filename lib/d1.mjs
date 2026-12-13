// Emmagatzematge i entrada comuna per a Cloudflare (Pages Functions i Workers) amb D1 (binding "DB").
import { createHandler } from './handler.mjs';

let ready;
function init(db) {
  ready ||= db
    .prepare('CREATE TABLE IF NOT EXISTS tournaments (slug TEXT PRIMARY KEY, date TEXT, data TEXT NOT NULL)')
    .run();
  return ready;
}

function makeStore(db) {
  return {
    async get(slug) {
      const row = await db.prepare('SELECT data FROM tournaments WHERE slug = ?1').bind(slug).first();
      return row ? JSON.parse(row.data) : null;
    },
    async put(t) {
      await db
        .prepare('INSERT INTO tournaments (slug, date, data) VALUES (?1, ?2, ?3) ON CONFLICT(slug) DO UPDATE SET date = ?2, data = ?3')
        .bind(t.slug, t.date, JSON.stringify(t))
        .run();
    },
    async remove(slug) {
      await db.prepare('DELETE FROM tournaments WHERE slug = ?1').bind(slug).run();
    },
    async list() {
      const { results } = await db.prepare('SELECT data FROM tournaments').all();
      return results.map((r) => JSON.parse(r.data));
    },
  };
}

export async function handleApi(request, env) {
  if (!env.DB) {
    return new Response(JSON.stringify({ error: 'Falta la base de dades D1 (binding "DB") a Cloudflare' }), {
      status: 500,
      headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
    });
  }
  await init(env.DB);
  return createHandler({ store: makeStore(env.DB), getPassword: () => env.ADMIN_PASSWORD })(request);
}
