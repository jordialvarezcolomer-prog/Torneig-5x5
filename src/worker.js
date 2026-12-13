// Cloudflare Workers: /api/* passa per aquí; la resta són fitxers estàtics (carpeta public).
import { handleApi } from '../lib/d1.mjs';

export default {
  fetch(request, env) {
    const { pathname } = new URL(request.url);
    if (pathname.startsWith('/api/')) return handleApi(request, env);
    return env.ASSETS.fetch(request);
  },
};
