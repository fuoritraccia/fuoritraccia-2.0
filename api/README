# `api/` — funzioni serverless (Vercel)

Un file = un endpoint (`/api/<nome>`). Il sito le chiama come `/.netlify/functions/<nome>`:
il rewrite in `vercel.json` le gira su `/api/<nome>` (nome storico, da tenere finché non si
aggiornano tutti i chiamanti). Formato: `export default async function handler(req, res)`, moduli ESM.

| endpoint | a cosa serve | note |
|---|---|---|
| `gemini` | vecchio flusso: genera album con IA | sparirà con Scopri |
| `album-lookup` | vecchio flusso: classifica e verifica la richiesta | sparirà con Scopri |
| `cover` | copertine (iTunes, Cover Art Archive), con cache in `cover_cache` | in uso |
| `links` | link diretti Spotify/Apple | spento da `LINK_DIRETTI_ALBUM` in `src/data/features.js` |
| `weather` | meteo per la Home | vecchio flusso |
| `spotify/*` | collegamento Spotify dell'utente | in uso dal Profilo |
| `diag` | diagnostica temporanea | da verificare/rimuovere |

Le chiavi sono su Vercel (Settings → Environment Variables), mai nel codice.
