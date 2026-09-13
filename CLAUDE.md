# FUORITRACCIA — CLAUDE.md

Guida di ripresa lavoro per Claude Code (o chiunque altro) su questo progetto, scritta per non richiedere contesto pregresso. Il progetto passa da qui a VS Code: questo file è la memoria condivisa.

> `README.md` è **obsoleto** (tema scuro, accento dinamico, ecc.): ignoralo per palette/font/componenti.

> **Redesign strutturale fatto (2026).** L'app è passata da "collage da negozio di dischi" (angoli vivi, ombre dure, retino, washi tape) a "Spotify calmo, etica opposta": tema chiaro caldo, angoli arrotondati ovunque, profondità dal contrasto di superficie, copertine grandi, niente collage tranne la striscia "Sorprendimi". Navigazione a 4 voci (Home, Scopri, Libreria, Profilo). **`DESIGN_PRINCIPLES.md`** è stato riscritto su questa direzione: leggilo prima di toccare qualunque schermata. `tailwind.config.cjs` + `src/styles/global.css` restano la fonte di verità tecnica dei token.

## Cos'è

Sito di scoperta musicale: l'utente scrive una richiesta libera o sceglie una delle 8 atmosfere fisse, riceve 3 album (mai singoli) generati da Gemini e verificati su Discogs. Dietro, per le richieste vaghe, ci sono due fasi: prima le direzioni musicali, poi i dischi (vedi Convenzioni). Estetica: tema unico chiaro e caldo (carta vintage anni 70), densità bassa, copertina protagonista di ogni card. Nessuna modalità scura.

## Stack e architettura

- **Astro 4** (SSG, `astro build` → `dist/`) + **React 18** per le parti interattive, montate come isole (`client:load` / `client:idle`) dentro pagine `.astro`.
- **Tailwind 3** (`@astrojs/tailwind`, `applyBaseStyles:false` — il reset/base arriva dalla direttiva `@tailwind base` dentro `src/styles/global.css`, non dall'integrazione).
- **Funzioni serverless** — backend leggero: proxy verso Gemini/Discogs/iTunes/MusicBrainz/Open-Meteo, tengono le chiavi fuori dal client. Esistono **in due copie gemelle** (vedi "Deploy — Vercel" qui sotto): `api/*.js` (ESM, `export default handler(req, res)`) — **è questa che gira in produzione** — e `netlify/functions/*.js` (CommonJS, `exports.handler`), rimasta in stand-by dopo la dismissione di Netlify.
- **Supabase**: login (Google OAuth), Collezione **e Preferiti**. Senza `PUBLIC_SUPABASE_URL`/`PUBLIC_SUPABASE_ANON_KEY` il sito si sfoglia tutto (Home, Scopri, ricerche, overlay) ma **non si salva niente**: niente login, niente Preferiti, niente Collezione (vedi `src/lib/supabase.js`, flag `isSupabaseConfigured`). Non è più "identico senza": prima i Preferiti cadevano su localStorage, adesso quel percorso non esiste più.
- **Hosting**: **Vercel** (`vercel.json`), unica piattaforma che serve il sito — produzione su `fuoritracciastudio.vercel.app`. Netlify non ospita più niente: è rimasto solo come redirect verso quel dominio. Restano in repo `netlify.toml` e `netlify/functions/` (vedi sotto).

### Deploy — Vercel (e l'eredità Netlify)

**Il sito gira su Vercel e basta**, su `fuoritracciastudio.vercel.app`. Netlify è stato
dismesso: quel che resta lì è un redirect verso il dominio Vercel, nessuna build e nessuna
function in esecuzione.

In repo però sopravvivono **due copie di ogni funzione serverless**, perché le due firme sono
incompatibili. Solo `api/*.js` è vivo; `netlify/functions/*.js` non serve più traffico. È
codice in stand-by, non morto: tenerlo allineato costa poco (`npm run test:parity`) ed è la
via di uscita se un giorno si torna indietro o si affianca un'altra piattaforma. **Se si
decide di eliminarlo, vanno via insieme `netlify.toml`, `public/_redirects`, lo script
`test:parity` e `api/README.md`** — è una decisione aperta in Roadmap, non farla di
iniziativa.

Attenzione a una trappola: la copia Netlify è quella che si legge più volentieri perché è
CommonJS e si carica in un test con un `require`. **La verità di produzione è `api/*.js`.**
Un difetto corretto solo nella copia Netlify non arriva agli utenti.

| | Netlify | Vercel |
|---|---|---|
| cartella | `netlify/functions/` | `api/` |
| firma | `exports.handler = async (event, context)` | `export default async function handler(req, res)` |
| moduli | CommonJS (`require`) | ESM (`import`) — obbligatorio, `package.json` ha `"type": "module"` |
| metodo / query / body | `event.httpMethod` · `event.queryStringParameters` · `JSON.parse(event.body)` | `req.method` · `req.query` · `req.body` (già parsato) |
| risposta | `return { statusCode, headers, body }` | `res.setHeader(...)` + `res.status().send()` |

Le due copie **non sono condivise**: `netlify/functions/*.js` è CommonJS dentro un package
`"type": "module"`, quindi un file ESM in `api/` non può importarlo. **Se tocchi la logica di
una funzione, replicala nell'altra copia** e verifica con `npm run test:parity`. Dettagli in
`api/README.md`.

Il **client chiama ancora `/.netlify/functions/<nome>`** ovunque, e non è un residuo da
correggere: è solo un nome di percorso. Il rewrite `/.netlify/functions/:fn` → `/api/:fn` in
`vercel.json` lo gira sulla funzione giusta. Cambiarlo vorrebbe dire toccare ogni isola per
zero guadagno, quindi si lascia. Le variabili d'ambiente si impostano **su Vercel** (Settings
→ Environment Variables): è l'unica dashboard che conta.

`public/_redirects` (rotte storiche in formato Netlify) è ormai **un file statico inerte**:
quei redirect li fa il blocco `redirects` di `vercel.json`, che è la copia che conta.

**Come comunicano i tre livelli:**
1. Un'isola React fa `fetch("/.netlify/functions/<nome>", {...})` (path relativo, mai chiamate dirette a servizi esterni dal browser). Su Vercel il rewrite lo gira su `/api/<nome>`: il codice client è identico sulle due piattaforme.
2. La function valida l'input, chiama l'API esterna che le compete, normalizza la risposta, ritorna `{statusCode, headers: {CORS...}, body: JSON.stringify(...)}`.
3. Il client fa `res.json()`, applica eventuale enforcement/filtri lato client (es. `pin`/`exclude` album in `ScopriApp.jsx`), aggiorna lo stato React.

Le pagine Astro sono guscio statico (SEO, `<head>`, nav, layout); tutta l'interattività vive nelle isole sotto `src/components/islands/`.

## Struttura cartelle

```
src/
  components/            Header.astro (top-bar solo mobile), Footer.astro (solo desktop),
                         SideNav.astro (sidebar desktop), BottomNav.astro (barra fissa mobile),
                         NavItems.astro (voci nav condivise) — chrome, non isole
    islands/*.jsx         componenti React interattivi (client:load/idle)
  layouts/BaseLayout.astro  <head>, font, ViewTransitions; prop `immersive` (solo /scopri) —
                         salta .app-shell/nav e monta lo stage a schermo intero. Monta
                         AlbumDetailOverlay + AuthBridge globali in entrambi i casi.
  pages/*.astro          routing basato su file: index (=Home, HomeApp), scopri (=evento
                         immersivo, ScopriApp — qui vive tutta la ricerca), libreria,
                         profilo, statiche. Vecchie rotte → redirect nel blocco
                         `redirects` di vercel.json
  data/*.js              dati statici puri: atmospheres, genres, featured pool, nav,
                         features (interruttori di visibilità, vedi Convenzioni)
  lib/*.js               wrapper con side-effect (Supabase, localStorage, fetch).
                         `coverCache.js` = cache client delle copertine, viva per
                         tutta la navigazione (vedi Convenzioni)
  hooks/useAuth.js        hook condiviso sullo stato auth
  hooks/useFavorites.js   hook condiviso sui preferiti dell'account (tabella `favorites`)
                         `lib/spotify.js` = stato del collegamento (cache per utente)
                         + `playAlbum()`
  styles/global.css       token CSS, .card / .row-scroll / .app-shell / overlay, reduced-motion
api/*.js                 backend VIVO (Vercel): gemini, cover, album-lookup, weather, discogs
netlify/functions/*.js   le stesse cinque in formato Netlify — in stand-by, non servono traffico
api/spotify/*.js         OAuth + riproduzione Spotify — solo Vercel, nessun gemello.
                         `_refreshToken.js` NON e' un endpoint: il prefisso `_` lo
                         esclude dal routing di Vercel (vedi Convenzioni)
api/README.md            dettagli sulle due copie
scripts/compare-functions.mjs  test di parità fra le due copie (`npm run test:parity`)
scripts/check-favorites.mjs    stato della tabella `favorites` (`npm run check:favorites`)
scripts/backfill-favorite-covers.mjs  riempie le `cover_url` mancanti (`npm run backfill:covers`)
supabase/migrations/*.sql  DDL — da eseguire manualmente nel SQL Editor Supabase, non c'è un runner
vercel.json              config di deploy in uso · netlify.toml  eredità, Netlify ora solo redirect
```

**Componenti card riusati ovunque:** `AlbumCover.jsx` (copertina: spazio riservato, skeleton,
dissolvenza; le prime non aspettano, le altre scaglionate — vedi Convenzioni),
`MediaCard.jsx` (card cover-forward → apre l'overlay via evento `ft:open-album`, usata da
`HomeApp`/Libreria), `CardRow.jsx` (riga orizzontale con snap, solo `HomeApp`), `GenreTile.jsx`
(tile cromatica → link, sempre verso `/scopri?...`), `AlbumDetailOverlay.jsx` (schermata
dettaglio globale: cover, salva, ascolta, pannello IA + chat).

**Solo nell'evento `/scopri`:** `VinylLoader.jsx` (attesa risultati: disco che ruota, puntina
che scende/sale — non uno skeleton), `ScopriResultCard.jsx` (risultato: copertina grande,
poi anno · genere in `font-mono`, titolo, artista. Tutte della stessa dimensione).

## Stato attuale

### Navigazione e struttura (post-redesign)
- **3 voci in nav** (Home, Scopri, Libreria — non 4: il Profilo si apre dall'avatar in
  `AuthButton`, non dalla nav) + le pagine `/` e `/scopri`. Bottom nav fissa su mobile
  (`BottomNav.astro`, la voce "Scopri" è un disco accent in rilievo — vedi Convenzioni),
  sidebar su desktop (`SideNav.astro`), voci da `src/data/nav.js`. Vecchie rotte redirette
  in `public/_redirects` (`/salvati`→`/libreria`, `/collezione`→`/libreria?tab=collezione`,
  `/impostazioni`→`/profilo`, `/generi`→`/scopri`) e in `vercel.json` (stesse rotte, formato
  Vercel — vedi "Doppio deploy" più su).
- **Home** (`index.astro` → `HomeApp.jsx`): superficie leggera, **nessuna chiamata a
  Gemini/Discogs**. Titolo di saluto + barra di ricerca compatta (che lancia l'evento su
  `/scopri`, non cerca in-place) + righe orizzontali ("Consigli per \<momento\>" da
  data/ora/meteo, "Consigliati per te" stabile 24h, "Salvati di recente", "Atmosfere",
  "Esplora per genere", "I monoliti"). Ogni riga che avvia una ricerca linka a `/scopri?...`.
  **Saluto**: alla prima visita (flag `fuoritraccia_home_seen`) il titolo è "Benvenuto" + un
  paragrafo editoriale sopra la barra di ricerca — nessun popup, nessun tutorial, compare
  una volta sola. Dalle visite dopo: saluto orario (`GREETING[ctx.slot]`) o "Bentornato"
  (~30% dei caricamenti), col nome quando `useAuth()` lo conosce → "Buonasera, Davide". Mai
  l'email come nome.
- **Scopri** (`scopri.astro` → `ScopriApp.jsx`, `BaseLayout` con `immersive`): l'**evento**
  a schermo intero — qui vive tutta la ricerca (era in `SearchApp.jsx`, rimosso, che stava
  su `/`; la logica non è cambiata, si è solo spostata di file). Nessuna chrome di
  navigazione: X in alto a sinistra sempre visibile, swipe verso il basso ed Esc chiudono
  verso `/` (`window.location.href = "/"`, una navigazione vera, non un reset locale).
  Stato **idle** (nessun parametro in URL, es. tap sulla voce "Scopri" della bottom nav):
  barra di ricerca, "Fidati della puntina", le 8 atmosfere in griglia. Stato **attivo**
  (arrivo con `?mood=`/`?atmo=`/`?r=`/`?source=` già in URL — tap su un'atmosfera/genere in
  Home, "I monoliti", la barra di Home — oppure dopo una ricerca fatta qui): sottofiltri
  fissi in alto, `VinylLoader` durante l'attesa, e i tre `ScopriResultCard` in griglia —
  **tutti della stessa dimensione**, tre in riga da `sm` in su, uno sotto l'altro su mobile.
  Nessuna card "principale" più grande: sono tre proposte pari. Il fondo è la stessa carta
  del resto del sito: a distinguere l'evento sono lo schermo pieno senza chrome e la
  transizione con cui ci si entra, non un tema diverso.
- **Strumento atmosfere / sorgente dei risultati** (dentro `ScopriApp.jsx`): ogni ricerca ha
  una `source` — `web` (default: Gemini genera album nuovi, verifica Discogs) o `favorites`
  (Gemini sceglie **solo dai preferiti salvati**, `verifyAlbums:false`, enforcement client che
  interseca coi salvati reali). In modalità `favorites` i sottofiltri IA lasciano il posto
  alle **pill delle 8 atmosfere** (affinamento tra i salvati). Param URL: `?atmo=<key>` e/o
  `?source=favorites`.
  **Il toggle "Nuove scoperte / Dai tuoi salvati" sopra i risultati è nascosto**
  (`MOSTRA_TOGGLE_SORGENTE` in `src/data/features.js`, spento il 2026-09-13 su richiesta:
  la modalità non è in uso adesso). Non è stato rimosso niente: `source:"favorites"` resta
  un percorso completo, raggiungibile da Libreria → "Scegli per me". Restano visibili anche
  le vie d'uscita verso le nuove scoperte dentro gli stati "non hai salvati" / "accedi" —
  chi arriva da Libreria deve poter uscire.
- **Sottofiltri (modalità web) = toggle cumulativi**: tap per attivare, tap per disattivare;
  più vincoli attivi si combinano nel prompt IA (`filterClause()` → "rispetta INSIEME…").
  Stato in `activeFilters` (string[]), riproposto in `history.state`. Le proposte di Gemini
  (`subfilters`) escludono i vincoli già attivi. Ultimo chip = **"+ altro"**: diventa un
  input a pillola (`ChipInput` + `.ft-chip-input`), il testo digitato entra in `activeFilters`
  come gli altri. Nessun reset: per ripartire pulito si torna in `/scopri`. Cambiare `source`
  azzera i vincoli (concetto solo-web).
- **Libreria** (`libreria.astro` → `LibraryTabs.jsx`): due tab, `?tab=preferiti|collezione`.
  **Dati separati, due tabelle Supabase**: Preferiti = `LibraryApp.jsx` (tabella
  `favorites`), Collezione = `CollectionApp.jsx` (`collection_items`). Non vanno mischiate:
  i Preferiti sono album da ricordare, la Collezione dischi fisici posseduti (formato,
  condizione, prezzo, stampa Discogs). Le card aprono l'overlay di dettaglio. "Scegli per me"
  (Preferiti) è un link a `/scopri?source=favorites` — **nessuna soglia minima di salvati**.
  In cima alla tab Preferiti c'è `LibrarySearchAdd.jsx`: ricerca album (Discogs `master-search`)
  e "Aggiungi" diretto (`requireAuth` + `addFavorite`), senza passare da `/scopri`.
  **Da sloggati la tab non mostra card**: invito ad accedere, mai contenuti residui.
- **Profilo** (`profilo.astro` → `ProfilePanel.jsx`): blocco account (login/logout Google)
  + `SettingsPanel.jsx` (lingua, connessione Discogs `#discogs`, placeholder streaming).
  La sezione Spotify c'è ma è **nascosta** (`MOSTRA_SPOTIFY`): intera, titolo compreso —
  "collega per ascoltare senza uscire" senza il bottone sarebbe una promessa senza porta.
- **Overlay dettaglio album** (`AlbumDetailOverlay.jsx`, montato in BaseLayout): qualsiasi
  card lo apre con `ft:open-album`. Contiene cover, salva, link "Apri su" (escono dal sito)
  e — **oggi nascosto** — "Riproduci su Spotify" (audio senza uscire), pannello IA
  (`AlbumInfoPanel`) + chat. Apre con `history.pushState({ftOverlay:true})` così il tasto
  indietro lo chiude senza toccare la history di `ScopriApp` (che ora ignora `ftOverlay`).

### Invariato dal redesign
- **Riconoscimento intento**: `detectSimilarity()` / `looksLikeTitle()` in `ScopriApp.jsx`,
  poi `album-lookup` che classifica in **tre** modalità: `exact` (un disco preciso, verificato
  su Discogs), **`artist`** (la produzione di un artista: "album di X", "dischi di X",
  "discografia di X", "il meglio di X", o anche il solo nome) e `mood` (tutto il resto).
  La modalità `artist` è arrivata tardi, e la sua assenza era un buco serio: "album di
  Calcutta" cadeva fra i mood e veniva trattato come uno stato d'animo, restituendo dischi
  senza alcun rapporto con l'artista chiesto. Il client filtra anche sul nome
  (`artistOnly` in `runSearch`), perché **Discogs verifica che il disco ESISTA, non che sia
  di quell'artista**: cercando "artista titolo" un accostamento sbagliato può passare.
- **Copertine**: sempre lato server da `cover.js`. Cache Supabase, poi **iTunes, MusicBrainz/CAA
  e Last.fm chiamate in parallelo**; matching Dice ≥ 0.85 per tutte e tre. La priorità è **per
  fonte, non per chi risponde prima**: iTunes → Cover Art Archive → Last.fm (iTunes ha le
  immagini più pulite e di risoluzione più costante; Last.fm serve a coprire i buchi). Il caso
  peggiore passa dalla somma delle tre attese al massimo fra le tre. Per il lato client —
  priorità, `srcset`, copertine salvate nei preferiti — vedi Convenzioni: quella parte non è
  più "invariata dal redesign".
- **Meteo contestuale**: `weather.js` + geolocalizzazione opt-in (mai all'avvio).
- **Collezione**: CRUD Supabase (`collection_items`), ricerca Discogs (`CollectionAddFlow`),
  import Excel/CSV (`CollectionImport`, `xlsx`, batch 500), sync Discogs (`CollectionSync`).
  I 5 modali Collezione non sono ancora ridisegnati in alta fedeltà (usano lo shim di
  leggibilità in `global.css`).
- **Auth**: Google OAuth. `requireAuth({type,payload,run})` → `AuthBridge.jsx` riesegue dopo
  login. Gestisce solo `type:"save-favorite"`. **Non esegue mai `run` senza utente**: non
  c'è più il ramo che, con Supabase non configurato, lasciava passare il salvataggio in
  anonimo. Chi chiama deve disabilitare il pulsante quando `canSave()` è false.
- Cache copertine Supabase (`cover_cache`, migration `0004`): funzionante e verificata contro
  il database reale. **Il campo `cache` nella risposta di `cover` dice che fine ha fatto**:
  `hit` | `miss` | `off` (manca `SUPABASE_SERVICE_ROLE_KEY` o il modulo) | `errore-lettura` |
  `errore-scrittura`. Si legge dal pannello Rete del browser, senza accedere a nessuna
  dashboard.

### Codice morto (non importato — verificato con grep)
- `src/components/islands/MoodMarquee.jsx`
- `src/components/islands/AlbumChat.jsx` (era usato da `LibraryApp`; ora "Scegli per me"
  è un link a `/scopri?source=favorites`). `AlbumChatThread.jsx` è ancora vivo, usato
  dall'overlay.

Non cancellarli senza chiedere.

**`LibraryTeaser.jsx` è stato cancellato** (2026-09-12), con `libraryStats` e
`LIBRARY_UNLOCK_THRESHOLD` in `lib/library.js`, che esistevano solo per lui. Era l'ultimo
pezzo di interfaccia pre-redesign rimasto: tema scuro, `rounded-xl`, link a `/salvati`, la
soglia dei 50 salvati abbandonata. **Lezione da tenere**: il codice morto non è gratis. Quel
file importava `getLibrary`, sparito quando i preferiti sono passati sull'account, e
`astro build` non se n'è accorto perché nessuno lo importava — ma lo scanner di dipendenze di
Vite in dev legge **tutto** `src/`, anche i file orfani, e ha impedito l'avvio di
`vercel dev`. Un file morto con un import rotto rompe l'ambiente di sviluppo, non la build.

## Convenzioni

- **Nascondere una funzione = un flag, non cancellare il codice.**
  `src/data/features.js` tiene gli interruttori di visibilità (oggi:
  `MOSTRA_TOGGLE_SORGENTE`, `MOSTRA_SPOTIFY`, entrambi `false`). **Un flag per
  funzione, non per bottone**: Spotify ne ha uno solo che copre sia il play
  nell'overlay sia la sezione in Profilo, perché mezza funzione accesa (collegare un
  account per una riproduzione che non c'è) non deve essere uno stato raggiungibile
  per distrazione — ci siamo passati, per un commit. Serve a togliere una
  funzione dall'interfaccia lasciando vivo, importato e compilato il codice che ci sta
  dietro. Non è pignoleria: qui il codice orfano ha già rotto l'ambiente di sviluppo una
  volta (`LibraryTeaser.jsx`, vedi "Codice morto"), perché un file che nessuno importa più
  non lo controlla nessuno e il suo primo import rotto si scopre quando `vercel dev` si
  rifiuta di partire. Con un flag il percorso resta sotto build e sotto test. Per
  riaccendere: `true`, e basta.
- **Naming file**: `PascalCase.jsx` per isole React, `PascalCase.astro` per componenti/pagine Astro, `camelCase.js` per `lib/`/`data/`/`hooks/`.
- **Isole vs lib**: `data/*.js` = solo dati/costanti, zero side-effect, zero fetch. `lib/*.js` = wrapper con side-effect (localStorage, Supabase, fetch). Le isole in `components/islands/` orchestrano UI + chiamano `lib/`.
- **La verifica Discogs prova per gradi, e non è pedanteria.** `verifyWithDiscogs` in
  `gemini.js` tenta **master e poi release**, e per ciascuno anche il titolo **senza le code
  fra parentesi**. Ogni grado nasce da un disco vero che veniva buttato:
  *Gazzelle — Superbattito* dà 0 risultati fra i master e 2 fra le release (l'indie italiano
  su Discogs spesso esiste solo come release); *Frah Quintale — "Banzai (Lato A)"* dà 0,
  perché il disco vero è *(Lato Blu)* e su Discogs l'album è semplicemente *Banzai*.
  Cercando solo i master e solo la stringa intera si tornava con **un risultato su tre**.
  Misurato su 8 dischi veri e 4 inventati: nessun falso scarto, nessun falso passaggio —
  chi tocca questa funzione rifaccia quella misura, perché allentarla troppo rompe la
  garanzia "mai un album non verificato".
  Un errore di rete o un rate limit **non** è una prova di inesistenza: in quel caso il disco
  si tiene. Costo: fino a 4 interrogazioni per album inesistente, e si paga solo lì.
- **Funzioni Netlify**: CommonJS (`exports.handler = async (event) => {...}`), oggetto `CORS` con gli header ripetuto in ogni file (non condiviso), branch `OPTIONS` sempre per primo, `JSON.parse(event.body || "{}")` in try/catch, risposta sempre `{statusCode, headers, body: JSON.stringify(...)}`. **Codice duplicato tra funzioni apposta** (es. `normalize()`/Dice-similarity in sia `cover.js` sia `album-lookup.js`): Netlify tratta ogni file in `netlify/functions/` come una function a sé, un modulo condiviso richiederebbe una sottocartella `_`-prefixata (non ancora fatto).
- **Dipendenze npm nelle funzioni Vercel: import STATICO.** `@vercel/nft` traccia le
  dipendenze al build guardando gli import; un `await import("...")` dentro una funzione può
  sfuggirgli e il modulo non finisce nel bundle. Su `api/cover.js` questo spegneva la cache
  copertine in silenzio. Nelle funzioni Netlify il `require` in cima va bene (lo bundla
  esbuild), in quelle Vercel serve l'`import` in testa al file.
- **Backend nuovo = `api/*.js`, mai `src/pages/api/`.** Una route Astro (`export const GET:
  APIRoute`) in un sito SSG viene eseguita **al build**, e il suo esito congelato in un file
  statico: `request.headers` è vuota, `url.searchParams` è vuota, e ogni utente riceve per
  sempre la stessa risposta. Provato: `src/pages/api/spotify/login.ts` generava un
  `dist/api/spotify/login` contenente la parola `Unauthorized`, e il callback una pagina di
  meta-refresh verso `?spotify_error=missing_params` col dominio di `astro.config` incollato
  dentro. Farlo funzionare richiederebbe `output: 'hybrid'` + adapter Vercel, cioè un cambio
  di architettura. Le funzioni in `api/` girano a ogni richiesta e non richiedono niente.
- **Helper condivisi dentro `api/`: prefisso `_`.** Su Vercel **ogni** file in `api/` diventa
  una route — un modulo di utilità ci finirebbe esposto al mondo. I file che iniziano con
  underscore sono esclusi dal routing: è così che vive `api/spotify/_refreshToken.js`, che
  maneggia il refresh token. Verificato sul campo, non dato per scontato: il file esiste ma
  `/api/spotify/_refreshToken` risponde 404. (Lo stesso trucco varrebbe per una sottocartella
  `_`-prefixata lato Netlify, mai fatta perché lì le funzioni restano duplicate apposta.)
- **`process.env`, non `import.meta.env`, dentro le funzioni.** `import.meta.env` la
  sostituisce Vite al build: non legge le variabili a runtime e, per un segreto, è la forma
  che rischia di finire in un bundle. Vale in particolare per `SPOTIFY_CLIENT_SECRET`.
- **`api/spotify/*` non ha il gemello Netlify.** La regola delle due copie vale per le cinque
  funzioni storiche; questo flusso nasce dopo la dismissione di Netlify e vive solo su Vercel.
  Il client lo chiama a `/api/spotify/<nome>` diretto, non via `/.netlify/functions/`.
  `test:parity` non lo tocca (i casi sono una lista esplicita, non un'enumerazione di file).
- **Errori Supabase: `error` va guardato.** supabase-js **non lancia** sugli errori PostgREST,
  li restituisce in `{ data, error }`. Un try/catch attorno a una query intercetta solo i
  guasti di rete: se non si ispeziona `error`, un permesso negato o uno schema mancante
  passano invisibili. È stato il difetto che ha tenuto in piedi per settimane il falso
  problema "la cache copertine non scrive".
- **Funzioni Vercel** (`api/*.js`): ESM (`export default async function handler(req, res)`),
  stesso oggetto `CORS` ripetuto, stesso branch `OPTIONS` per primo, helper `json(res, ...)` e
  `readBody(req)` locali a ogni file. **Ogni file è la copia gemella di quello omonimo in
  `netlify/functions/`**: stessa logica riga per riga, cambia solo l'involucro. Toccarne una
  e non l'altra è un bug — `npm run test:parity` lo intercetta.
- **Card → dettaglio**: ogni card cover-forward (`MediaCard` in Home/Libreria,
  `ScopriResultCard` nei risultati di `ScopriApp`) apre l'overlay globale con
  `window.dispatchEvent(new CustomEvent("ft:open-album", { detail:{ album } }))`.
  L'accordion in-place delle card è stato rimosso. `.card-accordion` in `global.css` resta
  **solo** per il "Chiedi a FUORITRACCIA" dentro `AlbumInfoPanel`.
- **Preferiti = account, mai il browser.** Sorgente unica `src/lib/library.js`: store a
  livello di modulo (stesso schema di `auth.js`) sopra la tabella `favorites`, letto dalle
  isole con `useFavorites()`. Lo store è agganciato a `subscribeAuth`: al logout `items` si
  svuota **in modo sincrono**, e ogni superficie che lo osserva (Libreria, Home, overlay) si
  ripulisce da sola — non serve ascoltare il logout nei componenti. Niente localStorage:
  la vecchia chiave `fuoritraccia_library` viene rimossa una volta all'avvio e mai più
  scritta. Chi salva passa da `requireAuth` e gestisce l'errore: la scrittura è di rete,
  può fallire, e il pulsante non deve mentire.
- **Righe orizzontali**: `CardRow` + utility `.row-scroll` (flex + scroll-snap + scrollbar
  nascosta) — solo in `HomeApp.jsx`. Restano orizzontali anche su desktop — è la cifra
  "scaffale". I chip (sottofiltri IA, pill atmosfera) usano `ChipRow`/`Chip` in
  `ScopriApp.jsx`, stesso pattern `.row-scroll` + `.row-fade`. Chip selezionato =
  `bg-accent text-accent-ink` (mai il blu, non è in palette); non selezionato =
  `bg-paper-sunk` + bordo 1px. Il gradiente di `.row-fade::after` è `top:0 / bottom:0` —
  deve coprire esattamente l'altezza della riga, non di più.
- **L'evento `/scopri`**: `BaseLayout` con `immersive` salta tutta la chrome (SideNav/Header/
  BottomNav/Footer) e monta un `<main transition:name="scopri-stage">` con la sua coppia di
  keyframes (`ft-scopri-rise`/`-fall`, in `global.css`) — non quelli generici di
  `main-content` (`ft-slide-in`/`-out`). Un solo gesto fisico, sempre lo stesso, a
  prescindere da dove porta l'altro lato della transizione: entra sempre da sotto, esce
  sempre verso sotto. `AlbumDetailOverlay`/`AuthBridge` restano montati anche qui (sono fuori
  dal ramo `immersive`). Uscita (X sempre visibile, swipe verso il basso, Esc) →
  `window.location.href = "/"`, **mai** un reset di stato locale: `/` e `/scopri` sono pagine
  diverse adesso.
- **La Home non deve ripartire da zero tornandoci.** Le View Transitions smontano e
  rimontano le isole a ogni cambio pagina, ma **non ricaricano il contesto JS**: lo stato a
  livello di MODULO sopravvive alla navigazione, ed è l'unico aggancio possibile, perché
  `transition:persist` qui non serve a niente (conserva un nodo solo se esiste in entrambe
  le pagine dello swap, e `HomeApp` esiste solo su `/`). Tre cose ci si appoggiano:
  `src/lib/coverCache.js` (copertine già risolte, esiti negativi compresi, con appoggio su
  `sessionStorage`), `liveNowCache` in `HomeApp` e il flag `staggerGiaVisto`.
  **Attenzione a `pickFeatured`: non è idempotente.** Scrive i propri pick nella memoria
  "mostrati di recente" e all'inizio la rilegge per penalizzarli, quindi due chiamate con lo
  stesso contesto danno due elenchi diversi. Per questo la riga "Consigli per <momento>" va
  calcolata una volta per contesto e poi tenuta. Coperto da `npm run test:home`.
- **Schermata di benvenuto** (`WelcomeSplash.astro`): markup statico, **non** un'isola —
  se la montasse React si vedrebbe la pagina per un istante prima dello splash. La decide
  uno script classico in `<head>` (`sessionStorage`, una volta per sessione) prima del primo
  paint. Se ne va quando la Home ha davvero qualcosa (`ft:home-ready` da `HomeApp` + 4
  `ft:cover-settled` da `AlbumCover`), con minimo 600ms e tetto 2500ms. **Il tetto non è
  opzionale**: senza, un segnale che non arriva lascerebbe il sito coperto per sempre.
  Coperto da `npm run test:splash`. Lo slot per il simbolo del marchio è già lì, vuoto.
- **`.scopri-stage` vuole `height`, non `min-height`.** È la riga più fragile di tutto
  l'evento: con `min-height` l'elemento cresce fino all'altezza del contenuto, quindi non
  scrolla mai (scrolla il body) e da lì nascono DUE bug che sembrano scollegati — lo
  swipe-to-close si arma ovunque perché `scrollTop` resta 0 per sempre, e la transizione
  diventa `translateY(100%)` di ~1800px invece di uno schermo, che a occhio sembra uno
  scroll qualunque. Coperto da `npm run test:swipe`.
- **La pagina sotto durante l'apertura di `/scopri`**: deve restare **ferma** (è la
  custodia), non scivolare di lato con lo slide generico. `transition:animate` è statico per
  pagina e non sa dove stai andando, quindi lo script di shell in `BaseLayout` marca `<html>`
  con `data-ft-transition="scopri-open"|"scopri-close"` prima dello swap, e due regole in
  `global.css` (`ft-scopri-under-out`/`-in`) scavalcano quelle di Astro. Vincono perché Astro
  genera le sue dentro `@layer astro` e queste sono senza layer — **non metterle in un
  layer**. Il marcatore va tolto su `astro:page-load`, o la navigazione dopo eredita il
  trattamento sbagliato.
- **Tile che vivono già nella pagina di destinazione**: le atmosfere nello stato idle di
  `/scopri` usano `onSelect` di `GenreTile` (chiama `runSearch` e annulla la navigazione)
  invece di navigare. Navigare vorrebbe dire far cadere e risalire lo stage per una ricerca
  che è in-place. L'`href` resta comunque, per tasto destro e crawler.
- **Campi di testo — 16px reali (anti-zoom iOS)**: Safari iOS zooma sui campi con font-size
  < 16px al focus. Regola base in `global.css` (`input/textarea/select { font-size:16px }`) +
  **niente utility `text-*` sub-16px sugli `<input>`** delle superfici ridisegnate (si tengono
  compatti con padding/altezza). Dove 16px sarebbero sproporzionati (chip "+ altro") →
  `.ft-chip-input` / `.ft-chip-input-wrap`: 16px reali + `transform: scale(.8125)` + wrapper
  compensato. Mai `user-scalable=no` nel viewport. Focus dei campi: `rgba(36,28,21,.35)`, mai
  l'arancio (`.ft-searchfield` sposta il focus sul contenitore a pillola via `focus-within`).
- **Le due fasi di `/scopri`, e quando NON si applicano.** Con temperature 0.0 e una sola
  domanda "dammi 3 album", il modello si ferma sempre sul centroide più ovvio: per "giornata
  al mare" usciva l'estate radiofonica e mai il reggae. Ora una chiamata piccola chiede sei
  **direzioni musicali** (`DIRECTIONS_SYSTEM`), se ne pescano **tre a caso** e la chiamata
  vera chiede un album per ciascuna. La diversità diventa un vincolo scritto nella domanda
  invece di una speranza affidata al prompt.
  Le direzioni di ogni atmosfera stanno in `direzioniCache` (livello di modulo, come
  `coverCache`): dal secondo tap in poi la chiamata in più sparisce, e la varietà resta
  perché la casualità sta in **quali tre** si pescano.
  **Si attivano solo se la richiesta è VAGA** — un'atmosfera, o un mood scritto a mano. Se
  l'utente nomina un artista o un disco preciso, la direzione l'ha già data lui e aggiungerne
  tre a caso fa uscire dischi che non c'entrano niente. Fuori gioco anche con
  `filtersActive`, `pin`, `exclude` e `source:"favorites"`.
  **A dire se è vaga è `album-lookup`, non un'euristica di testo.** `runSearch` riceve il
  flag `vaga`, che vale `true` solo dove `avviaRicercaLibera` è arrivata in fondo — cioè
  dopo che la classificazione ha risposto "mood". **Non usare `looksLikeTitle` come
  guardia**: è un pre-filtro volutamente generoso ("vale la pena chiedere ad
  `album-lookup`?"), dove un falso positivo costa una chiamata e viene corretto subito
  dopo; come guardia delle direzioni lo stesso falso positivo le spegne **in silenzio**.
  Ci è stato per un mese: `looksLikeTitle("giornata di sole in spiaggia")` è `true` (5
  parole, nessuna parola di `MOOD_WORDS_RE`), e lo è anche `"giornata al mare"` — l'esempio
  scritto nei commenti della funzione. Le due fasi non si sono **mai** accese da una ricerca
  digitata: solo toccando le 8 atmosfere, che portano `atmoKey`. Sintomo segnalato
  dall'utente: dieci ricerche "giornata di sole in spiaggia", sempre surf rock e indie pop,
  mai un reggae. Coperto da `npm run test:direzioni`.
  Le richieste già precise sono protette **dal prompt, non dal conteggio delle parole**:
  `DIRECTIONS_SYSTEM` dice che se la richiesta nomina già un genere, una scena, un artista o
  un'epoca, le sei direzioni restano **dentro quel perimetro**. Verificato chiamando il
  modello vero: "giornata di sole in spiaggia" → reggae · bossa nova · afrobeat · surf rock ·
  dub · smooth jazz; "post punk inglese anni 80" → gothic rock · cold wave · new wave ·
  positive punk · indie rock · synth pop.
- **Una ricerca in testo libero ha un percorso solo: `avviaRicercaLibera`.** Vale sia per la
  barra di `/scopri` sia per gli arrivi da URL (`?mood=` dalla barra e dai generi della Home,
  `?r=` a un reload). Prima l'avvio da URL chiamava `runSearch` diretto, saltando la
  classificazione: la stessa frase cambiava significato a seconda di dove la scrivevi —
  "album di Calcutta" digitato in Home non trovava il percorso per artista, e qualsiasi
  ricerca lo perdeva comunque al reload.
- **Si chiedono CINQUE album, se ne mostrano tre.** Gli ultimi due sono riserve. Quando la
  verifica Discogs scartava qualcosa si finiva con 1 o 2 card invece di 3, ed era il difetto
  più visibile del sito. Non serve una seconda chiamata: le riserve viaggiano nella stessa
  risposta e la verifica era già parallela. Il `.slice(0, 3)` del client viene dopo i filtri,
  quindi prende automaticamente i primi tre sopravvissuti. Stesso trattamento ai preferiti,
  dove a scartare è l'enforcement contro la libreria.
- **`vistiInSessione`**: titoli già mostrati per una richiesta, uniti ad `avoid` nel prompt.
  Senza, la stessa ricerca ripeteva i dischi canonici. Se una ricerca torna **vuota** e c'erano
  esclusioni attive, si **ritenta una volta sola azzerandole** prima di dire "nessun
  risultato": quasi mai è il genere a essere povero, sono i vincoli accumulati.
- **Ricerca — parametri e sorgente** (`ScopriApp.jsx`, su `/scopri`): `?mood=<testo>` (generi,
  testo libero, "Album simili"), `?r=<slug>` / `?r=monoliti`, `?atmo=<key>` (atmosfera →
  variante random da `data/atmospheres.js`), `?source=favorites` (Gemini sceglie dai
  preferiti). Combinabili. Chi linka una ricerca (Home, "Album simili", "Scegli per me" in
  Libreria) punta sempre a `/scopri?...`, mai a `/?...`. `runSearch({ source, atmoKey,
  filtersActive, avoid })` — `source:"favorites"` manda `verifyAlbums:false` alla function
  `gemini` e fa enforcement client contro `listFavorites()` (da sloggati non c'è pool:
  errore `__login_required__`); `filtersActive` = i toggle
  cumulativi (vedi sopra), `avoid` = titoli da non riproporre.
- **Navigazione**: sorgente unica `src/data/nav.js` (`NAV_LINKS` + `isNavActive`), reso da
  `NavItems.astro`. Lo stato attivo si calcola lato server per pagina — quindi BottomNav e
  SideNav **non** usano `transition:persist` (altrimenti `aria-current` non si aggiorna).
- **Copertine**: mai chiedere URL immagine al modello. `AlbumCover.jsx` fa il fetch a
  `cover.js` **dopo il mount**. Tre stati distinti: ricerca in corso → skeleton; trovata →
  immagine in dissolvenza al `load` (`.ft-img-in`); inesistente → placeholder tinto col
  titolo (`bg-cover-lines`). Lo spazio è riservato da `aspect-square`, quindi non c'è mai
  salto di layout.
- **Le prime copertine non aspettano** (prop `priority`, default `index < 3`): partono
  subito, `loading="eager"` e `fetchpriority="high"`. Le altre restano pigre e scaglionate
  di `index * 350ms`. Il ritardo era autoinflitto: scaglionare anche quelle *visibili*
  voleva dire far partire la quarta card dopo più di un secondo. Nota: lo scaglionamento non
  proteggeva nemmeno granché, perché l'indice riparte da zero in ogni riga.
  `fetchpriority` **minuscolo**: react-dom 18.3.1 non conosce `fetchPriority` e lo
  tratterebbe come prop sconosciuto.
- **`srcset`: solo iTunes, e c'è un motivo misurato.** Chiedere a una fonte una misura che
  nessuno le ha mai chiesto può costare carissimo, perché la CDN la genera al volo. Prima
  richiesta / seconda: iTunes 600/400/300 = 80/18/17ms (nessuna penalità); Last.fm 600 =
  79ms *già calda*, ma 400 = **2168ms** poi 27ms, e 300 = **1095ms** poi 29ms. Il 600 di
  Last.fm è caldo perché è l'unica misura che il sito abbia mai chiesto. Un `srcset` che ne
  introduce altre fa aspettare due secondi la PRIMA visualizzazione — il contrario dello
  scopo. Idem Cover Art Archive: `cover.js` fa una HEAD su `front-500` durante la
  risoluzione, quindi quella è calda e `front-250` no.
  **Se un giorno si vogliono riaggiungere le altre fonti: misurare a CACHE FREDDA**, su un
  album mai toccato. Una HEAD di prova scalda l'URL che stai per misurare e il test si mente
  da solo — è già successo, ed è costata una regressione in produzione locale.
- **Copertine dei preferiti: istantanee, perché salvate.** La colonna `cover_url` di
  `favorites` viene riempita da `addFavorite`, che pesca l'URL dalla cache client
  (`coverCache.js`) quando l'album non ce l'ha — e non ce l'ha mai, se viene da Gemini: lo
  schema è artista/titolo/genere/anno/descrizione. Chi mostra quei dischi **deve passare
  `coverUrl` a `MediaCard`** (`LibraryApp`, `HomeApp`, `CollectionApp` lo fanno): con quel
  prop `AlbumCover` usa l'immagine e **non chiama il server**. Erano due falle che si
  sommavano — si salvava `null` e comunque non lo si sarebbe usato — ed è il motivo per cui
  la Collezione appariva subito e i Preferiti no.
- **Skeleton**: `.skeleton` (carta) / `.skeleton-on-blue` (pannello IA) danno solo fondo
  + sweep `ft-shimmer`. **Il raggio va nel markup**, non nella classe: uno skeleton deve
  avere la forma dell'elemento che sostituisce (`rounded` per le cover, `rounded-pill`
  per le righe di testo). `--sk-delay` su un antenato sfasa lo shimmer. Mai spinner,
  mai "Caricamento…" nudo. **Eccezione dichiarata**: l'attesa risultati dentro l'evento
  `/scopri` è `VinylLoader.jsx` (disco che ruota + puntina che scende/sale), non uno
  skeleton — coerente col resto (risponde allo stato `loading`, non è motion a caso), ma
  è l'unico punto del sito con un'attesa figurativa invece che una forma-fantasma.
- **Transizioni di pagina**: `<main transition:name="main-content">` in `BaseLayout`,
  animazioni `ft-slide-in`/`ft-slide-out`. La **direzione** è calcolata dallo script
  inline prima dello swap (ordine di `NAV_LINKS`; pagina fuori nav = più a fondo;
  `event.direction === "back"` = indietro) e scritta su `<html>` come
  `--ft-slide-in-x` / `--ft-slide-out-x`. I listener della shell sono registrati una
  volta sola per documento (`window.__ftShellInit`), perché il `<body>` viene rimpiazzato
  a ogni transizione.
- **Popstate della stessa pagina — non farli arrivare al router.** Overlay dettaglio e
  cronologia di ricerca di `ScopriApp` spingono voci di history con `pushState` che il
  router di Astro non conosce; quando vengono poppate lui le tratta come navigazioni e
  rifà fetch + swap del documento. Lo script di shell in `BaseLayout` intercetta i popstate
  con lo stesso `pathname` della pagina renderizzata, li ferma con `stopImmediatePropagation()`
  e li rilancia come **`ft:popstate`** (stato in `e.detail.state`) per le isole. Funziona solo
  perché quello è uno script classico inline, eseguito durante il parsing, e quindi registrato
  prima del module script differito di `<ViewTransitions />`: **non trasformarlo in
  `type="module"` e non spostarlo**. Chi ascolta `popstate` in un'isola deve ascoltare anche
  `ft:popstate`.
- **Mai `event.preventDefault()` su `astro:before-preparation`.** Non vuol dire "salta la
  transizione": il router reagisce con `location.href = to.href`, cioè un reload pieno del
  browser (`astro/dist/transitions/router.js`). È stata la causa del bug "chiudere la card
  album ricarica la pagina". Regressione coperta da `npm run test:overlay`.
- **Icone**: `<svg>` di linea inline (`currentColor`, 24×24) per nav e controlli ridisegnati.
  Font Awesome resta caricato solo per i modali Collezione — non aggiungerne usi nuovi.
- **Lingua**: tutto in italiano (copy UI e commenti nel codice).
- **Metadati catalogo** (anno, etichetta, formato, numero di catalogo): `font-mono`
  (Courier Prime), sentence case o `tracking-meta` (.08em) — mai il tracking pesante di
  prima, mai come stile decorativo per etichette generiche.
- **Raggio**: sempre `rounded` (14px). `rounded-pill` solo barra ricerca + chip.
- **Profondità**: contrasto di superficie (`paper` < `paper-card` "sopra", `paper-sunk`
  "sotto"). Nessuna ombra a riposo; solo `.card-interactive` su hover/tap.

## Design system

> **Fonte del "perché": `DESIGN_PRINCIPLES.md` (riscritto).** Qui solo il riassunto dei token.
> Verità tecnica: `tailwind.config.cjs` + `src/styles/global.css`.

**Palette** — 6 ruoli. Profondità dal contrasto di superficie, mai da ombre/bordi/texture.
`paper` `#EFE4CF` (fondo) · `paper-card` `#FBF7EC` (superficie "sopra": card, righe, nav) ·
`paper-sunk` `#E7DAC1` (superficie "sotto": ricerca, chip, input) · `paper-deep` `#DCCDB2`
(placeholder/skeleton) · `ink` / `ink-body` / `ink-secondary` / `ink-muted` ·
`accent` `#C1471E` (hover `accent-hover`, testo-su-carta `accent-text` `#8A3413`) ·
`blue` `#17324F` (registro "note di copertina": pannello IA, callout).
`genre.{rust,ochre,avocado,teal,plum,brick}` = tile categoria (Scopri) — via `toneForIndex(i)`.
`mustard` + `bg-surprise-tape` = **solo** striscia "Sorprendimi".

**Font**: `font-logo` Inter 800 (solo logotipo) · `font-sans` Archivo (tutto il resto) ·
`font-mono` Courier Prime (solo dati catalogo reali).

**Scala tipografica** (`fontSize` in config): `text-screen-title` 30px / `text-screen-title-lg`
40px (titolo schermata) · `text-row-title` 20px · `text-card-title` 15px · 14px corpo.
La vecchia scala poster (`text-display` ecc.) è stata **rimossa**.

**Forma**: `rounded` = `--radius` 14px ovunque (card, img, bottoni, input, tile, modali);
`rounded-pill` 999px solo ricerca + chip. `border` = 1px, raro, funzionale.
Ombre: **nessuna a riposo**; `shadow-hover` solo su `.card-interactive:hover`, `shadow-pop`
per menu/overlay flottanti.

**Utility CSS ricorrenti** (`global.css`): `.app-shell` (grid sidebar+main da `lg`),
`.app-main` (padding-bottom per bottom nav su mobile), `.card` / `.card-interactive`,
`.row-scroll` + `.row-fade` (righe orizzontali e chip), `.stagger` (ingresso Home),
`.detail-panel`/`.detail-backdrop` (overlay), `.card-accordion` (solo chat IA),
`.skeleton` / `.skeleton-on-blue` + `.ft-img-in` (attese), `.ft-searchfield`,
`.ft-chip-input` / `.ft-chip-input-wrap` (chip "+ altro").
Reduced-motion centralizzato in fondo al file (copre anche `::view-transition-*`).

**Variabili CSS** `:root`: `--ft-*` colori, `--radius`, `--radius-pill`, `--hover-shadow`,
`--bottom-nav-h`, `--ease-fluid`, `--ease-out` (riusare questi easing, non inventarne).
Impostate a runtime, non in `:root`: `--ft-slide-in-x` / `--ft-slide-out-x` (verso della
transizione di pagina, scritte su `<html>` da `BaseLayout`) e `--sk-delay` (sfasamento
dello shimmer, messo sul contenitore di uno skeleton).

**Breakpoint**: `lg` (1024px) = mobile (bottom nav) ↔ desktop (sidebar). Unica soglia
strutturale.

## Variabili d'ambiente (`.env`, mai committato)

Le chiavi vanno impostate **su Vercel** (Settings → Environment Variables): è l'unica
piattaforma che esegue le funzioni. Su Netlify non serve più niente — lì è rimasto solo un
redirect verso `fuoritracciastudio.vercel.app`.

| Chiave | Serve a | Obbligatoria? |
|---|---|---|
| `GEMINI_API_KEY` | `gemini.js`, `album-lookup.js` | Sì, senza il sito non genera risultati |
| `GEMINI_MODEL` | forza un modello in cima alla catena di fallback | No — senza, si usa `gemini-3.6-flash`. Il client però chiede esplicitamente `gemini-3.5-flash-lite` (`GEMINI_MODEL` in `ScopriApp.jsx`/`AlbumInfoPanel.jsx`) |
| `DISCOGS_TOKEN` | verifica album, ricerca Collezione | Sì per verifica/collezione, degrada senza |
| `LASTFM_API_KEY` | terza fonte copertine in `cover.js` (`album.getinfo`) | No — assente = la fonte tace, iTunes e Cover Art Archive restano |
| `SPOTIFY_CLIENT_ID` / `SPOTIFY_CLIENT_SECRET` / `SPOTIFY_REDIRECT_URI` | collegamento e riproduzione Spotify (`api/spotify/*`) | Impostate su Vercel (2026-09-12). Assenti = 503 / `?spotify_error=not_configured`. **`SPOTIFY_REDIRECT_URI` deve coincidere alla lettera con quella registrata nella dashboard Spotify**, o lo scambio del code fallisce con `invalid_grant`. In locale punta a `http://127.0.0.1:4321/...` (Spotify non accetta `localhost`, vuole l'IP di loopback), su Vercel al dominio di produzione: sono due valori diversi |
| `PUBLIC_SUPABASE_URL` / `PUBLIC_SUPABASE_ANON_KEY` | login, Preferiti (`favorites`), Collezione | No per sfogliare il sito, **sì per salvare**: assenti = niente login e niente salvataggi |
| `SUPABASE_SERVICE_ROLE_KEY` | scrittura cache copertine (`cover_cache`) | No — assente = copertine funzionano ma non si cachano. **Da verificare su Vercel**: se la risposta di `cover` dice `cache:"off"`, è questa che manca |

## Comandi

- `npm run dev` — solo Astro, **le funzioni serverless NON rispondono** (404 su `/.netlify/functions/*`, il sito degrada bene: copertine restano placeholder, ricerche falliscono con l'errore gestito).
- **`vercel dev --listen 4321` — è questo il comando per lo sviluppo locale.** Esegue
  `api/*.js`, cioè il codice che gira davvero in produzione, e legge `.env` così com'è
  (verificato: niente `vercel env pull`). La porta 4321 non è un capriccio — deve combaciare
  con `SPOTIFY_REDIRECT_URI` in `.env` e con la redirect URI registrata nella dashboard
  Spotify. Richiede `npm i -g vercel`, `vercel login` e `vercel link --project fuoritraccia-2-0`
  (il progetto si chiama così; `fuoritracciastudio` è solo il dominio).
  **Attenzione alla memoria**: `vercel dev` avvia un processo node per ogni invocazione di
  funzione, e aprire `/scopri` ne fa partire parecchie insieme per le copertine. Se le
  funzioni iniziano a rispondere **502** con `failed with exit code 3221225794` nel log
  (`0xC0000142`, Windows non riesce più ad avviare processi), non è un bug del codice: è RAM
  finita. Si chiude l'albero (`taskkill /PID <pid> /T /F`) e si riavvia.
- `netlify dev` — **esegue `netlify/functions/*.js`, la copia in stand-by**: non ha le
  funzioni Spotify, che vivono solo in `api/`. Utile solo per le cinque storiche, e nemmeno
  troppo: un difetto che sta nell'involucro Vercel (com'è stato l'import dinamico di
  supabase-js in `api/cover.js`) qui non si vede. Se un'istanza precedente è stata terminata
  in modo brusco può restare un processo `node` orfano sulla porta 8888.
- `npm run build` — build statica in `dist/`. Stessa build su entrambe le piattaforme.
- `npm run test:parity` — confronta le funzioni `netlify/functions/*` con le gemelle `api/*`:
  invoca le due versioni in-process con la stessa richiesta e verifica che status, header e
  corpo coincidano. Legge le chiavi da `.env`. `--offline` salta i casi che chiamano la rete;
  un nome (`... discogs`) filtra per endpoint. **Da rilanciare ogni volta che si tocca una
  function.** Attenzione: i casi live di `gemini` e `album-lookup` sono confrontati per
  *forma* (chiavi e tipi), non alla lettera — il modello varia il testo anche a temperature 0.
- `npm run test:swipe` — il gesto di chiusura di `/scopri`. Estrae il corpo **reale**
  dell'effetto da `ScopriApp.jsx` (soglie comprese) e gli spara sequenze di tocco: scroll nel
  mezzo dei risultati, pull corto in cima, pull lungo, flick veloce, swipe orizzontale, due
  dita. La verifica che conta: uno scroll normale non deve mai chiudere **né** chiamare
  `preventDefault()`. Controlla anche che `.scopri-stage` non torni a `min-height`.
- `npm run test:direzioni` — la guardia che accende le due fasi di `/scopri`. Esegue il
  corpo **reale** di `avviaRicercaLibera` con `album-lookup` finto e controlla che
  "giornata di sole in spiaggia" arrivi marcata vaga, che artista/disco preciso/"simile a X"
  non lo siano, e che un `album-lookup` irraggiungibile non spenga le direzioni. Tiene anche
  il punto fermo che `looksLikeTitle` è `true` su quelle frasi: se un giorno tornasse ad
  essere la guardia, il test lo dice.
- `npm run test:home` — persistenza della Home fra cambi pagina: cache copertine (modulo
  reale) e stabilità della riga contestuale (con `pickFeatured` reale). Dimostra anche il
  difetto di partenza, così se un giorno `pickFeatured` diventasse idempotente lo si scopre.
- `npm run test:splash` — congedo della schermata di benvenuto, col codice reale estratto da
  `BaseLayout` su un orologio finto. La verifica che conta: **si chiude sempre**, anche se
  non arriva nessun segnale.
- Nessun'altra suite di test nel repo: il resto è verifica manuale via browser.
- `npm run backfill:covers` — riempie `cover_url` nei preferiti che ce l'hanno vuoto
  (capita se si salva un disco prima che la sua copertina si sia risolta). Invoca la funzione
  `cover` vera in-process: stessa cache, stesse fonti, stesso matching, nessuna logica
  duplicata. Parte a vuoto; scrive solo con `--scrivi`.
- `npm run check:favorites` — controllo a mano della tabella `favorites`: dice se la
  migration `0006` è stata eseguita, quante righe ci sono e mostra le ultime salvate. Usa la
  SERVICE ROLE key da `.env` (bypassa la RLS): strumento di sviluppo, non parte del sito.
  Serve a verificare che un salvataggio fatto dal browser sia arrivato davvero nel database.
- Migration Supabase: eseguire `supabase/migrations/000{1..7}_*.sql` **manualmente** nel SQL Editor, in ordine numerico. Nessun runner configurato.

## Regole permanenti — da rispettare sempre, anche senza che l'utente le ripeta

1. **Non modificare senza permesso esplicito**: stato React (`useState`/`useReducer`), `useEffect`, handler di eventi, chiamate alle funzioni serverless (`fetch` verso `/.netlify/functions/*`, che su Vercel il rewrite gira su `/api/*`), parsing delle risposte JSON, `localStorage`, routing (pagine/redirect Astro), view transitions (`<ViewTransitions />`, `transition:persist`, script `astro:page-load`/`astro:before-swap`).
2. **Nessuna nuova dipendenza npm** senza chiedere prima.
3. **Prima di scrivere codice**: elencare i file che si toccheranno e cosa cambia in ciascuno, poi fermarsi ad aspettare conferma — non procedere in autonomia su modifiche non banali.
4. **Mai `git commit`** (né altre azioni git che alterano storia o remoto) senza che l'utente lo chieda esplicitamente in quel momento.

---

## Roadmap — cose da fare, in ordine di priorità indicativo

### Verifica a schermo — arretrato
Gran parte del lavoro dal redesign in poi è stata scritta **senza controllo visivo** (build e
risposte delle function verificate, resa e interazioni no). Si usa `vercel dev --listen 4321`
(vedi Comandi), su mobile **e** desktop.

*Sfoltito il 2026-09-12: Home, `/scopri`, Libreria e Profilo sono stati aperti in un browser
vero, e il flusso Spotify (collegamento → riproduzione → rinnovo del token) è stato provato
end-to-end. Resta l'elenco qui sotto, che riguarda dettagli di resa e interazione non ancora
guardati uno per uno — e **tutto quanto su mobile**, dove non si è ancora visto niente.*
- Schermate: Home, Scopri (idle e attivo), overlay dettaglio, Libreria (entrambi i tab), Profilo.
- **Nuovo, non ancora visto a schermo**: tutto l'evento immersivo `/scopri` — transizione
  di apertura/chiusura (`ft-scopri-rise`/`-fall`, verso corretto da qualunque pagina, non
  solo da Home), `VinylLoader` (il braccio che scende e deriva), i tre risultati in griglia,
  X/swipe-down/Esc per chiudere, sottofiltri sticky in alto. Costruito e verificato solo
  in build/JS-DOM (`npm run test:overlay`), non a occhio in un browser reale.
- `ScopriApp`: ricerca/history con `?r=`, `?mood=`, `?atmo=`, `?source=favorites`
  (back/forward, reload), overlay che non fa ripartire la ricerca sotto.
  *Fatto su desktop: la chiusura dell'overlay (click fuori) non ricarica più — vedi la
  convenzione sui popstate della stessa pagina. Resta da provare: back/forward fra due
  ricerche, che passava dallo stesso difetto, e tutto il resto su mobile.*
- Sottofiltri toggle cumulativi + chip "+ altro" (incl. lo scale trick su mobile reale).
- Skeleton (forma e shimmer) e transizioni slide (verso corretto in tutte le direzioni).
- Zoom iOS sui campi: deve essere sparito ovunque.
- Benvenuto prima visita / saluto col nome.

### Spotify — fatto, e cosa resta
**Funziona end-to-end**, provato sull'account reale in locale con `vercel dev` (2026-09-12):
collegamento, riproduzione, e rinnovo del token senza che l'utente se ne accorga.

- `api/spotify/login.js` — verifica il bearer Supabase, registra uno `state` usa-e-getta
  (TTL 10 min), risponde `{ url }`. Non fa redirect: la chiamata arriva da un'isola.
- `api/spotify/callback.js` — consuma lo state, scambia il code, upsert su `spotify_accounts`.
  `Location` **relativo**, così nessun dominio resta incollato nel codice.
- `api/spotify/play.js` — avvia un album sul dispositivo attivo. Accetta `{ uri }` ma di
  fatto riceve `{ artist, title }`, perché **un URI Spotify in questo progetto non esiste**:
  un album è `{artist, title, genre, year, description}` dalla generazione al salvataggio, e
  i link "Apri su" dell'overlay sono *ricerche*, non album. La funzione risolve con la
  ricerca Spotify e **verifica che il risultato corrisponda** — un album sbagliato che parte
  a volume è peggio di una copertina sbagliata.
- `api/spotify/_refreshToken.js` — non è un endpoint (prefisso `_`, vedi Convenzioni).
  Rinnova il token quando manca meno di un minuto alla scadenza.
- `src/lib/spotify.js` — stato del collegamento, con cache di modulo per utente (l'overlay si
  apre e si chiude di continuo), più `playAlbum()`. **La `select` elenca le colonne**: su
  `spotify_accounts` i grant sono per colonna, un `select *` fallisce con permission denied.
- UI: pulsante in `ProfilePanel.jsx` (+ lettura di `?spotify_connected` / `?spotify_error`) e
  "Riproduci su Spotify" in `AlbumDetailOverlay.jsx`.
- **Tutta la funzione è nascosta dall'interfaccia** (`MOSTRA_SPOTIFY` in
  `src/data/features.js`, spenta il 2026-09-13 su richiesta: il codice serve più avanti, ma
  non deve comparire sul sito). Sparisce da due superfici insieme: il bottone "Riproduci su
  Spotify" nell'overlay e la sezione "Collega Spotify" in Profilo. Da spenta l'overlay non
  interroga nemmeno `getSpotifyConnection()`: era una lettura su Supabase all'apertura di
  ogni card per un bottone invisibile. Intatti e funzionanti `api/spotify/*`,
  `lib/spotify.js` e le tabelle `spotify_accounts` / `spotify_oauth_state`: chi ha già
  collegato l'account resta collegato, semplicemente non ha più da dove farlo partire.
  L'effetto che legge `?spotify_connected` / `?spotify_error` in `ProfilePanel` è rimasto
  attivo apposta, così un ritorno da un collegamento in sospeso ripulisce comunque l'URL.
  **Quando si riaccende**, i punti qui sotto ("Resta da fare") sono ancora tutti aperti.

**Due cose apprese guardando Spotify rispondere davvero**, non dalla documentazione:
- al rinnovo **non rimanda un `refresh_token`**, e quello vecchio resta valido: la colonna si
  omette, non si scrive `null`. È `NOT NULL`, quindi l'update fallirebbe — ma anche fosse
  nullable, azzerarla scollegherebbe l'utente al primo rinnovo riuscito.
- `token_expired` ha un significato solo, ora: refresh rifiutato (accesso revocato o password
  cambiata). I guasti passeggeri (rete, 5xx) sono `play_failed`, "riprova" — mandare qualcuno
  a ricollegare l'account per un 503 di Spotify sarebbe un consiglio sbagliato.

La `0007` versiona **tre** tabelle create a mano su Supabase: `spotify_oauth_state`,
`spotify_accounts` e `device_pairings` (quest'ultima non ancora usata da nessun codice).
**Erano rimaste senza `grant` per `service_role`** — 42501 su tutte e tre — quindi la
migration non era solo documentazione: senza, il callback rispondeva sempre
`?spotify_error=state_lookup_failed`.

Resta da fare:
- **Scollegare l'account**: serve una funzione serverless, perché la RLS non dà al client il
  permesso di cancellare da `spotify_accounts`, di proposito.
- **"Connesso come ..." in `ProfilePanel`**: oggi il pulsante dice "Collega Spotify" anche a
  chi lo ha già collegato. Il dato c'è (`getSpotifyConnection()` in `lib/spotify.js`), manca
  solo l'interfaccia.
- **401 durante la riproduzione**: se Spotify invalida il token fra il nostro controllo e
  l'uso, non ritentiamo con un refresh — mappiamo su `token_expired`. Finestra stretta,
  recuperabile.
- `AlbumDetailOverlay.jsx`: filtrare l'array `platforms` sulla piattaforma preferita, quando
  la preferenza esisterà davvero (vedi "Problemi aperti").

### Decisioni aperte dopo la dismissione di Netlify
- **Che fare della copia `netlify/functions/*`.** Non serve più traffico, ma è allineata e
  costa poco (`test:parity`). Tenerla = via d'uscita se si cambia o si affianca piattaforma;
  buttarla = un file solo da aggiornare per funzione, e via anche `netlify.toml`,
  `public/_redirects`, `npm run test:parity`, `api/README.md`. **Da decidere, non di
  iniziativa.**
- **`site` in `astro.config.mjs` è `https://fuoritraccia.com`**, e da lì il sitemap genera le
  URL canoniche. Se quel dominio non punta più al sito, il sitemap sta dichiarando indirizzi
  sbagliati: va allineato a `fuoritracciastudio.vercel.app` (o al dominio custom, se c'è).
  Verificare prima di toccarlo.
- **Supabase → Authentication → URL Configuration**: Site URL e Redirect URLs devono puntare
  al dominio Vercel. Con i domini vecchi, il ritorno dall'OAuth finisce nel posto sbagliato.

### Ancora da ridisegnare
- I 5 modali Collezione (ora coperti solo dallo shim `global.css`) e le pagine statiche
  (chi-siamo, contatti, privacy, 404).
- `AlbumChat.jsx` è codice morto: decidere se rimuoverlo.

### In corso adesso
- **Sloggamento periodico — diagnosi ancora aperta, registro da tenere.** Non è stato
  risolto: semplicemente non si è più ripresentato, e "non è successo di nuovo" non è una
  diagnosi. Il registro in `src/lib/auth.js` **resta finché non capita almeno una volta con
  il registro attivo**, o finché non si decide che il problema era il doppio dominio e basta.
  Toglierlo adesso vorrebbe dire ricominciare da zero alla prossima segnalazione.
  Com'è fatto: `sessionStorage`, chiave `fuoritraccia_auth_log`, si rilegge con
  `__ftAuthLog()` dalla console; annota ogni cambio di stato della sessione con evento,
  scadenza del token e **origin**. Escluso: `signOut()` involontari, doppio client Supabase,
  `transition:persist` (lo store di auth è a livello di modulo, sopravvive alle view
  transition a prescindere). Sospetti in ordine: (1) **più origin** — la sessione vive nel
  localStorage di un dominio solo, e finché si passava da Netlify a Vercel bastava questo a
  spiegare tutto; ora che Netlify è solo un redirect verso `fuoritracciastudio.vercel.app`
  l'origin è uno, quindi **se lo sloggamento continua questo sospetto è escluso** (attenzione
  però ai preview URL di Vercel, che sono domini a sé); (2) i reload pieni
  (`window.location.href = "/"` uscendo da `/scopri`) che cadono in mezzo alla rotazione del
  refresh token; (3) "Redirect URLs" su Supabase: devono contenere il dominio Vercel. Il campo
  `origin` nel registro dice subito quale dei tre è. **Togliere il registro quando il punto è
  chiuso.**
- **Copertine in produzione — da verificare.** La cache scrive (provata contro il DB reale) e
  Last.fm è in catena, ma in produzione (Vercel) resta da controllare due cose, entrambe leggibili
  dal pannello Rete: che una risposta di `cover` dica `cache:"hit"` alla seconda visita (se
  dice `off`, manca `SUPABASE_SERVICE_ROLE_KEY` su quella piattaforma) e che compaia
  `source:"lastfm"` su qualche album (se mai, manca `LASTFM_API_KEY`).

### Prestazioni
- Diagnosi già fatta: il collo di bottiglia è chiamata al modello Gemini (~65%) + verifica Discogs (~34%), in sequenza, prima che una card sia visibile. Le copertine sono già progressive e non bloccano.
- Fatto: le tre fonti copertine partono in parallelo, e dentro `fromMusicBrainz` i controlli
  Cover Art Archive sui primi 3 candidati sono anch'essi in parallelo (erano fino a 3
  round-trip in fila).
- Fatto anche lato client: le prime copertine di ogni superficie non sono più scaglionate
  (prop `priority`), `srcset` su iTunes, e i preferiti servono la copertina salvata senza
  passare dal server. Misurato in Libreria: copertine iTunes sotto i 100ms, zero chiamate a
  `/api/cover`.
- Da decidere (non tecnico, di prodotto): se rendere la verifica Discogs non bloccante, rompendo la garanzia attuale "mai un album non verificato"
- Streaming della risposta Gemini: valutare, non urgente

### Libreria → tab Preferiti
- Stato per disco (da ascoltare / ascoltato / da comprare in vinile), filtro per decennio.
- Toggle vista griglia / righe, persistito nelle preferenze.
- `LibrarySearchAdd` usa Discogs `master-search`: se serve maggiore copertura, valutare un
  fallback iTunes/MusicBrainz. La normalizzazione artista/titolo su compilation multi-artista
  è best-effort.

### Feature più grandi, non ancora iniziate
- Scaffale della Collezione: dorsi verticali dei dischi da sfogliare.
- Connessione account Discogs via OAuth (ora solo username).
- Sezione Generi come enciclopedia dentro Scopri: macrogeneri con 3 album simbolo, poi
  sottogeneri con 3 album chiave ciascuno (i dati `GENRES[].albums` esistono già).
- Sezione "Etichette" (stessa struttura di Generi, dopo).
- Bot Vinted/Discogs per occasioni sui vinili: a parte, in locale.
- Inserimento del nuovo logo quando pronto.

### Problemi aperti
- **Il modello non è il collo di bottiglia — misurato, non supposto.** Quando `/scopri` dà
  risultati deludenti la tentazione è cambiare modello o chiave. Provato: `gemini-3.5-flash-lite`
  conosce la discografia di Calcutta, De André e Battisti con gli anni giusti;
  `gemini-3.6-flash` dà la **stessa identica risposta** in 7,4s invece di 1,6 — quattro volte
  e mezzo più lento a parità di risultato. Le lacune che sembravano "il modello è scarso"
  erano: nessun percorso per le richieste per artista, una verifica Discogs troppo rigida, e
  tre risultati chiesti senza riserve. Prima di toccare il modello, misurare quale dei tre è.
- **Le copertine da Cover Art Archive sono lente e non c'è molto da fare lato nostro.**
  Reindirizzano ad `archive.org` (`dn721700.ca.archive.org`, `ia903208.us.archive.org`):
  misurati 1061ms e 1803ms contro i 18-88ms di iTunes. Sono server d'archivio, non una CDN,
  e sono incostanti. Riguardano circa il 12% delle copertine in cache. Due strade, nessuna
  urgente: invertire la priorità in `cover.js` mettendo Last.fm davanti a CAA (ma il primo
  caricamento di una misura Last.fm mai chiesta è anch'esso lento, vedi la convenzione sul
  `srcset`), oppure copiare le copertine su Supabase Storage e servirle da lì — risolve alla
  radice per tutte le fonti, ma è un lavoro vero.
- **Resta un caso stretto sui preferiti**: salvare un disco *prima* che la sua copertina si
  sia risolta lascia `cover_url` a NULL, e quel disco resta lento in Libreria. Si recupera
  con `npm run backfill:covers`. Per chiuderlo del tutto servirebbe scrivere la copertina a
  posteriori, quando si risolve per un album già salvato.
- **La "piattaforma di streaming preferita" non esiste come dato.** In `SettingsPanel` i
  cinque bottoni sono `disabled` e il testo dice "Presto"; `src/lib/settings.js` persiste
  **solo** `lang` e *scarta attivamente* ogni altra chiave (`saveSettings` ricostruisce
  l'oggetto da zero); `user_profiles` non ha colonne streaming. Quindi ogni condizione del
  tipo "se la preferenza è X" ricade sempre sul ramo "non impostata".
  `AlbumDetailOverlay.spotifyPreferito()` legge comunque da `getSettings().streaming` invece
  di inventare uno stato parallelo: il giorno in cui la preferenza diventerà reale, quel
  codice funzionerà senza modifiche — **ma `settings.js` dovrà smettere di scartare la
  chiave**, o continuerà a leggere `undefined` per sempre.
- `AlbumChat.jsx` (codice morto) potrebbe avere lo stesso problema di import che aveva
  `LibraryTeaser.jsx`: finché `vercel dev` parte, non ce l'ha. Se un giorno il dev server si
  rifiuta di avviarsi citando un export mancante, guardare lì.
- Risultati ripetitivi: in gran parte risolto (pool di varianti per atmosfera, tre direzioni
  pescate a caso, `vistiInSessione`, e ora le direzioni anche sulle ricerche digitate e sui
  generi, dove restano dentro il perimetro chiesto). Da guardare a occhio: con tre direzioni
  pescate su sei, una direzione "comoda" può ripresentarsi spesso — su "giornata di sole in
  spiaggia" il surf rock è uscito in 3 giri su 3. Se dà fastidio, la leva è pescare
  penalizzando le direzioni appena usate, come fa `pickFeatured` in Home.
- "Album simili" dall'overlay perde l'esclusione fine che aveva `findSimilar` in `ScopriApp`
  (ora è un `?mood=` generico) — accettabile, migliorabile.
- Sottofiltri IA in modalità `?source=favorites`: nascosti (sostituiti dalle pill atmosfera)
  perché su un pool piccolo darebbero spesso zero risultati — migliorabile.
- Chip "+ altro": lo scale trick (`transform: scale(.8125)`) va verificato visivamente su
  mobile reale — se stona, fallback = accettare 16px e riga un filo più alta in modifica.
- Da tenere d'occhio: copertine sbagliate o inventate. Last.fm è la fonte più permissiva
  delle tre (è un catalogo scritto dagli utenti): passa dallo stesso `matchOk` a soglia 0.85
  ed è ultima per priorità, ma se salta fuori una copertina sbagliata è da lì che conviene
  cominciare a guardare.
- I 36 "senza copertina" in cache sono stati cancellati quando è entrato Last.fm, per dare
  alla nuova fonte la possibilità di ritentare subito invece di aspettare la TTL di 30
  giorni. Se in futuro si aggiunge un'altra fonte, va rifatto lo stesso gesto.

## Importante

La sezione Roadmap è la parte che invecchia: quando un punto viene completato, va tolto da lì, non lasciato spuntato. Dillo esplicitamente quando un lavoro è finito, così la aggiorniamo insieme invece che lasciarla disallineata dal codice reale.
