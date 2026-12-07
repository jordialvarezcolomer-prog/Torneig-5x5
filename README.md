# Torneig 5x5 · Growth Project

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
