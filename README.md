# Growth Project 5x5

Web de resultats en directe (mòbil primer) per als torneigs 5x5. Sense base de dades externa:
Netlify Functions + Netlify Blobs. Només qui té la contrasenya pot editar.

- `/` — llista de dies; `/?t=<dia>` — partits, classificació i quadre d'un dia (s'actualitza sol cada 8 s).
- `/admin` — panell protegit: començar/pausar/acabar partits, marcador en viu, crear dies nous.

## Posar-ho en marxa
1. Netlify → *Add new site → Import from GitHub* → aquest repositori (no cal cap build command).
2. *Site configuration → Environment variables* → afegeix `ADMIN_PASSWORD` amb la teva contrasenya. Torna a desplegar.
3. Entra a `https://<el-teu-lloc>.netlify.app/admin`, entra amb la contrasenya i crea el dia.
4. `npm install && npm run qr -- https://<el-teu-lloc>.netlify.app` genera `qr/qr.png` i `qr/qr.svg`.

## Tres dies
A l'admin, **+ Nou dia** crea un torneig independent (equips, horaris i calendari) en segons.
Cada dia té el seu enllaç; el QR porta a la llista i la gent tria el dia.

## Desenvolupament
`npm test` — tests de la lògica (classificació, desempats, quadre, cronòmetre).

## Desplegar a Cloudflare Pages (alternativa a Netlify)
1. Cloudflare → *Workers & Pages → Create → Pages → Connect to Git* → aquest repositori.
2. Build command: buit. **Build output directory: `public`**.
3. Crea una base de dades *Storage & Databases → D1 SQL database* (p. ex. `torneig`) i, al projecte, *Settings → Bindings → Add → D1 database* amb el nom de variable **`DB`**.
4. *Settings → Variables and Secrets* → afegeix `ADMIN_PASSWORD` (tipus *Secret*).
5. Torna a desplegar. La taula es crea sola la primera vegada.

### Variant «Workers» (el flux nou de Cloudflare, `npx wrangler deploy`)
El fitxer `wrangler.jsonc` ja ho deixa llest: `src/worker.js` serveix `/api/*` i la carpeta `public` són els fitxers estàtics. La base de dades D1 `DB` es crea sola en desplegar. Només cal afegir el *Secret* `ADMIN_PASSWORD` (*Settings → Variables and Secrets*).

La lògica de l'API és a `lib/handler.mjs` i la comparteixen Netlify (`netlify/functions/api.mjs`) i Cloudflare (`functions/api/[[path]].js`).
