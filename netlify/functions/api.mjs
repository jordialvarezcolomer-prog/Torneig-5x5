import { getStore } from '@netlify/blobs';
import { createHandler } from '../../lib/handler.mjs';

const blobs = () => getStore({ name: 'tournaments', consistency: 'strong' });
const key = (slug) => `t/${slug}`;

const store = {
  get: (slug) => blobs().get(key(slug), { type: 'json' }),
  put: (t) => blobs().setJSON(key(t.slug), t),
  remove: (slug) => blobs().delete(key(slug)),
  async list() {
    const { blobs: items } = await blobs().list({ prefix: 't/' });
    return (await Promise.all(items.map((b) => blobs().get(b.key, { type: 'json' })))).filter(Boolean);
  },
};

export default createHandler({
  store,
  getPassword: () => process.env.ADMIN_PASSWORD,
  // Moltes persones consultant el mateix URL = una sola execució cada ~5 s.
  cdnHeaders: { 'netlify-cdn-cache-control': 'public, s-maxage=5' },
});

export const config = { path: '/api/*' };
