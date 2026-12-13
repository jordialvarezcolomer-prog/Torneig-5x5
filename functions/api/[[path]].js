// Cloudflare Pages Functions: serveix /api/* (binding D1 "DB" i secret ADMIN_PASSWORD).
import { handleApi } from '../../lib/d1.mjs';

export const onRequest = ({ request, env }) => handleApi(request, env);
