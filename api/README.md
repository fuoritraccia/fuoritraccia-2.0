# `api/` — funzioni serverless in formato Vercel

Copia gemella di `netlify/functions/`. Stesso sito, stesso codice client: cambia
solo l'involucro della funzione serverless, perché le due piattaforme hanno due
firme diverse.

| | Netlify | Vercel |
|---|---|---|
| cartella | `netlify/functions/` | `api/` |
| firma | `exports.handler = async (event, context)` | `export default async function handler(req, res)` |
| moduli | CommonJS (`require`) | ESM (`import`) — obbligatorio, `package.json` ha `"type": "module"` |
| metodo | `event.httpMethod` | `req.method` |
| body POST | `JSON.parse(event.body \|\| "{}")` | `req.body` (già parsato da Vercel; `readBody()` copre i casi stringa/Buffer) |
| query GET | `event.queryStringParameters` | `req.query` |
| risposta | `return { statusCode, headers, body }` | `res.setHeader(...); return res.status(code).send(body)` |

Le cinque funzioni sono duplicate una a una:

| endpoint | file Netlify | file Vercel |
|---|---|---|
| `gemini` | `netlify/functions/gemini.js` | `api/gemini.js` |
| `cover` | `netlify/functions/cover.js` | `api/cover.js` |
| `album-lookup` | `netlify/functions/album-lookup.js` | `api/album-lookup.js` |
| `discogs` | `netlify/functions/discogs.js` | `api/discogs.js` |
| `weather` | `netlify/functions/weather.js` | `api/weather.js` |

## Perché duplicate e non condivise

`netlify/functions/*.js` è CommonJS dentro un package `"type": "module"`: funziona
solo perché il bundler esbuild di Netlify lo tratta come tale. Un file ESM in
`api/` non può importarlo. Estrarre un modulo condiviso vorrebbe dire riscrivere
le funzioni Netlify — fuori scope, e il progetto già duplica codice fra funzioni
apposta (vedi CLAUDE.md, "Convenzioni").

**Se tocchi la logica di una funzione, replicala nell'altra copia.** Le due
versioni devono restituire lo stesso JSON per la stessa richiesta.

## Path lato client

Le isole React continuano a chiamare `/.netlify/functions/<nome>` — invariate.
Su Vercel il rewrite in `vercel.json` (`/.netlify/functions/:fn` → `/api/:fn`)
le fa atterrare sulla funzione giusta. Nessun rilevamento di piattaforma nel
bundle client, nessuna modifica ai `fetch` esistenti.

## Variabili d'ambiente

Le stesse di Netlify, da impostare anche nel progetto Vercel
(Settings → Environment Variables): `GEMINI_API_KEY`, `DISCOGS_TOKEN`,
`PUBLIC_SUPABASE_URL`, `PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`,
più `GEMINI_MODEL` se si vuole forzare un modello. Le due `PUBLIC_*` servono
anche al build (finiscono nel bundle client).

## Test di parità

`node scripts/compare-functions.mjs` invoca in-process l'handler Netlify e
quello Vercel con la stessa richiesta e confronta status, header e corpo.
