# FUORITRACCIA — CLAUDE.md

Guida di ripresa lavoro per Claude Code (o chiunque altro) su questo progetto, scritta per non richiedere contesto pregresso. Il progetto passa da qui a VS Code: questo file è la memoria condivisa.

> `README.md` è **obsoleto** (tema scuro, accento dinamico, ecc.): ignoralo per palette/font/componenti.

> **Redesign strutturale fatto (2026).** L'app è passata da "collage da negozio di dischi" (angoli vivi, ombre dure, retino, washi tape) a "Spotify calmo, etica opposta": tema chiaro caldo, angoli arrotondati ovunque, profondità dal contrasto di superficie, copertine grandi, niente collage tranne la striscia "Sorprendimi". Navigazione a 4 voci (Home, Scopri, Libreria, Profilo). **`DESIGN_PRINCIPLES.md`** è stato riscritto su questa direzione: leggilo prima di toccare qualunque schermata. `tailwind.config.cjs` + `src/styles/global.css` restano la fonte di verità tecnica dei token.

## Cos'è

Sito di scoperta musicale: l'utente scrive una richiesta libera o sceglie una delle 8 atmosfere fisse, riceve 3 album (mai singoli) generati da Gemini e verificati su Discogs. Dietro, per le richieste vaghe, ci sono due fasi: prima le direzioni musicali, poi i dischi (vedi Convenzioni). Estetica: tema unico chiaro e caldo (carta vintage anni 70), densità bassa, copertina protagonista di ogni card. Nessuna modalità scura.

## Stack e architettura

- **Astro 4** (SSG, `astro build` → `dist/`) + **React 18** per le parti interattive, montate come isole (`client:load` / `client:idle`) dentro pagine `.astro`.
- **Tailwind 3** (`@astrojs/tailwind`, `applyBaseStyles:false` — il reset/base arriva dalla direttiva `@tailwind base` dentro `src/styles/global.css`, non dall'integrazione).
- **Funzioni serverless** — backend leggero: proxy verso Gemini/Discogs/iTunes/MusicBrainz/Open-Meteo, tengono le chiavi fuori dal client. Esistono **in due copie gemelle** (vedi "Deploy — Vercel" qui sotto): `api/*.js` (ESM, `export default handler(req, res)`) — **è cette che gira in produzione** — e `netlify/functions/*.js` (CommonJS, `exports.handler`), rimasta in stand-by dopo la dismissione di Netlify.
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
  components/            Header.astro (barra del marchio, solo mobile: stessa `.ft-topbar`
                         di /scopri), Footer.astro (solo desktop),
                         SideNav.astro (sidebar desktop), BottomNav.astro (barra fissa mobile),
                         NavItems.astro (voci nav condivise) — chrome, non isole
    islands/*.jsx         componenti React interattivi (client:load/idle)
  layouts/BaseLayout.astro  <head>, font, ViewTransitions; prop `immersive` (solo /scopri) —
                         salta .app-shell/nav e monta lo stage a schermo intero. Monta
                         AlbumDetailOverlay + AuthBridge globali in entrambi i casi.
  pages/*.astro          routing basato su file: index (= **Scopri**, ScopriApp — è la
                         pagina d'atterraggio, qui vive tutta la ricerca),
                         home (= le righe di prima, HomeApp), libreria, profilo,
                         statiche.
                         Vecchie rotte → redirect nel blocco `redirects` di
                         vercel.json, `/scopri` → `/` compreso
  data/*.js              dati statici puri: atmospheres, genres, featured pool, nav,
                         features (interruttori di visibilità, vedi Convenzioni)
  lib/*.js               wrapper con side-effect (Supabase, localStorage, fetch).
                         `coverCache.js` = cache client delle copertine, viva per
                         tutta la navigazione (vedi Convenzioni).
                         `albumLinks.js` = stessa cosa per i link di ascolto
                         (la cache che conta però è quella server, vedi Convenzioni)
  hooks/useAuth.js        hook condiviso sullo stato auth
  hooks/useFavorites.js   hook condiviso sui preferiti dell'account (tabella `favorites`)
                         `lib/spotify.js` = stato del collegamento (cache per utente)
                         + `playAlbum()`
  styles/global.css       token CSS, .card / .row-scroll / .app-shell / overlay, reduced-motion
api/*.js                 backend VIVO (Vercel): gemini, cover, album-lookup, weather, discogs
netlify/functions/*.js   le stesse cinque in formato Netlify — in stand-by, non servono traffico
api/links.js             link di ascolto per album (Spotify/Apple/YouTube) + cache
                         `album_links` — solo Vercel, nessun gemello
api/spotify/*.js         OAuth + riproduzione Spotify — solo Vercel, nessun gemello.
                         `_refreshToken.js` NON e' un endpoint: il prefisso `_` lo
                         esclude dal routing di Vercel (vedi Convenzioni)
api/README.md            dettagli sulle due copie
scripts/compare-functions.mjs  test di parità fra le due copie (`npm run test:parity`)
scripts/check-favorites.mjs    stato della tabella `favorites` (`npm run check:favorites`)
scripts/backfill-favorite-covers.mjs  riempie le `cover_url` mancanti (`npm run backfill:covers`)
supabase/migrations/*.sql  DDL — da eseguire manualmente nel SQL Editor Supabase, non c'è un runner
vercel.json              config di deploy in uso · netlify.toml  eredità, Netlify ora solo redirect
public/                  servito così com'è: le icone del marchio stanno alla RADICE
                         (favicon.ico, favicon-16/32, apple-touch-icon, icon-192/512,
                         mark-transparent-512/1024) perché browser e iOS cercano
                         /favicon.ico e /apple-touch-icon.png da soli, anche senza tag
brand/                   sorgenti del marchio (master-1024.png) — NON pubblicati:
                         un master dentro public/ finirebbe nel deploy e sarebbe
                         scaricabile senza che nessuna pagina lo usi. Vedi brand/README.md
```

**Componenti card riusati ovunque:** `AlbumCover.jsx` (copertina: spazio riservato, skeleton,
dissolvenza; le prime non aspettano, le altre scaglionate — vedi Convenzioni),
`MediaCard.jsx` (card cover-forward → apre l'overlay via evento `ft:open-album`, usata da
`HomeApp`/Libreria), `CardRow.jsx` (riga orizzontale con snap, solo `HomeApp`), `GenreTile.jsx`
(tile cromatica → link, sempre verso `/scopri?...`), `AlbumDetailOverlay.jsx` (schermata
dettaglio globale: cover, salva, ascolta, pannello IA + chat), `PlatformIcon.jsx` (i glifi
delle piattaforme di ascolto — disegnati in casa, non i marchi ufficiali: vedi il file).

**Solo nell'evento `/scopri`:** `VinylLoader.jsx` (attesa risultati: un disco che gira a
schermo pieno, con la puntina del giradischi che scende all'inizio e si solleva quando i
risultati sono pronti — non uno skeleton. Il "campo di vinili" a N dischi fluttuanti che
stava qui per un giorno è stato tolto, vedi Convenzioni),
`MusicChat.jsx` (SEZIONE 2: la chat libera su temi musicali, in overlay — vedi
"Stato attuale"), `ScopriResultCard.jsx` (risultato: riga orizzontale compatta — copertina piccola a sinistra,
anno · genere in `font-mono` poi titolo, artista, descrizione a destra. Tutte della stessa
dimensione — 2026-09-21, era copertina grande sopra e testo sotto, vedi Convenzioni).

## Stato attuale

### Navigazione e struttura (post-redesign)
- **`/` è Scopri, `/home` è la Home** (dal 2026-09-16 — vedi Convenzioni: è la trappola
  più facile in cui ricascare leggendo codice vecchio). Nessuna delle due è stata
  eliminata: si sono scambiate di posto.
- **3 voci in nav** (Home, Scopri, Libreria — non 4: il Profilo si apre dall'avatar in
  `AuthButton`, non dalla nav). La nav non compare su `/`, che è immersiva: lì le vie
  d'uscita sono le due icone in alto a destra (Libreria, account). Bottom nav fissa su mobile
  (`BottomNav.astro`, la voce "Scopri" è un disco accent in rilievo — vedi Convenzioni),
  sidebar su desktop (`SideNav.astro`), voci da `src/data/nav.js`. Vecchie rotte redirette
  in `public/_redirects` (`/salvati`→`/libreria`, `/collezione`→`/libreria?tab=collezione`,
  `/impostazioni`→`/profilo`, `/generi`→`/`, **`/scopri`→`/`**) e in `vercel.json` (stesse
  rotte, formato Vercel — vedi "Doppio deploy" più su). **La query string NON sopravvive a
  quel redirect**: misurato su `vercel dev`, `/scopri?atmo=notturno` risponde `location: /`
  e i parametri si perdono. Chi arriva da un vecchio link con parametri atterra sulla pagina
  giusta ma nello stato idle. Dentro il sito non succede (i link puntano già a `/?...`);
  coprire anche i link esterni vorrebbe dire una regola `has` per ogni parametro in
  `vercel.json`, e non è stata scritta.
- **Home** (`index.astro` → `HomeApp.jsx`): superficie leggera, **nessuna chiamata a
  Gemini/Discogs**. Titolo di saluto + barra di ricerca compatta (che lancia l'evento su
  `/scopri`, non cerca in-place) + righe orizzontali ("Consigli per \<momento\>" da
  data/ora/meteo, "Consigliati per te" stabile 24h, "Salvati di recente", "Atmosfere",
  "Esplora per genere", "I monoliti"). Ogni riga che avvia una ricerca linka a `/scopri?...`.
  **Saluto**: alla prima visita (flag `fuoritraccia_home_seen`) il titolo è "Benvenuto".
  Il **paragrafo editoriale** che stava sotto quel titolo ("Qui non si cercano canzoni…")
  **non c'è più** (2026-09-18): si è spostato su Scopri, che è l'atterraggio vero e quindi
  il posto dove una spiegazione la legge qualcuno. La Home è righe da sfogliare, non ha
  niente da spiegare. Il flag resta, perché decide ancora "Benvenuto" e la spaziatura del
  titolo. Dalle visite dopo: saluto orario (`GREETING[ctx.slot]`) o "Bentornato"
  (~30% dei caricamenti), col nome quando `useAuth()` lo conosce → "Buonasera, Davide". Mai
  l'email come nome.
- **Scopri** (`scopri.astro` → `ScopriApp.jsx`, `BaseLayout` con `immersive`): l'**evento**
  a schermo intero — qui vive tutta la ricerca (era in `SearchApp.jsx`, rimosso, che stava
  su `/`; la logica non è cambiata, si è solo spostata di file). Nessuna chrome di
  navigazione: in cima c'è **solo la barra del marchio** (`.ft-topbar`: logotipo
  FUORITRACCIA, icona Libreria, account), perché /scopri è la pagina d'atterraggio e una
  pagina d'atterraggio senza marchio non si sa di chi sia. **Dal 2026-09-18 quella barra
  è di tutto il sito**, non più solo di qui: `Header.astro` usa la stessa classe (vedi
  Convenzioni). Swipe verso il basso, Esc e la X
  chiudono verso `/` (`window.location.href = "/"`, una navigazione vera, non un reset
  locale). **Domanda aperta**: se /scopri è l'atterraggio, "chiudi e torna alla Home" vuol
  dire chiudere per andare dove? La X è rimasta com'era, la decisione è di navigazione e non
  è stata presa.
  Stato **idle** (nessun parametro in URL, es. tap sulla voce "Scopri" della bottom nav):
  titolo, **un testo che cambia alla prima visita** (vedi Convenzioni), barra di ricerca
  (l'ingresso principale), quattro atmosfere scelte dall'ora più "Altre atmosfere", e
  "Fai scegliere a FUORITRACCIA" (vedi Convenzioni, "Stato idle di Scopri"). Stato **attivo**
  (arrivo con `?mood=`/`?atmo=`/`?r=`/`?source=` già in URL — tap su un'atmosfera/genere in
  Home, "I monoliti", la barra di Home — oppure dopo una ricerca fatta qui): in alto resta
  **fissa solo la barra**; titolo e chip scorrono via, `VinylLoader` durante l'attesa, e i
  tre `ScopriResultCard` in lista —
  **tutti della stessa dimensione**, impilati uno sotto l'altro a ogni larghezza (non più tre
  in griglia da `sm` in su, vedi Convenzioni: "Card risultato — formato compatto").
  Nessuna card "principale" più grande: sono tre proposte pari. Il fondo è la stessa carta
  del resto del sito: a distinguere l'evento sono lo schermo pieno senza chrome e la
  transizione con cui ci si entra, non un tema diverso.
- **Scopri ha due sezioni, e la 2 è nuova (2026-09-22).** La **Sezione 1** è tutto
  quello descritto qui sopra: atmosfera o testo libero → tre album → "Affina". La
  **Sezione 2** (`MusicChat.jsx`) è una chat libera su temi musicali — artisti, generi,
  scene, storia — per le domande a cui prima si rispondeva aprendo un'altra IA. Si apre
  dall'icona a fumetto nella barra del marchio di `/scopri` (`MOSTRA_CHAT_MUSICA` in
  `features.js`), vive in un **overlay a `z-[50]`** e **non tocca la Sezione 1**: non ne
  cambia il layout, non rimonta `ScopriApp`, non ne condivide lo stato.
  Tre cose da non perdere:
  1. **La verifica Discogs qui non è costata niente**, ed è il perno di tutto il
     disegno. `api/gemini.js` verifica quando la risposta è JSON, `verifyAlbums` non è
     `false` e c'è un array `albums` di primo livello: filtra quell'array e
     **ri-serializza l'oggetto intero**, quindi le altre chiavi passano intatte. Basta
     chiedere al modello `{"risposta": …, "albums": […]}` e la garanzia "mai un album
     inventato" è la stessa della Sezione 1 — zero righe di backend, nessun gemello
     Netlify da allineare, nessun `test:parity` da rifare. **Se un giorno serve una
     terza superficie che consiglia dischi, si passa di qui.**
  2. **Le mini-card sono `ScopriResultCard` così com'è**, senza un prop in più: è già il
     formato compatto, e un tap apre la scheda di dettaglio — che sta a `z-[60]`, cioè
     **sopra** la chat e non dietro.
  3. **Il tasto indietro con due overlay impilati.** Chat e scheda spingono ognuna la
     propria voce `{ftOverlay:true}`, e un "indietro" ne deve consumare **una sola**. Il
     listener della chat salta il pop quando `window.__ftAlbumOpen` è ancora `true`
     (`AlbumDetailOverlay` lo libera solo in un `setTimeout(…, 0)`, quindi durante il
     giro sincrono dei listener è la prova che quel pop è suo). Senza quella riga un
     indietro chiudeva scheda **e** chat insieme — misurato con Playwright, non
     ipotizzato. Per la stessa ragione la guardia in `ScopriApp.onPop` è ora
     `__ftAlbumOpen || __ftChatOpen`: senza, tornando indietro si rileggeva `ftSearch` e
     si rifaceva il rendering dei risultati sotto.
  **Limite dichiarato di questa prima versione**: il filtro Discogs avviene sul server,
  prima che il client veda la risposta, quindi dalla chat **non si distingue** "zero
  album perché non ne ha citati" da "zero perché li ha scartati tutti". Chiuderlo
  vorrebbe dire far tornare alla function quanti ne ha buttati, cioè toccare entrambe le
  copie e rifare `test:parity`. Per ora la mitigazione sta nel prompt: i consigli vanno
  in `albums`, la prosa non fa elenchi di titoli.
  Non riusa `AlbumChatThread.jsx` (che resta vivo, per l'overlay): quello ha un album
  cablato nel prompt, risponde in testo semplice e non verifica niente. Condividono il
  linguaggio visivo (`.chat-bubble-*`), che è la parte che deve restare uguale.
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
  (`subfilters`) escludono i vincoli già attivi. **Il testo libero ha un punto d'ingresso
  solo: la barra** (il chip "+ altro" è stato tolto — due modi per la stessa cosa a due
  centimetri di distanza erano solo da spiegare). Tetto di `MAX_VINCOLI` = 5, con l'avviso
  che compare quando ne resta uno: oltre i 4-5 vincoli dentro "rispetta INSIEME…" il modello
  ne ignora qualcuno **in silenzio**, e i risultati sembrano casuali invece che vincolati.
  Al tetto l'ultimo arrivato non si scarta senza dirlo: si avvisa e il testo resta nella
  barra. Togliere un vincolo è sempre permesso, anche a tetto pieno, o si resterebbe
  incastrati a cinque senza poterne cambiare uno. Reset: **"Nuova ricerca"** accanto alla
  barra (o il tap su un'altra atmosfera, che azzera i vincoli passando da `runSearch`).
  Cambiare `source` azzera i vincoli (concetto solo-web).
- **In cima a Scopri resta inchiodata SOLO la barra.** Nell'header sticky c'è la barra (con
  "Nuova ricerca") e basta: titolo, chip e avvisi scorrono via. Prima ci stava tutto, ed
  erano ~240px sempre occupati su un telefono — un terzo dello schermo prima di un solo
  album. I chip stanno **sotto la barra**, in una riga sola: vincoli attivi (selezionati, si
  tolgono col tap), poi le proposte, poi la leva fissa.
  **Il ritorno in cima a una ricerca nuova è `stage.scrollTo({top:0})`**, non più uno
  `scrollIntoView` su un'ancora. L'ancora viveva dentro l'header `sticky`, e portarla "a
  inizio scrollport" scrollava finché l'header raggiungeva la sua posizione *naturale* —
  più in basso del necessario. Col loader, che occupa tutto lo schermo sotto la
  barra del marchio, quello spingeva il disco fuori vista e obbligava a risalire a mano
  quando arrivavano i risultati. `scrollTop = 0` fa la cosa utile (se eri in fondo alla
  griglia delle atmosfere torni su) e non può spingere niente oltre il bordo.
  Su telefono la riga della barra **non** va a capo (`flex-1 min-w-0` sulla barra, `shrink-0`
  sul pulsante, testo nascosto sotto `sm`): mandare "Nuova ricerca" a capo voleva dire una
  seconda riga fissa rubata ai risultati.
- **La barra, con una ricerca viva, AFFINA invece di ricominciare — e a deciderlo è il
  classificatore.** `submitFree` non tratta ogni invio allo stesso modo: una formula di
  somiglianza ("simile a X") e un artista o un disco riconosciuti da `album-lookup` avviano
  una **ricerca nuova**; tutto il resto diventa un affinamento del thread in corso. Il motivo
  sta in un esempio: scrivere "Calcutta" guardando risultati di "giornata al mare" è quasi
  sempre una richiesta nuova, e trattarla come affinamento darebbe musica da spiaggia
  vagamente Calcutta — un risultato sbagliato che sembra un modello stupido. La regola è meno
  spiegabile in una riga di "affina sempre", ed è una scelta consapevole: le derive silenziose
  costano più della spiegabilità. Due scorciatoie evitano la rete quando la risposta è certa,
  e `chiediLookup` sta fuori dal componente perché la usano in due — l'avvio di una ricerca e
  la barra — con `lookupGia` a impedire che la stessa domanda parta due volte.
  Il thread che arriva al backend non è "l'ultimo messaggio": `rerunWithFilters` rilancia il
  prompt **originale** più tutti gli affinamenti più i titoli già visti (`avoid` +
  `vistiInSessione`, ultimi 12). Vive solo nel client e in `history.state` — niente Supabase.
- **I sottofiltri propongono solo leve CONTESTUALI.** Il modello ne restituiva di tre tipi:
  `genre`, `era` e `axis` ("più ruvido", "più recenti"). Da quando la barra affina, gli
  `axis` sono un doppione peggiore: vocabolario chiuso che si ripeteva identico a ogni
  ricerca, e digitandoli si è **più precisi** di un'etichetta. `genre` ed `era` invece
  nascono dai tre dischi che hai davanti, e sono l'unica cosa che una barra vuota non può
  darti: **non li digiti perché non sai che esistono**. Non è comodità di inserimento, è
  conoscenza — ed è il motivo per cui non sono stati tolti tutti. Una lista **fissa** di 2-3
  sarebbe stata la scelta peggiore: sarebbe fatta proprio di `axis`, i meno preziosi, e
  comparirebbe anche dove non c'entra niente. `axis` è uscito dal prompt **e** da `KINDS`,
  così le voci salvate in `history.state` prima del cambio vengono scartate in lettura.
  Unica eccezione scritta da noi: **`LEVA_FISSA` = "meno conosciuti"**, che non è vocabolario
  ma una richiesta di prodotto che la gente vuole e non pensa a scrivere.
- **Collezione Unificata in 4 Tab** (`libreria.astro` → `LibraryTabs.jsx` e `CollectionApp.jsx`): La sezione si suddivide in **⭐ Salvati**, **📁 MP3**, **💽 CD** e **💿 Vinili**.
  - **Dati separati**: Salvati = tabella `favorites` (tramite `LibraryApp.jsx`), mentre MP3, CD e Vinili fanno capo a `collection_items` (tramite `CollectionApp.jsx`).
  - **Flag MP3**: Per le schede in formato MP3 è presente un interruttore di stato di download (`downloaded` in Supabase) per tracciare se il file è sul DAP (`✓ SÌ` / `✕ NO`).
  - **Promozione Formati**: Possibilità di aggiungere rapidamente un disco in un altro formato (es. Wishlist) senza perdere l'originale.
- **Profilo** (`profilo.astro` → `ProfilePanel.jsx`): blocco account (login/logout Google)
  + `SettingsPanel.jsx` (lingua, **aspetto della schermata Scopri: scuro/chiaro**,
  connessione Discogs `#discogs`). Sono uscite la **selezione lingua** (tre voci di cui due
  `disabled` con l'etichetta "presto") e la **piattaforma di streaming preferita**, che
  funzionava davvero ed è stata tolta proprio per quello: il suo unico effetto era
  **nascondere quattro pulsanti d'ascolto su cinque**. Ora nella scheda si vedono tutte, su
  una riga sola che scorre. `lang` resta in `settings.js` (sanificata e persistita);
  `streaming` è sparita dal modulo, e una chiave rimasta in `localStorage` viene ignorata.
  La sezione Spotify c'è ma è **nascosta** (`MOSTRA_SPOTIFY`): intera, titolo compreso —
  "collega per ascoltare senza uscire" senza il bottone sarebbe una promessa senza porta.
- **Overlay dettaglio album** (`AlbumDetailOverlay.jsx`, montato in BaseLayout): qualsiasi
  card lo apre con `ft:open-album`. Contiene cover, salva, i pulsanti **"Ascolta su"**
  (escono dal sito, aprono *il disco* — vedi Convenzioni) e — **oggi nascosto** —
  "Riproduci su Spotify" (audio senza uscire), pannello IA (`AlbumInfoPanel`) + chat. Apre
  con `history.pushState({ftOverlay:true})` così il tasto indietro lo chiude senza toccare
  la history di `ScopriApp` (che ora ignora `ftOverlay`).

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
- **Collezione**: CRUD Supabase (`collection_items`, tramite funzioni in `src/lib/collection.js`: `addItem`, `updateItem`, `deleteItem`, `listItems`, `decadeOf`, `normalizeFormat`), ricerca Discogs (`CollectionAddFlow`). Rimossa la sincronizzazione automatica pesante Discogs e l'importazione Excel, tenendo attiva l'API Discogs per la catalogazione manuale rapida.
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
  `MOSTRA_TOGGLE_SORGENTE`, `MOSTRA_SPOTIFY` e `LINK_DIRETTI_ALBUM` a `false`,
  `MOSTRA_CHAT_MUSICA` a **`true`**,
  `TEMA_SCOPRI_SCURO` a **`true`**). `TEMA_SCOPRI_SCURO` non nasconde niente: è il
  default di una preferenza vera, che l'utente cambia dal Profilo. **Un flag per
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
- **La verifica ha TRE esiti, e la differenza fra due di loro è la garanzia del sito**
  (2026-09-24). `verifyWithDiscogs` non risponde più `true`/`false` ma `"si"` (Discogs lo
  conferma), `"no"` (Discogs risponde e non lo trova: album inventato) e **`"boh"`** (non si
  è potuto accertare: rate limit, timeout, budget finito). Prima `"boh"` e `"si"` erano lo
  stesso `true`, quindi un disco **mai controllato** arrivava a schermo indistinguibile da
  uno verificato: da quando la verifica ha un budget complessivo quel caso esiste davvero,
  ed era invisibile. Ora al punto di chiamata gli incerti entrano **solo per arrivare a
  `MINIMO_ALBUM` = 3**, in coda ai sicuri e conservando l'ordine del modello (che è un
  ordine di preferenza, e il client mostra i primi tre tenendo gli altri come riserve). Le
  conseguenze sono le due che servono: nel caso normale, con Discogs che risponde, **non
  passa nemmeno un album non verificato** anche quando ce ne sarebbero cinque buoni; nel
  caso brutto si vedono tre dischi invece di una schermata vuota. Un `"no"` se ne va
  **sempre**, anche restando a mani quasi vuote: un album inventato non è mai meglio di un
  album in meno. Coperto da `npm run test:verifica`, che è lì perché sbagliare questa regola
  **non rompe niente in modo visibile** (escono lo stesso tre album, solo non verificati).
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
- **Card risultato — formato compatto (2026-09-21).** `ScopriResultCard` era copertina grande
  sopra e testo sotto, in griglia a tre colonne da `sm` in su. Ora è una riga orizzontale —
  copertina piccola (`w-20`/`w-24`) a sinistra, testo a destra, tutto dentro un'unica
  `.card.card-interactive.ft-carta` (stesso trattamento di `MediaCard`, non solo sulla
  copertina come nel formato precedente) — impilata verticalmente a ogni larghezza, non più a
  tre colonne: una riga stretta dentro una cella di griglia sarebbe stata schiacciata. Il
  motivo: un tap apre comunque l'overlay di dettaglio, quindi una copertina enorme costava
  scroll (specie su mobile, tre card una sotto l'altra) senza portare interazione in più. La
  descrizione va in `line-clamp-2` — a questa larghezza non c'è spazio per il testo intero,
  e comunque lo si legge nell'overlay dopo il tap.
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
- **`/` è Scopri e `/home` è la Home — si sono scambiate di posto (2026-09-16).** Nessuna
  delle due è stata eliminata: è cambiata la gerarchia, non il contenuto. Leggendo codice o
  commenti scritti prima, `"/"` vuol dire Home e `/scopri` vuol dire Scopri: è il contrario.
  **Quattro punti sapevano l'indirizzo a memoria**, e vanno tenuti allineati a mano perché
  nessuno di loro può importare `nav.js`:
  1. `FT_NAV` nello script di shell di `BaseLayout` (`["/home", "/", "/libreria"]`) — decide
     il *verso* della transizione di pagina. È una copia a mano di `NAV_LINKS`;
  2. `toScopri`/`fromScopri`, nello stesso script: ora confrontano con `"/"`. Sono ciò che
     fa restare **ferma** la pagina sotto durante la salita;
  3. la scorciatoia dello splash — `location.pathname !== "/home"`. I segnali che lo splash
     aspetta (`ft:home-ready` + quattro copertine) li emette solo `HomeApp`: puntata a `"/"`
     avrebbe messo l'atterraggio ad aspettare il tetto dei 2500ms a ogni prima visita.
     Coperto da `npm run test:splash`;
  4. i link interni, che ora puntano a `/?atmo=`, `/?mood=`, `/?r=`, `/?source=favorites`.
     Il redirect `/scopri`→`/` esiste e conserva la query, ma è per i link già in giro nel
     mondo: dentro il sito si punta all'indirizzo vero, non si fa rimbalzare l'utente.
  L'ordine delle voci di nav **non** è cambiato (Home, Scopri, Libreria) anche se Scopri è
  diventato la prima pagina: nella bottom nav la voce `raised` è il disco accent che sfonda
  il bordo, e un disco sollevato ha senso al centro. Chi sposta l'ordine sposta due cose
  insieme — la posizione del disco e il verso delle transizioni.
- **L'evento `/scopri`**: `BaseLayout` con `immersive` salta tutta la chrome (SideNav/Header/
  BottomNav/Footer) e monta un `<main transition:name="scopri-stage">` con la sua coppia di
  keyframes (`ft-scopri-rise`/`-fall`, in `global.css`) — non quelli generici di
  `main-content` (`ft-slide-in`/`-out`). Un solo gesto fisico, sempre lo stesso, a
  prescindere da dove porta l'altro lato della transizione: entra sempre da sotto, esce
  sempre verso sotto. `AlbumDetailOverlay`/`AuthBridge` restano montati anche qui (sono fuori
  dal ramo `immersive`). **Non c'è più nessuna uscita**: X, swipe verso il basso ed Esc
  sono stati tolti insieme quando Scopri è diventato l'atterraggio — erano le tre voci che
  dicevano "questa schermata è aperta sopra il sito", e sopra cosa, se è il sito? È rimasta
  la quarta, la salita da sotto, che adesso è l'ingresso. Si va avanti (Libreria, account
  in alto a destra), non indietro.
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
  scroll qualunque. Coperto da `npm run test:stage`.
- **La barra del marchio è la STESSA su ogni pagina** (dal 2026-09-18). Una sola regola,
  `.ft-topbar`, usata da `topBar` in `ScopriApp.jsx` e da `Header.astro`: carta piena
  (era vetro fino al 2026-09-22), altezza
  `--ft-topbar-h`, stesso logotipo, stesso passo orizzontale. Prima erano due barre
  diverse — Scopri vetro alto 52px, il resto del sito carta piena un po' più alta col
  logotipo di un gradino più grande — e passando da Scopri alla Libreria il marchio
  **saltava di posto e di dimensione**. Il markup resta duplicato perché una vive dentro
  un'isola React e l'altra è un componente `.astro` (non si importano fra loro): **la
  verità condivisa è la classe CSS**, quindi l'aspetto si cambia lì e non nei due file.
  Due differenze volute restano: `Header.astro` è `lg:hidden` (da desktop il marchio sta
  già in cima alla SideNav, una seconda riga sarebbe un doppione; /scopri la mostra anche
  lì perché è immersiva e la sidebar non ce l'ha) e non porta l'icona Libreria (là è
  l'unica via d'uscita, qui la Libreria è già nella bottom nav).
- **Quella barra è `sticky`, non `fixed`.** Prima lì c'era solo la X,
  flottante, e il contenuto la scansava con dei `pl-11` sparsi (barra di ricerca, titolo,
  occhiello). Col logotipo accanto quella soluzione non reggeva più: la spaziatura sarebbe
  dovuta diventare larga quanto il marchio, su telefono impraticabile. `sticky` risolve il
  problema alla radice — la barra occupa il suo spazio nel flusso, i `pl-11` sono spariti e
  non torneranno. Due conseguenze da non perdere: la barra di ricerca sticky si ferma
  **sotto** di lei (`top: calc(var(--ft-topbar-h) + env(safe-area-inset-top))`, non 0) e
  la safe area la gestisce ormai la barra del marchio, non più `.scopri-stage-header`. Il
  passo orizzontale sta nelle utility (`px-5 sm:px-6 lg:px-10`), le stesse del contenuto, o
  a desktop il logotipo non sarebbe in colonna col titolo. C'era anche una ragione in più
  per non usare `fixed`: un altro elemento fuori flusso in cima avrebbe allungato il tratto
  in cui `scrollTop` resta 0, cioè proprio la guardia dello swipe-to-close.
- **Le card sono CARTA, non vetro — e il vetro resta solo dove lavora.** Per qualche giorno
  le superfici (card con copertina, tile colorate, pillole "Ascolta su") sono state vetro
  smerigliato. Tolto, per due ragioni che vale la pena non riscoprire:
  1. **`backdrop-filter` ha senso dove dietro PASSA qualcosa**, e su una card ferma sopra un
     fondo pieno non sfoca niente: costa GPU e non si vede. La prova è che per farlo vedere
     era stato aggiunto un alone dietro la pagina, cioè **decorazione aggiunta per
     giustificare una tecnica** — il segnale che la tecnica fosse di troppo. L'alone è
     sparito insieme al vetro.
     **Dal 2026-09-22 non ne resta nessuna: nel sito non c'er più un solo
     `backdrop-filter`.** L'ultima era `.ft-topbar`, la barra del marchio, tenuta a
     vetro perché "su una fascia sottile l'effetto è accettabile, su una alta diventa
     una macchia" — ed era vero, ma la conclusione era quella sbagliata: la fascia
     sottile non era accettabile, era **meno evidente**. Con un velo al 55-72% il
     fondo passava sotto SFOCATO, grana compresa, e sopra ci si rimetteva la grana a
     piena forza: nella barra il rumore valeva quasi una volta e mezzo quello della
     pagina, e su un fondo fermo usciva come una striscia più chiara col bordo netto
     sotto il logotipo. **Misurato** sul build vero, tema scuro, 390px: al bordo della
     barra il salto era di 7 livelli su 255 (34,5 → 27,4 — la barra il 26% più chiara),
     contro gli 0,6 di rumore che restano adesso. Il vetro era anche già rimasto senza
     il suo motivo: stava lì per lasciar intravedere l'alone dietro lo stage, e
     quell'alone è stato tolto insieme al vetro delle card — quindi sfocava una
     campitura piatta, costo senza effetto. Ora la barra è la stessa carta del resto —
     `rgb(var(--ft-paper))` più la grana alla stessa forza del fondo — come già
     facevano la barra sotto (`.scopri-stage-header`), la bottom nav e l'intestazione
     della scheda. Le tende dei modali usano `bg-scrim/60`, non più un nero cablato;
  2. **era la lingua sbagliata.** Bordo chiaro sottile, luce speculare in alto
     (`inset 0 1px 0 rgba(255,255,255,…)`) e `saturate()` sono glassmorphism iOS; la carta
     vintage è opaca e non ha riflessi. Su fondo scuro quel filo bianco si legge come un
     bordo disegnato invece che come spessore.
  Al loro posto tre utility in `global.css`: **`.ft-carta`** (card con copertina: superficie
  piena, filetto d'**inchiostro** mai bianco, grana), **`.ft-carta-tinta`** (tile atmosfere e
  generi, striscia "a sorpresa", "I monoliti": campitura del propio colore + il gradiente di
  volume di sempre + grana) e **`.ft-pill-carta`** (pulsanti "Ascolta su"). La profondità
  torna a venire dal contrasto di superficie, che è il principio di
  `DESIGN_PRINCIPLES.md`.
- **La grana sta nel `background-image`, non in uno pseudo-elemento.** Così resta sempre
  **sotto** il contenuto senza dover sistemare z-index su ogni testo — con un `::after`
  posizionato la grana finirebbe sopra le etichette delle tile. Una sola immagine
  (`--ft-grana`) e un velo del colore della superficie steso sopra (`--ft-velo`) che ne dosa
  la forza: meno alpha = più grana. Il velo è per tema, perché **sul fondo scuro la grana ha
  bisogno di più presenza, non di meno** — il rumore su scuro si legge meno. Era proprio
  questo l'errore di partenza: la grana c'era ma era a `0.03` sullo scuro e viveva su
  `body::before`, cioè dietro card piene, quindi si vedeva solo nei margini. Se serve
  ritoccarla: `--ft-velo` per le card, `--ft-velo-barre` per le barre (barra del marchio e
  barra di ricerca di Scopri) e l'opacità di `body::before` per il fondo. Gli ultimi due
  vanno **insieme**: sono due modi di scrivere lo stesso numero, e appena divergono il
  bordo della barra si vede.
- **La tinta arriva dalla classe di sfondo.** `bg-atmo-*`, `bg-genre-*` e `bg-blue` portano
  ognuna il proprio `--ft-tinta` (terna di canali), che `.ft-carta-tinta` rilegge: aggiungere
  un'atmosfera è **una riga di CSS**, senza toccare né il componente né i dati. `GenreTile`
  non ha più un prop per scegliere il trattamento — la risposta era la stessa ovunque.
- **Le barre hanno il fondo OPACO della pagina, e la sua stessa grana** (2026-09-22 —
  è il contrario di quel che diceva questa riga fino a ieri, e il contrario è il punto).
  `.ft-topbar` e `.scopri-stage-header` sono `rgb(var(--ft-paper))` pieno. Un fondo con
  alpha aveva senso finché dietro lo stage passava un alone da lasciar intravedere;
  tolto quello, l'unico effetto dell'alpha era far arrivare nella barra la grana del
  fondo **in aggiunta** alla sua, cioè disegnare una fascia più chiara col bordo netto.
  Perché la barra sparisca davvero servono **due** cose insieme, e vanno tenute
  allineate a mano: stesso colore, e grana alla stessa **forza** del fondo — che è
  `--ft-velo-barre` (0,92 chiaro / 0,90 scuro = 0,08 / 0,10 di grana visibile), NON
  `--ft-velo`, che è il velo delle card e lascia passare meno grana. Se si tocca
  l'opacità di `body::before`, si tocca anche `--ft-velo-barre`. La dissolvenza in
  basso dell'header sta in un **pseudo-elemento**, non sulla regola: una `mask-image`
  sull'elemento vero sfumerebbe anche il suo contenuto, cioè i chip dei sottofiltri che
  stanno proprio lì in fondo.
- **Il respiro sotto la barra del marchio è `pt-4 sm:pt-8`, su tutte le schermate, e su
  /scopri NON sta sul contenitore condiviso** (2026-09-22). Home, Libreria e Profilo lo
  avevano già; Scopri stava a `pt-2 sm:pt-4` — 8px su telefono fra il logotipo e la barra
  di ricerca — e la parte alta si leggeva compressa. Il motivo per cui era stretto è però
  reale e non va disfatto: quel padding stava sul `<div>` che avvolge **sia** i risultati
  **sia** il `VinylLoader`, e il loader è alto `100dvh` meno la barra del marchio, quindi
  ogni pixel messo lì diventa scroll in più proprio mentre il disco gira. Perciò il
  contenitore non ha più `pt`, e il respiro se lo prendono i due rami per conto loro:
  `.scopri-stage-header` (che lo aggiunge solo con `!loading`, insieme a `pb-4`, cioè
  quando la barra di ricerca c'è davvero) e il `<div>` che avvolge lo stato idle. Chi
  rimette un `pt` sul contenitore riapre l'overflow durante il caricamento. Misurato dopo
  la modifica, 390×844: `scrollHeight === clientHeight` sia col loader a schermo sia coi
  tre risultati — nessuno scroll in più.
  **Il padding dell'header segue `mostraTestata`, non `!loading`** (2026-09-30). Con
  `!loading` il padding arrivava 720ms prima del contenuto: per tutta la salita della
  puntina `loading` è già false ma la barra è ancora vuota, e quei 32px spingevano il disco
  in basso di scatto a fine caricamento (segnalato come "si sposta un pelo più in basso").
  Misurato campionando il DOM ogni 40ms: disco da top 52 a 84 nel frame in cui finiva la
  ricerca; dopo, fermo a 52 fino allo smontaggio. È la stessa lezione di `revealResults`:
  **un pezzo di layout va legato allo stesso segnale del contenuto che contiene.**
- **Una campitura piatta contro una granulosa dello stesso colore si vede.** È lo stesso
  difetto sotto tre sintomi diversi, e conviene riconoscerlo al primo colpo: la fascia in
  fondo al vecchio campo di vinili mostrava "una riga netta", la barra di ricerca sembrava "una
  striscia marrone più scura", e fra header e loader si vedeva "una cesura". In nessuno dei
  tre casi il colore era sbagliato — usavano già `--ft-paper`. Era che la pagina ha la grana
  (`body::before`, che sta *sotto* il contenuto e quindi non traspare da una superficie
  opaca), mentre quelle superfici erano lisce. La cura è sempre la stessa: dare alla
  superficie la **stessa grana**, ancorata al viewport (`background-attachment: fixed`) o le
  due trame vanno fuori fase, e spostare l'eventuale dissolvenza dal `background` alla
  **maschera**, così sfuma anche la grana invece di comparire di colpo.
  **Quarto sintomo, stessa malattia (2026-09-22): la fascia sotto il logotipo.** Lì il
  colore era di nuovo quello giusto — il difetto era la grana, che nella barra a vetro
  arrivava due volte (quella del fondo, sfocata e vista attraverso il velo, più la sua).
  È la variante da riconoscere: non solo "liscio contro granuloso", anche **granuloso di
  una forza diversa**. Il metro è numerico e va usato: si campiona una colonna di pixel
  vuota attraverso il bordo, e se il salto supera il rumore (qui ~1 livello su 255) è
  una riga che si vede.
- **`backdrop-filter`: la trappola del prefisso `-webkit-`, che oggi non ha più soggetto
  ma va riletta prima di rimettere del vetro.** Il minificatore CSS toglie i prefissi che
  ritiene inutili per i target moderni, e lì sbaglia: Safari supporta `backdrop-filter`
  **solo** come `-webkit-backdrop-filter` fino a iOS 17 (l'unprefixed arriva con Safari 18).
  Su quegli iPhone il vetro non è né vetro né ripiego opaco — il `@supports not (...)` non
  scatta, perché il prefisso *è* supportato — ma un velo translucido non sfocato, il
  peggiore dei tre esiti. La difesa era un `@supports (-webkit-backdrop-filter: blur(1px))`,
  che il minificatore non può dichiarare ridondante. **Dal 2026-09-22 quel blocco è stato
  tolto**: non c'è più un solo `backdrop-filter` nel foglio (vedi la convenzione sulle
  barre), quindi difendeva il nulla. Chi rimette del vetro da qualche parte lo riscriva
  insieme, o il difetto torna silenzioso e solo su iOS. E **verifichi in `dist/`**, non nel
  sorgente: nel sorgente il prefisso c'era già, ed è sparito lo stesso.
- **La pagina sotto durante l'apertura di `/scopri`**: deve restare **ferma** (è la
  custodia), non scivolare di lato con lo slide generico. `transition:animate` è statico per
  pagina e non sa dove stai andando, quindi lo script di shell in `BaseLayout` marca `<html>`
  con `data-ft-transition="scopri-open"|"scopri-close"` prima dello swap, e due regole in
  `global.css` (`ft-scopri-under-out`/`-in`) scavalcano quelle di Astro. Vincono perché Astro
  genera le sue dentro `@layer astro` e queste sono senza layer — **non metterle in un
  layer**. Il marcatore va tolto su `astro:page-load`, o la navigazione dopo eredita il
  trattamento sbagliato.
- **Scopri dice una cosa diversa alla PRIMA visita** (2026-09-18). Nello stato idle, sotto
  il titolo, c'è un solo `<p>`: alla prima apertura porta l'intro lunga ("Qui non si
  cercano playlist, si cercano album interi…"), arrivata dalla Home; da lì in poi il
  sottotitolo breve ("Raccontaci cosa cerchi o come ti senti, ti proponiamo tre album").
  Tre cose da non disfare:
  1. **è testo, non un modale**: sta nel flusso sopra la barra di ricerca e non blocca
     niente — chi sa già cosa vuole cerca senza chiudere nulla;
  2. **un elemento solo per i due testi**, stesse classi: così barra di ricerca, tile
     atmosfere e striscia sorpresa non si spostano di traverso quando il testo cambia;
  3. **la memoria è del browser, non dell'account** (`ft_scopri_intro_seen` in
     localStorage, scritta col timestamp): Scopri si sfoglia anche da sloggati, quindi
     legarla a Supabase avrebbe lasciato fuori proprio chi l'intro deve leggerla. Chi
     pulisce i dati del browser la rivede una volta, ed è accettato.
  Lo stato React parte da `false` — cioè dal testo breve — perché è quello che finisce
  nell'HTML statico: al contrario si vedrebbe un lampo di testo lungo a ogni visita. La
  chiave si scrive **subito** al mount e non alla fine della visita: a tenere l'intro a
  schermo è lo stato React, non il localStorage. Conseguenza accettata: chi atterra su `/`
  con `?atmo=`/`?mood=` già in URL (vecchi link in giro per il mondo) consuma la chiave
  senza aver visto l'intro, perché quella vive nel ramo idle.
  Il registro di voce è **plurale** ("Ti aiutiamo", "Raccontaci"): il sito parla come una
  redazione, non come un assistente. Se si riscrive quel testo, va tenuto lì.
- **Tile che vivono già nella pagina di destinazione**: le atmosfere nello stato idle di
  `/scopri` usano `onSelect` di `GenreTile` (chiama `runSearch` e annulla la navigazione)
  invece di navigare. Navigare vorrebbe dire far cadere e risalire lo stage per una ricerca
  che è in-place. L'`href` resta comunque, per tasto destro e crawler.
- **Le 8 atmosfere: nomi poetici, non più aggettivi diretti (2026-09-29).** Erano "Carica",
  "Malinconico" ecc.: corretti ma generici, la stessa scelta di qualunque app di mood. Ora
  sono frasi brevi e visive (**Fiamma viva**, **Respiro lento**, **Sole alto**, **Luci
  soffuse**, **Pioggia sul vetro**, **Fuori orbita**, **Ore piccole**, **Testa bassa**),
  pensate per specchiarsi a coppie (Fiamma viva/Respiro lento = energia alta/bassa, Sole
  alto/Pioggia sul vetro = umore opposto) e senza una parola ripetuta fra loro. Il `key`
  tecnico (`carica`, `rilassante`…) **non è cambiato**: URL, `direzioniCache` e cronologia
  non sanno che la label è cambiata.
  **Il `gloss` è una frase completa, e ci sta per intero: al massimo 36 caratteri**
  (2026-09-30). Per un giorno ha portato i nomi dei generi ("Prog, psichedelia, kraut:
  viaggi a occhi chiusi"), per spiegare una label ambigua. Su un telefono però veniva
  **troncato a metà parola** ("Musica pe...", "cantautorato che..."), e il registro da tag
  stonava coi titoli. Ora è poetico come la label ("Viaggi da fare a occhi chiusi."). La
  misura non è estetica: una tile su 390px ha ~137px di testo a 12px in due righe, cioè
  ~38 caratteri. Il compromesso è dichiarato: la card è diventata tutta evocativa, i generi
  veri stanno solo nei `prompts`. Il tetto lo controlla `npm run test:atmosfere`.
- **Stato idle di Scopri: la barra comanda, le atmosfere sono quattro, scelte dall'ora
  (2026-09-30).** Il testo libero è l'ingresso principale, e visivamente vinceva la griglia
  di otto card. Ora: titolo "Cosa ti va di ascoltare?" (era "Scegli la tua atmosfera", un
  invito alle card), barra più alta e con un filetto **solo nello stato idle** (in quello
  attivo è sticky e torna compatta), placeholder che ruota fra tre esempi (`ESEMPI_RICERCA`,
  solo a campo vuoto e senza fuoco; l'`aria-label` resta fisso), e un separatore "oppure
  scegli un'atmosfera" prima della griglia.
  **Gli esempi del placeholder stanno sotto i ~20 caratteri**: misurati col font nel
  browser, a 320px la barra ha 172px di testo. Il primo giro aveva "Una sera di pioggia, con
  un rosso…" e a schermo usciva "con un ro", cioè lo stesso troncamento tolto dalle card.
  **Le card in vista sono quattro**, le più adatte all'ora del telefono (`FASCE_ORARIE` in
  `data/atmospheres.js`, quattro chiavi per fascia, la prima col badge "per quest'ora"), e
  le altre quattro stanno dietro "Altre atmosfere", che le apre sul posto. Nessuna esce dal
  prodotto. Il mescolamento chiesto il 2026-09-29 resta, ma **dentro** i due gruppi, non
  fra loro: alle undici di sera Luci soffuse deve essere in vista, non pescata a caso.
  "Pioggia sul vetro" non è mai la consigliata, di proposito: la malinconia non è un'ora, il
  segnale giusto sarebbe il meteo (escluso: niente rete per questa schermata).
  Misurato a 390px: con la barra di Safari (664px visibili) barra, quattro card e "Altre
  atmosfere" stanno sopra la piega (fondo a 625px); alla PRIMA visita no (721px), perché
  intro e suggerimento occupano più righe. La striscia "a sorpresa" resta sotto su telefono.
  **L'ordine si calcola DOPO il montaggio, mai in render. È la regola che conta.** Il primo
  mescolamento (2026-09-29) stava in un `useMemo`, e dava un errore di idratazione a OGNI
  caricamento: l'HTML esce dal build con un ordine, il browser ne calcolava un altro, e React
  (#418/#425, poi #423) buttava via l'isola e la ridisegnava da zero. Il sito sembrava
  funzionare, e lo si è visto solo campionando la console col build vero. Vale per tutto
  ciò che dipende da caso, ora o browser (ordine, ora locale, localStorage): stato iniziale
  uguale a quello del build, valore vero in un `useEffect`. Nel frattempo la griglia
  mostra quattro sagome vuote della stessa altezza, così non si sposta niente.
  La riga di pillole in modalità `?source=favorites` **non** segue questo ordine: sono
  sottofiltri su cui si torna più volte nella stessa sessione, e restano fisse.
  **Le icone in alto**: da tablet in su hanno l'etichetta visibile ("Chiedi", "Libreria");
  su telefono non c'è posto, e lo dice una riga sotto l'intro **solo alla prima visita**
  (stesso `introPrimaVisita`). Gli `aria-label` c'erano già.
- **Campi di testo — 16px reali (anti-zoom iOS)**: Safari iOS zooma sui campi con font-size
  < 16px al focus. Regola base in `global.css` (`input/textarea/select { font-size:16px }`) +
  **niente utility `text-*` sub-16px sugli `<input>`** delle superfici ridisegnate (si tengono
  compatti con padding/altezza). Mai `user-scalable=no` nel viewport. Focus dei campi: `rgba(36,28,21,.35)`, mai
  l'arancio (`.ft-searchfield` sposta il focus sul contenitore a pillola via `focus-within`).
- **Le due fasi di `/scopri`, e quando NON si applicano.** Con temperature 0.0 e una sola
  domanda "dammi 3 album", il modello si ferma sempre sul centroide più ovvio: per "giornata
  al mare" usciva l'estate radiofonica e mai il reggae. Ora una chiamata piccola chiede sei
  **direzioni musicali** (`DIRECTIONS_SYSTEM`), se ne pescano **tre a caso** e la chiamata
  vera chiede un album per ciascuna. La diversità diventa un vincolo scritto nella domanda
  invece di una speranza affidata al prompt.
  Le direzioni di ogni atmosfera stanno in **`src/lib/direzioniCache.js`**: dal secondo tap
  in poi la chiamata in più sparisce, e la varietà resta perché la casualità sta in **quali
  tre** si pescano — non nel richiederne sei ogni volta.
  **Dal 2026-09-21 sopravvive ai reload, non solo ai cambi pagina** (era una `Map` a livello
  di modulo, come `coverCache`). La differenza non è teorica: `/scopri` fa reload VERI —
  "Nuova ricerca" è `location.href = "/"` — quindi quella Map si svuotava di continuo e
  quasi ogni ricerca ripagava il round trip della fase 1, che sta **prima** della ricerca
  vera e quindi si somma tutto all'attesa. **Misurato** (backend finto: direzioni 1,8s,
  album 2,2s, copertine lente): 5309ms a cache fredda → **3297ms a cache calda**.
  Si persistono **solo le otto atmosfere** (`atmo:<key>`), non le ricerche digitate: le
  atmosfere si ripetono e sono otto, una frase scritta a mano quasi mai è identica due
  volte — così lo spazio è limitato per costruzione invece che da una potatura da
  mantenere. C'è una `VERSIONE` nel file: cambiarla invalida tutto il salvato, ed è quello
  che va fatto se si riscrive `DIRECTIONS_SYSTEM`, o si continueranno a servire direzioni
  generate col prompt vecchio per trenta giorni.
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
- **Ogni fetch del percorso di caricamento ha un timeout — e la prima della fila è quella
  che conta (2026-09-21).** Il sito si è bloccato in produzione: disco che gira, nessun
  risultato dopo 30 secondi, **nessun errore a schermo**. La causa era `fetchDirections`
  (fase 1, le direzioni musicali): l'unica `fetch` del flusso senza `AbortController`.
  È la **prima** chiamata di rete di ogni ricerca vaga, e se la function `gemini` non
  risponde quell'`await` non si risolve mai: non si arriva nemmeno alla ricerca vera — che
  un tetto ce l'ha, 28s — quindi `loading` resta `true` per sempre. La rete di sicurezza
  esisteva ma era installata **dopo** la chiamata che si piantava, il che è peggio di non
  averla: dà l'impressione che il caso sia coperto.
  La regola che ne esce: **in `runSearch` ogni `await` che sta PRIMA del `try` principale è
  un punto in cui il caricamento può restare appeso per sempre**, perché lì nessuno chiama
  `setLoading(false)`. Oggi sono due e sono entrambi protetti: `fetchDirections`
  (`DIRECTIONS_TIMEOUT_MS`, 8s — più basso dei 28s della ricerca vera, perché è un di più
  sulla varietà: se tarda si salta e si cerca lo stesso) e `listFavorites()` (try/catch che
  mostra un errore). Chi ne aggiunge un terzo lo protegga allo stesso modo.
  **Come si riproduce senza il backend vero** (è così che è stato trovato, dopo che una
  prima ipotesi sbagliata era già stata deployata a vuoto): `npm run build`, poi servire
  `dist/` con un server finto che implementa `/.netlify/functions/*` e sa ritardare a
  comando ogni singola funzione, e pilotarlo con Playwright campionando lo stato del DOM
  ogni secondo (loader presente? card? titolo? errore?). Con la finta chiamata "direzioni"
  che non risponde il difetto si vede subito: 35 secondi di loader immobile. Vale più di
  qualunque rilettura del codice — la diagnosi fatta "a mente" era stata sbagliata.
- **Lo scaglionamento delle copertine ha un TETTO, e sta dentro `AlbumCover` (2026-09-24).**
  Il ritardo e' `(index % SCAGLIONI) * 350ms`, con `SCAGLIONI = 8`: al massimo 2,45s,
  invece di crescere all'infinito con la posizione nella lista. Segnalato come "le cover in
  Preferiti non si caricano finche' non riclicco su Preferiti": in `LibraryApp` l'indice
  arrivava crudo da `filtered.map`, quindi con 30 salvati l'ultima copertina partiva dopo
  **10,5 secondi** e con 60 dopo 21. Il "riclicco e ci sono" e' la prova del meccanismo, non
  un caso: al secondo montaggio `readCover` le ha gia' in cache e compaiono subito.
  **Il tetto sta nel componente e non nei chiamanti apposta**: `CollectionApp` se l'era
  scritto a mano (`coverIndex={n % 8}`), `LibraryApp` se l'era dimenticato. Un difetto che
  dipende da cosa passa il chiamante si ripresenta al prossimo elenco che qualcuno aggiunge.
  Ora i chiamanti passano la posizione vera e basta.
- **L'anno in Collezione: due colonne, due significati, e la sync ne riempiva una di
  bugie (2026-09-24).** `collection_items` ha `original_year` (l'anno dell'album) e
  `edition_year` (l'anno della stampa posseduta), separate apposta. Ma
  `discogsItemToRow` scriveva **lo stesso** `it.year` in tutte e due, e quel valore viene
  da `basic_information` della collezione Discogs, cioe' e' l'anno della STAMPA. Sintomo
  segnalato: *In the Court of the Crimson King* comprato in ristampa risultava del 2010
  invece che del 1969. La strada "aggiungi da ricerca" non aveva il difetto, perche'
  `action:"release"` in `api/discogs.js` interroga il MASTER e da' l'anno vero: e' la
  collezione sincronizzata a non avere quel dato.
  Ora `original_year` resta **vuoto** quando non lo si sa: meglio non saperlo che saperlo
  sbagliato. E `annoDaMostrare()` in `CollectionApp` decide cosa scrivere sulla card, con
  una regola che **ripara anche le righe gia' salvate col difetto senza toccare il
  database**: quando i due anni coincidono non si puo' distinguere "album e stampa sono
  della stessa annata" da "il valore e' stato copiato", quindi si scrive `stampa <anno>` —
  che nel dubbio e' comunque **vero**, perche' quella stampa la possiedi davvero.
  `original_year` nudo si mostra solo quando aggiunge informazione, cioe' quando e' diverso
  dall'anno della stampa. Coperto da sei casi.
  **Resta aperto**: per avere l'anno originale anche sulle righe sincronizzate servirebbe
  risolvere il master di ogni disco (`master_id` c'e' in `basic_information`, ma
  `normalizeCollectionItem` non lo passa). E' una chiamata Discogs per disco, quindi su una
  collezione di 200 dischi sono 200 richieste e qualche minuto: va fatto a parte, non
  dentro la sync.
- **Dentro una funzione serverless ogni chiamata di rete ha un tetto, e la SOMMA ha un
  budget (2026-09-24).** Segnalato come "caricamento lentissimo e spesso errore, e le
  copertine spesso non compaiono". Erano due difetti diversi con la stessa forma: attese
  senza limite dentro una funzione che la piattaforma uccide a 10 secondi. Quando muore,
  il client riceve una pagina HTML invece di un JSON e a schermo esce un errore generico.
  **La ricerca.** `verifyWithDiscogs` prova per gradi (master/release × titolo intero/senza
  parentesi): fino a **4 chiamate in fila per album**, su 5 album, cioe' fino a 20 richieste
  a Discogs in una sola invocazione. E `cercaSuDiscogs` non aveva **nessun** timeout.
  **Misurato** eseguendo la funzione reale contro una Discogs finta: a 900ms per chiamata
  la sola verifica costava 3,6s **oltre** alla chiamata al modello; a 2500ms costava
  **10,0s, cioe' esattamente il limite**. Con Discogs morta, 60s. Ora: `DISCOGS_TIMEOUT_MS`
  2,5s per chiamata e `DISCOGS_BUDGET_MS` 3,5s complessivi per tutti gli album insieme
  (un solo orologio, non uno per disco). Dopo: 2,5s sia con Discogs lenta sia con Discogs
  morta. **Il tetto della singola chiamata e' il minimo fra il suo e il budget residuo**:
  senza quel legame il totale arrivava a budget + timeout (misurato 5008ms con budget 3500),
  perche' una chiamata avviata un istante prima della scadenza si prendeva comunque i suoi
  2,5s pieni.
  **Il prezzo, e come e' stato ridotto** (2026-09-24): oltre il budget gli album rimasti
  non sono verificati, e l'alternativa non era verificare meglio, era la funzione uccisa,
  che non verifica niente **e** mostra un errore. Il fail-open e' gia' il comportamento per
  "errore"/rate limit, quindi non e' un concetto nuovo, e' lo stesso esteso al tempo. Ma
  "non verificato" non vuol piu' dire "passa": vedi la convenzione sui **tre esiti** piu'
  su. Un album incerto entra solo se senza di lui non si arriva a tre, quindi finche'
  Discogs risponde in tempo il sito continua a mostrare **solo** dischi confermati.
  **Le copertine.** In `cover.js` le tre fonti partono in parallelo ma si **aspettano in
  ordine** di priorita': se iTunes non trova, si finisce ad aspettare MusicBrainz, che ha
  una pausa di cortesia, un retry da 1,3s e i controlli su archive.org (1-1,8s l'uno).
  Sommati sfondano il limite. Ora `RISOLUZIONE_BUDGET_MS` = 7s taglia sempre in tempo.
  **Misurato** col caso peggiore (iTunes a vuoto, MusicBrainz 503 con retry, 4s a chiamata):
  ~9,8s teorici → **7,0s**. Una risposta "non trovata" vale piu' di una funzione uccisa,
  perche' il client mostra il placeholder invece di restare in attesa.
  **Un esito scaduto NON si scrive in cache** (`cache:"scaduto"` nella risposta): "non si e'
  fatto in tempo a cercare" non e' "cercato e non trovato", e scriverlo marcherebbe il disco
  senza copertina per trenta giorni per una lentezza di un momento.
  **`matchOk()` accetta i prefissi di catalogo**, ed e' la meta' del problema copertine:
  su Apple Music il disco si chiama "Ambient 1: Music for Airports" mentre noi chiediamo
  "Music for Airports". Dice va sotto soglia e il controllo mutuo delle parole fallisce
  (le parole in piu' stanno nel candidato), quindi iTunes — la fonte VELOCE — mancava dischi
  che aveva, e la risoluzione cadeva sul ramo lento. Il terzo criterio accetta quando le
  parole chieste sono le **ULTIME** del candidato. **La posizione e' tutto**: "OK Computer"
  NON deve pescare "OK Computer OKNOTOK", dove le parole in piu' sono un SUFFISSO. Coperto
  da nove casi veri, prefissi e suffissi insieme.
  **La regola generale**, che vale per la prossima funzione: in una serverless, un `await`
  di rete senza timeout e' un difetto anche quando il servizio di solito e' veloce, perche'
  il costo non e' la lentezza ma la MORTE della funzione. E dove gli `await` sono piu' di
  uno, il timeout per chiamata non basta: serve un budget sulla somma, e il tetto del
  singolo va legato a quanto ne resta.
- **Un sovraccarico di Google si riconosce e si dice (2026-09-23).** Il sito è sembrato
  rotto per due giorni. La causa non era nel repo: Google rispondeva
  `503 UNAVAILABLE — "This model is currently experiencing high demand"`. Il codice però
  trasformava un guasto temporaneo in un sintomo illeggibile, e questo sì era nostro:
  1. **`err.status` di `@google/genai` spesso NON c'è.** Nei log si leggeva
     `Modello "gemini-3.5-flash" non disponibile (?)` mentre il messaggio conteneva
     `got status: 503 Service Unavailable`. Leggendo solo `err.status`, la funzione non
     distingueva un sovraccarico da un modello ritirato. Ora `statoDi()` guarda **anche
     dentro il testo** del messaggio: è da lì che arriva il numero.
  2. **Cambiare modello non serve contro un sovraccarico**: il limite è la capacità, e
     tocca tutti i modelli. La catena li provava tutti in fila, fallendo ogni volta. Ora
     su 429/5xx si fa **un solo ritentativo sullo STESSO modello** dopo 800ms, che è la
     mossa con una probabilità reale di riuscire.
  3. **Non c'era un tetto di tempo complessivo**, e questo è il difetto che rendeva tutto
     illeggibile: i tentativi in fila sfondavano il limite di esecuzione di Vercel (10s sul
     piano gratuito), la funzione veniva **uccisa prima di rispondere**, il client riceveva
     una pagina HTML invece di un JSON, `res.json()` falliva e a schermo usciva
     "Qualcosa è andato storto". Ora `BUDGET_TENTATIVI_MS` = 8s chiude i tentativi in
     tempo per rispondere.
  4. **Il messaggio mentiva.** Ora la function risponde **503 con `motivo:"sovraccarico"`**
     e le due superfici (`ScopriApp`, `MusicChat`) scrivono "In questo momento ci sono
     troppe richieste e il servizio non risponde. Non è colpa tua: riprova fra un minuto."
     Non è cosmesi: con l'errore generico l'utente crede a una regressione e smette di
     riprovare, che è l'unico gesto che funziona.
  Verificato eseguendo la `generateWithFallback` **reale** contro un finto `@google/genai`
  che risponde come Google: `statoDi` legge 503 dal messaggio, tutto-503 marca
  `ftSovraccarico` in 2,4s (dentro il budget di 8s), e un 503 seguito da un successo
  **recupera al secondo tentativo**. Poi end-to-end sul build vero, con la rete tracciata
  (`gemini -> 503`): entrambe le superfici mostrano il messaggio giusto e la barra di
  ricerca resta a schermo. `npm run test:parity` conferma le due copie allineate.
  **La lezione di processo, che è costata più del bug**: davanti a "non va", la prima cosa
  da chiedere sono i **log di Vercel**, non il diff delle proprie modifiche. La diagnosi è
  stata cercata per due giorni dentro commit innocenti (`REGOLA_VOCE` è stata tolta dal
  prompt della ricerca per un sospetto poi smentito dai log) mentre la risposta stava in
  una riga. Il secondo segnale gratuito è **quale dei due messaggi** appare a schermo:
  "Nessun album verificato trovato" = la chiamata è riuscita e il modello non ha dato
  album; "Qualcosa è andato storto" = la chiamata è **fallita**. Sono due strade opposte e
  si distinguono senza aprire niente.
- **Una ricerca a mani vuote deve lasciare la BARRA a schermo (2026-09-23).** Era un
  vicolo cieco vero, segnalato in produzione come "va a vuoto e poi si blocca": la
  testata (barra di ricerca + "Nuova ricerca") era gated su `revealResults`, e
  `revealResults` lo accende **solo** `VinylLoader.onSettled`. Ma il loader è montato su
  `loading || (hasResults && !revealResults)`: con zero risultati `loading` va a false e
  `hasResults` è false, quindi il loader **si smonta senza chiamare `onSettled`** e
  `revealResults` resta false per sempre. A schermo restavano l'errore e "Riprova", che
  rilancia la **stessa** ricerca: nessun modo di scriverne un'altra senza ricaricare la
  pagina dal logotipo. Ora la condizione è `mostraTestata = revealResults || (!!error &&
  !loading)`. Il motivo per cui la barra era legata a `revealResults` vale solo mentre il
  disco è a schermo — non deve comparirgli accanto e rimpicciolirlo a metà animazione — e
  con un errore il disco non c'è, quindi non c'è niente da proteggere.
  **Il difetto NON era nel commit che l'ha fatto emergere**: la guardia stava lì dal
  2026-09-20, e per giorni non si è vista perché una ricerca vuota era rara. Quando le
  risposte hanno cominciato a tornare vuote, il vicolo cieco è diventato il sintomo. È il
  caso da tenere a mente: **una guardia che dipende da un segnale emesso solo nel percorso
  felice si rompe nel percorso infelice, e lo fa in silenzio.** Chi aggiunge un altro
  `revealResults &&` si chieda prima cosa succede a quel pezzo quando la ricerca fallisce.
  Riprodotto e verificato col banco di prova: mock che risponde `albums: []`, poi si
  campiona il DOM. Prima: `barra=false`. Dopo: `barra=true`, col percorso normale
  invariato (disco da solo fino ai risultati, poi barra e card nello stesso frame).
- **`REGOLA_VOCE` NON sta nel prompt della ricerca, e la sua assenza è deliberata**
  (2026-09-23). Ci era entrata col giro sui trattini lunghi ed è stata tolta quando la
  ricerca in produzione ha cominciato a tornare vuota. **Non è dimostrato che fosse lei**:
  dall'ambiente di sviluppo remoto non si raggiunge Gemini, quindi non è stato possibile
  misurarlo. Ma era l'unica modifica entrata nel percorso di ricerca, e conteneva "niente
  elenchi puntati e niente markdown" dentro un prompt che chiede un JSON fatto di array,
  in una chiamata con `responseMimeType: "application/json"`: un'istruzione che contraddice
  il formato richiesto. Col sito rotto non si tengono in piedi le ipotesi. Resta attiva
  dove non tocca la ricerca: `AlbumInfoPanel`, `AlbumChatThread`, la chat della Sezione 2.
  Conseguenza accettata: le descrizioni sotto gli album possono tornare ad avere qualche
  trattino lungo. **Per rimetterla ci vuole una prova contro il modello vero**, non un
  altro tentativo al buio.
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
- **Una copertina salvata è un'IPOTESI, non una garanzia** (2026-09-24). `coverUrl` può non
  caricarsi: URL scaduto, immagine rimossa, o l'host che rifiuta il collegamento da un altro
  dominio. È il caso della Collezione, dove `cover_url` arriva da Discogs
  (`basic_information.cover_image`) e punta a un server che non è il nostro. Finché
  l'`onError` di `AlbumCover` cadeva dritto sul segnaposto, un disco con una copertina
  salvata rotta restava **senza copertina per sempre**, mentre lo stesso disco senza niente
  salvato la trovava: il contrario di quello che ci si aspetta, ed è il sintomo segnalato
  ("le cover in Collezione non si caricano proprio", mentre quelle di Scopri sì). Ora un
  `coverUrl` che fallisce fa **ricadere sulla risoluzione normale**, la stessa di un album
  che non ne ha una. Il componente memorizza **quale** URL ha fallito, non un booleano: così
  se il prop cambia il ripristino è automatico e non serve un effetto di azzeramento che
  rischia il ciclo. La via veloce resta intatta: una copertina salvata che si carica non
  genera **nessuna** chiamata al server (verificato). Conseguenza da accettare: se le
  copertine Discogs fallissero tutte, una collezione grande farebbe una chiamata a
  `/api/cover` per disco, scaglionata (vedi `SCAGLIONI`). Una copertina giusta che arriva
  tardi vale più di un segnaposto che non arriva mai.
- **Link di ascolto: si risolvono UNA volta per album, e la cache non è un'ottimizzazione.**
  `api/links.js` risponde alla scheda di dettaglio con i link che aprono *il disco* su
  Spotify, Apple Music, YouTube e YouTube Music, e li scrive in `album_links` (migration
  `0008`). Stesso pattern di `cover_cache`: stessa normalizzazione di artista/titolo (così
  le due cache parlano dello stesso disco con la stessa chiave) e si memorizza **anche
  l'esito negativo**, perché "cercato e non trovato" e "mai cercato" sono due cose diverse.
  La differenza è che qui la cache è un **vincolo**: la YouTube Data API v3 concede ~100
  ricerche al giorno nel piano gratuito, e una risoluzione a ogni apertura di scheda la
  brucia in una sessione di prova. Da qui tre scelte che vanno insieme:
  - **una riga per piattaforma**, non una colonna per piattaforma: ognuna porta il proprio
    `stato` (`ok` / `none` / `riprova`) e il proprio `riprova_dopo`, perché "non trovato"
    (definitivo, 30 giorni) e "quota esaurita" (torna domani) non hanno lo stesso tempo di
    recupero. Aggiungere una fonte non richiede una migration;
  - **la risoluzione parte all'apertura della scheda**, non quando compaiono i risultati:
    tre album per ricerca contro uno solo, quello che è stato davvero aperto;
  - **una sola chiamata a YouTube per due pulsanti**: `youtube.com` e `music.youtube.com`
    condividono il video id.
  Chiave assente = fonte **spenta**, e uno stato spento **non si scrive in cache**: se lo
  facessimo, il giorno in cui la chiave arriva l'album resterebbe marcato "non trovato" per
  trenta giorni senza che nessuno abbia mai cercato davvero. Come per `cover`, il campo
  `cache` nella risposta (`hit` | `parziale` | `miss` | `off` | `errore-*`) si legge dal
  pannello Rete senza aprire nessuna dashboard.
- **I pulsanti "Ascolta su" sono link di RICERCA, ed è una scelta.** Aprono la piattaforma
  con artista e titolo già scritti; l'album lo sceglie chi ascolta. Sembra un passo in più e
  invece è il punto: dello stesso disco esistono normale, deluxe, remaster, ristampe, e un
  link diretto sceglie l'edizione al posto dell'utente sbagliando in silenzio — nessuno si
  accorge di stare ascoltando la deluxe se non la voleva. In più è istantaneo: da flag
  spento l'overlay non chiama `/api/links`, quindi niente attesa, niente scheletri, niente
  quota YouTube consumata. La strada opposta è scritta per intero e spenta da
  `LINK_DIRETTI_ALBUM` (`src/data/features.js`): **è una funzione decisa contro, non
  rimandata** — riaccenderla così com'è riporta il problema delle edizioni. Quello che
  varrebbe la pena, semmai, è il link diretto *solo dove esiste una sola edizione*, e per
  quello il pezzo difficile (risoluzione + verifica + cache) è già lì. La migration `0008`
  non è mai stata eseguita e `YOUTUBE_API_KEY` non è mai stata presa: non c'è niente da
  smontare.
- **Un pulsante di ascolto o apre quel disco, o non c'è.** *(vale quando
  `LINK_DIRETTI_ALBUM` è acceso — oggi non lo è.)* Spotify e Apple Music passano
  dallo stesso matching severo delle copertine (Dice ≥ 0.85 su artista **e** titolo): niente
  match, niente pulsante. YouTube ha un controllo più morbido — e deve averlo, perché il
  titolo di un video è scritto a mano ("Gazzelle - Superbattito (Full Album) [HD]") e non
  passerebbe mai un confronto per insieme di parole: si chiede che contenga tutte le parole
  del titolo e che l'artista compaia nel titolo **o** nel nome del canale (i canali
  ufficiali "- Topic" hanno l'artista solo lì). Amazon Music è l'eccezione dichiarata: non
  esiste un'API self-service, quindi il suo è e resta un link di **ricerca**, costruito nel
  client da `data/streaming.js`. Per questo non passa dal backend e non manca mai — è anche
  il motivo per cui la riga non resta vuota quando la funzione non risponde (`npm run dev`).
  Le piattaforme della scheda si dichiarano lì: `scheda` (compare fra i pulsanti) e
  `risolta` (il link lo trova il backend). Tidal e Bandcamp hanno `scheda: false` — per loro
  avremmo solo una ricerca, e la scheda ormai promette di aprire il disco; restano fra le
  preferenze in `SettingsPanel`, dove quella promessa non c'è.
- **Skeleton**: `.skeleton` (carta) / `.skeleton-on-blue` (pannello IA) danno solo fondo
  + sweep `ft-shimmer`. **Il raggio va nel markup**, non nella classe: uno skeleton deve
  avere la forma dell'elemento che sostituisce (`rounded` per le cover, `rounded-pill`
  per le righe di testo). `--sk-delay` su un antenato sfasa lo shimmer. Mai spinner,
  mai "Caricamento…" nudo. **Eccezione dichiarata**: l'attesa risultati dentro l'evento
  `/scopri` è `VinylLoader.jsx` (il disco singolo col braccio — vedi Convenzioni sotto),
  non uno skeleton — coerente col resto (risponde allo stato `loading`, non è motion a
  caso), ma è l'unico punto del sito con un'attesa figurativa invece che una
  forma-fantasma.
- **`VinylLoader` — il disco singolo con la puntina (2026-09-19).** Per un giorno qui c'è
  stato un "campo di vinili": 18 dischi sparpagliati che fluttuavano in loop e poi
  convergevano in 1-3. **È stato tolto** — non convinceva, e ogni disco costava tre livelli
  animati su un campo largo quanto lo schermo, che su desktop si sentiva. Al suo posto è
  tornata la versione precedente (commit `1222d33`), un disco solo con il braccio del
  giradischi: tre elementi animati in tutto invece di 18×3, quindi il problema di
  prestazioni non si ripresenta per costruzione. Il codice del campo (scatter, `TARGET_SETS`,
  keyframes di deriva) è stato **rimosso**, non spento con un flag: non era una funzione da
  poter riaccendere, era un disegno scartato, e le sue regole CSS non le condivideva nessuno.
  Com'è fatto: tutto in un SVG, il disco gira in 1.8s a giro (33⅓ giri, la velocità vera),
  il braccio **scende** dal suo appoggio e appoggia la puntina sul bordo con un micro-
  rimbalzo che la rende fisica, poi deriva lentissimo verso il centro seguendo il solco. Il
  riflesso di luce **non** ruota col disco: sta fermo, è la lampada della stanza, ed è quello
  che rende leggibile la rotazione (i trattini sull'etichetta fanno il resto: un disco di soli
  anelli concentrici è simmetrico per rotazione, ruotarlo non si vedrebbe).
  Le due rotazioni del braccio stanno su **due gruppi annidati** attorno allo stesso perno
  perché animano la stessa proprietà e si annullerebbero a vicenda; `transform-box: view-box`
  più un'origine in coordinate del viewBox, o l'origine sarebbe il bounding box del gruppo e
  non il perno. Tutto in `animation`, mai in `transition`: il loader nasce già montato quando
  la richiesta parte, quindi non c'è nessunleftharounds cambio di classe da cui far partire una
  transizione — in una versione ancora precedente il braccio nasceva già "abbassato" e non si
  muoveva affatto.
  **Il braccio entra E esce, ed è il motivo per cui il componente ha ancora `onSettled`.**
  Alla fine del caricamento non sparisce di colpo col resto: `loading` passa a false, la
  classe `is-leaving` sostituisce la discesa con `ft-tonearm-lift` (il braccio si solleva a
  -16°, un filo oltre il riposo, così si legge come un gesto e non come un ritorno esatto sui
  propri passi), e solo dopo `EXIT_MS` (720ms, **deve combaciare con la durata in
  `global.css`**) `onSettled` dice a `ScopriApp` di mostrare le card. È lo stesso patto che
  aveva il campo di vinili con la sua fase "selezione": cambia l'animazione, non il
  contratto — il loader resta montato un attimo oltre `loading` e avvisa quando ha finito.
  Se l'utente affina mentre il braccio si sta alzando, `loading` torna true, la cleanup
  dell'`useEffect` su `[loading]` annulla il timer e — togliendo la classe — la regola della
  discesa torna in vigore e il browser la fa ripartire da sola: nessun ref, nessuna guardia,
  nessun `onSettled` in ritardo su una ricerca già ripartita. `resultCount` **non esiste
  più**: serviva a scegliere su quanti target convergere, e un disco solo non ha target.
  **`onSettled` non basta più da solo a rivelare le card (2026-09-20).** Barra/chip/titolo
  e le tre `ScopriResultCard` erano gated su `!loading`/`hasResults`, che diventano veri
  nello stesso istante in cui arrivano i dati — non quando il braccio ha finito di sollevarsi.
  Per `EXIT_MS` il disco (ancora a schermo intero, ancora animato) si ritrovava ad avere
  sopra di sé una barra e dei chip appena comparsi, che gli rubavano spazio: sembrava
  rimpicciolirsi di scatto a metà animazione. Ora barra, "Nuova ricerca", chip e `activeLabel`
  sono gated su `revealResults` (lo stesso segnale delle card), non su `!loading`/`hasResults`:
  il disco resta SEMPRE a schermo intero per tutta la sua vita — mai compresenza con altro —
  e quando sparisce, tutto il resto compare insieme, nello stesso frame. Vale anche per un
  affinamento su una ricerca già viva: prima i chip restavano visibili (dati vecchi) per
  tutto il caricamento e solo barra/titolo sparivano e ripopavano a scatto; ora tutto si
  nasconde durante il caricamento e riappare insieme, come al primo avvio.
  **Le copertine vuote per un attimo erano un bug distinto, stesso momento.** Le tre card
  hanno sempre `index < 3`, quindi `priority` sempre vera: `AlbumCover` partiva a scaricare
  la copertina solo al MONTAGGIO, che coincideva con l'istante di reveal — testo già a
  schermo, immagine no. `precaricaCopertine`/`precaricaUnaCopertina` in `ScopriApp.jsx`
  avviano il fetch (stessa funzione `cover`, stessa cache `coverCache.js`) appena gli album
  sono noti — cioè mentre il disco gira ancora — e scaldano anche la cache HTTP del browser
  con `new Image()`, non solo l'URL. `VinylLoader.onSettled` attende quella promise (con un
  timeout di sicurezza, `COVER_PRELOAD_TIMEOUT_MS`) prima di rivelare le card: se il
  precaricamento è già concluso `AlbumCover` trova la cache già scritta e monta l'immagine
  vera al primo render, senza passare dallo skeleton. Se scade il timeout, `AlbumCover` fa
  comunque il suo fallback esistente (skeleton + fade-in): non è stato aggiunto nessuno
  stato nuovo, solo un anticipo di uno che c'era già.
  **Quel tetto è 600ms, e deve restare sotto `EXIT_MS` (720ms) — 2026-09-21.** È la durata
  della risalita della puntina, che avviene comunque: finché l'attesa delle copertine ci sta
  dentro, **non costa un millisecondo**, è nascosta da un'animazione già dovuta. Era 2500ms,
  ed era sbagliato su entrambi i fronti: in produzione le copertine ci mettono molto di più
  (caso peggiore osservato: 19 secondi), quindi quel tetto si spendeva **per intero e senza
  risultato** — due secondi e mezzo di disco che gira in più, e il riquadro vuoto lo stesso.
  Il peggio dei due mondi. **Misurato** sullo stesso banco di prova: 6925ms → 5309ms al
  primo tap, solo per questa riga. Chi lo rialza sopra `EXIT_MS` rimette in conto tempo che
  l'utente aspetta davvero.
  **Irrobustimento di `precaricaCopertine` (2026-09-21), che NON era la causa del blocco.**
  La promise per copertina non chiama mai `reject`, ma un throw dentro l'executor di una
  `new Promise` diventa un rifiuto automatico — e `coverPreloadRef.current.then(...)` non
  aveva un gestore di rifiuto, quindi in teoria un rifiuto avrebbe bloccato `revealResults`
  per sempre. Chiuso comunque su tre livelli (`.catch()` finale su `precaricaCopertine`,
  try/catch attorno a `readCover` e alla costruzione dell'URL, `.then(onOk, onErr)` nel punto
  d'uso), ma **va detto chiaro perché non si perda tempo la prossima volta: non era questo il
  difetto che bloccava il sito.** Ipotesi plausibile, deployata, e il blocco è rimasto
  identico. La causa vera era `fetchDirections` senza timeout — vedi la convenzione
  "Ogni fetch del percorso di caricamento ha un timeout".
  **Colori.** Il vinile resta bruno scuro in entrambi i temi (identità di contenuto, non
  superficie — stessa logica delle atmosfere), con un filetto in `--ft-ink` (che si capovolge
  col tema, come `--ft-rule-soft`) che lo stacca dal fondo anche quando il fondo è scuro
  quanto lui; quel filetto sta **fuori** dal gruppo che ruota, perché è un cerchio e ruotarlo
  non si vedrebbe. Etichetta e foro leggono `rgb(var(--ft-accent))` e `rgb(var(--ft-paper))`,
  quindi seguono `data-ft-tema` da soli. **Il braccio invece è argento fisso**
  (`#9AA0A6`/`#C8CCD0`/`#E6E9EC`, tre costanti in cima al file): è metallo, non una superficie
  del sito, e capovolgerlo col tema lo farebbe sparire dentro il disco sul chiaro o dentro il
  fondo sullo scuro. Prima ereditava i bruni del disco e non si distingueva da lui. L'effetto
  metallico sono **tre tratti sovrapposti** sullo stesso asse — scuro largo, argento sopra,
  e un filo di luce spostato di un pixel in perpendicolare — invece di un gradiente su
  `stroke`, che avrebbe voluto una `<defs>` in più per lo stesso risultato.
  Nessuna lettura di tema o di `prefers-reduced-motion` nel componente: la regola generale in
  fondo a `global.css` azzera ogni `animation`/`transition` del sito.
  **Durante il caricamento sparisce tutto tranne la barra del marchio**: il contenitore
  (`.ft-vinylwait`) riempie `100dvh` meno l'altezza della barra e centra disco e didascalia.
  **Non ha un fondo suo**, e questa è la parte da non disfare: carta e grana sono quelle
  della pagina, che passano sotto il disco senza cuciture. Il campo di vinili aveva invece una
  sfumatura opaca in fondo per rendere leggibile la didascalia sopra i dischi che le passavano
  dietro, e quella campitura piatta contro la grana della pagina è esattamente il difetto
  descritto più su ("una campitura piatta contro una granulosa dello stesso colore si vede") —
  andava raccordata a mano. Con un disco solo dietro la didascalia non passa niente, quindi la
  sfumatura non serve e il problema non esiste: **non reintrodurla.**
  `scopri-stage-header` resta montato anche durante il caricamento, ma **svuotato**: quello
  che sparisce è il suo contenuto — barra di ricerca, "Nuova ricerca" — dietro
  `{!loading && (...)}`, non il contenitore. Stesso trattamento per `activeLabel` (il titolo
  tipo "Malinconico"): si aggiorna insieme a `setResults`, non all'avvio della ricerca, quindi
  senza una guardia `!loading` in più si vedrebbe il titolo della ricerca PRECEDENTE sopra il
  disco di quella nuova.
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
- **Niente trattino lungo nel testo del sito** (2026-09-22). L'inciso fra lineette
  (`—`, `–`) è la punteggiatura più riconoscibile dei testi scritti da un'IA, e basta a
  far suonare artificiale una frase per il resto giusta: FUORITRACCIA deve leggersi come
  qualcuno che di dischi ne capisce, non come un assistente. Al suo posto una virgola, i
  due punti, o due frasi separate. **Si riscrive la frase, non si sostituisce solo il
  segno.**
  La parte che conta però non è il copy statico: **gran parte della prosa che si legge
  sul sito la scrive Gemini**, non il codice. Le descrizioni sotto ogni album, il
  pannello "note di copertina", le risposte delle due chat. Correggere le nostre frasi e
  lasciare i prompt com'erano avrebbe sistemato le poche e nessuna di quelle che l'utente
  legge davvero. Per questo la regola vive in **`src/data/voce.js`** (`REGOLA_VOCE`) ed è
  agganciata a **tutti e quattro** i prompt che producono testo per lo schermo:
  `RESPONSE_SCHEMA_HINT` in `ScopriApp`, `AlbumInfoPanel`, `AlbumChatThread` e il
  `SYSTEM` di `MusicChat`. Chi ne aggiunge un quinto la agganci lì, o quella superficie
  tornerà a parlare come le altre non parlano più.
  Tolto anche dagli esempi che il modello legge: l'elenco dei dischi già visti passava
  come `- Artista — Titolo`, cioè gli insegnava proprio quello stile; ora è
  `- "Titolo" di Artista`.
  Due note su dove NON è stato tolto, per non rifare il giro a vuoto: i **commenti del
  codice** lo usano ovunque e restano così (non sono "il sito"); fa eccezione quelli
  dentro lo script inline di `BaseLayout`, che Astro **serve nell'HTML** e quindi
  finiscono davvero nel file, pur senza comparire a schermo. E un `—` resta dentro
  `supabase-js`, che è libreria di terzi nel bundle. Il terzo è `REGOLA_VOCE` stessa,
  che per dire "non usare il trattino lungo (— o –)" deve per forza nominarlo: finisce
  nel prompt, mai a schermo. Il controllo che vale è
  `grep -o "—" dist/ --include=*.html --include=*.js`: se compare qualcosa fuori da
  quei tre casi, è copy da riscrivere. Oggi sono 50 occorrenze, tutte lì: 6 per pagina
  (i commenti dello script di shell, ripetuti su 8 pagine) più le due dei bundle.
- **Metadati catalogo** (anno, etichetta, formato, numero di catalogo): `font-mono`
  (Courier Prime), sentence case o `tracking-meta` (.08em) — mai il tracking pesante di
  prima, mai come stile decorativo per etichette generiche.
- **`font-sans` è Bricolage Grotesque, non più Archivo (2026-09-21).** Confrontati prima a
  schermo (mock statico, stesso markup/CSS del sito, font veri) su titolo grande e testo
  piccolo, in entrambi i temi: Bricolage ha forme più tonde/morbide di Archivo, percepibile
  soprattutto nel titolo — una scelta di tono, non solo tecnica, decisa guardandoli
  affiancati. **`font-mono` (Courier Prime, metadati catalogo) e `font-logo` (Inter 800,
  solo il logotipo) restano invariati**: hanno la propria dichiarazione di `font-family` e
  vincono sempre su quella ereditata da `body`, qualunque cosa dica `body` — non serve
  escluderli a mano. Bricolage è un variable font con asse `opsz` oltre a `wght` (Archivo
  aveva `wdth`+`wght`): `font-optical-sizing: auto` su `body` (`global.css`) lascia scegliere
  al browser il taglio ottico giusto per la dimensione resa — più sostenuto su tag/chip
  piccoli, più espressivo sui titoli — senza bisogno di `font-variation-settings` manuali per
  breakpoint. Tre punti dove il nome del font è cablato, tutti aggiornati insieme: il
  `<link>` Google Fonts in `BaseLayout.astro` (sintassi a intervallo `opsz,wght@12..96,200..800`,
  non pesi fissi — serve a scaricare l'intero range interpolabile), `fontFamily.sans` in
  `tailwind.config.cjs`, e `body{font-family}` in `global.css` (la fonte che conta per il
  fallback prima che Google Fonts risponda — gli altri due sono config/CDN, non CSS servito).
- **Raggio**: sempre `rounded` (14px). `rounded-pill` solo barra ricerca + chip.
- **Profondità**: contrasto di superficie (`paper` < `paper-card` "sopra", `paper-sunk`
  "sotto"). Nessuna ombra a riposo; solo `.card-interactive` su hover/tap.

## Design system

> **Fonte del "perché": `DESIGN_PRINCIPLES.md` (riscritto).** Qui solo il riassunto dei token.
> Verità tecnica: `tailwind.config.cjs` + `src/styles/global.css`.

**Palette** — 6 ruoli, definiti come **variabili CSS** (vedi la sezione "il sito è scuro"):
i valori qui sotto sono quelli del tema chiaro. Profondità dal contrasto di superficie, mai
da ombre/bordi/texture.
`paper` `#EFE4CF` (fondo) · `paper-card` `#FBF7EC` (superficie "sopra": card, righe, nav) ·
`paper-sunk` `#E7DAC1` (superficie "sotto": ricerca, chip, input) · `paper-deep` `#DCCDB2`
(placeholder/skeleton) · `ink` / `ink-body` / `ink-secondary` / `ink-muted` ·
`accent` `#C1471E` (hover `accent-hover`, testo-su-carta `accent-text` `#8A3413`) ·
`blue` `#17324F` (registro "note di copertina": pannello IA, callout).
`genre.{rust,ochre,avocado,teal,plum,brick}` = tile categoria (Scopri) — via `toneForIndex(i)`.
`mustard` + `bg-surprise-tape` = **solo** striscia "Sorprendimi".

**Font**: `font-logo` Inter 800 (solo logotipo) · `font-sans` Bricolage Grotesque (tutto il
resto — 2026-09-21, era Archivo: variable font con asse `opsz` oltre a `wght`,
`font-optical-sizing: auto` su `body` sceglie il taglio ottico per la dimensione resa) ·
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
`.ft-topbar` (barra del
marchio, la stessa su ogni pagina — carta piena e grana del fondo, nessun vetro), `.ft-carta` (card con
copertina), `.ft-carta-tinta` (tile colorate, striscia "a sorpresa", "I monoliti") e
`.ft-pill-carta` (pulsanti "Ascolta su") — vedi Convenzioni: sono carta stampata, non vetro.
Reduced-motion centralizzato in fondo al file (copre anche `::view-transition-*`).

**Variabili CSS** `:root`: `--ft-*` colori, `--radius`, `--radius-pill`, `--hover-shadow`,
`--ft-grana` (l'immagine della grana di stampa), `--ft-velo` (quanta se ne vede sulle
CARD: è per tema) e `--ft-velo-barre` (quanta se ne vede sulle BARRE — deve corrispondere
all'opacità di `body::before`, o la barra si stacca dal fondo), `--bottom-nav-h`, `--ft-topbar-h` (la usano in tre: la barra del marchio — su ogni
pagina —, l'offset `top` della barra di ricerca sticky di Scopri, che le si ferma sotto, e
il loader di Scopri, che occupa lo schermo meno lei), `--ease-fluid`, `--ease-out`
(riusare questi easing, non inventarne).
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
| `YOUTUBE_API_KEY` | link YouTube e YouTube Music in `api/links.js` (`search.list`) | No — assente = quei due pulsanti non compaiono, il resto della scheda funziona. **Quota gratuita ~100 ricerche/giorno**: regge solo perché ogni album si risolve una volta e resta in `album_links`. Google Cloud Console → Credenziali, con "YouTube Data API v3" abilitata sul progetto |
| `SPOTIFY_CLIENT_ID` / `SPOTIFY_CLIENT_SECRET` | **anche** i link Spotify in `api/links.js` (Client Credentials Flow, token app-level: nessun account utente coinvolto) | No per la scheda — assenti = niente pulsante Spotify. Sono le stesse credenziali dell'OAuth qui sotto |
| `SPOTIFY_CLIENT_ID` / `SPOTIFY_CLIENT_SECRET` / `SPOTIFY_REDIRECT_URI` | collegamento e riproduzione Spotify (`api/spotify/*`) | Impostate su Vercel (2026-09-12). Assenti = 503 / `?spotify_error=not_configured`. **`SPOTIFY_REDIRECT_URI` deve coincidere alla lettera con quella registrata nella dashboard Spotify**, o lo scambio del code fallisce con `invalid_grant`. In locale punta a `http://127.0.0.1:4321/...` (Spotify non accetta `localhost`, vuole l'IP di loopback), su Vercel al dominio di produzione: sono due valori diversi |
| `PUBLIC_SUPABASE_URL` / `PUBLIC_SUPABASE_ANON_KEY` | login, Preferiti (`favorites`), Collezione | No per sfogliare il sito, **sì per salvare**: assenti = niente login e niente salvataggi |
| `SUPABASE_SERVICE_ROLE_KEY` | scrittura cache copertine (`cover_cache`) **e cache link di ascolto** (`album_links`) | No — assente = copertine e link funzionano ma non si cachano. **Da verificare su Vercel**: se la risposta di `cover` o di `links` dice `cache:"off"`, è questa che manca. Su `links` non è un dettaglio: senza cache ogni apertura di scheda brucia una ricerca YouTube |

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
- **Trappola dei test che estraggono codice dal sorgente** (`affina`, `direzioni`, `tema`,
  `splash`): su Windows un `git checkout` o un `merge` riscrive i file con terminatori
  **CRLF**, e un'ancora che contiene un a capo *seguito da altro testo* — per esempio la
  chiusura di una funzione — smette di trovare qualunque cosa. Il codice è giusto e il test
  fallisce: è successo davvero, subito dopo un merge. `test:affina` normalizza i terminatori
  prima di estrarre; se un altro di questi test comincia a dire "non trovo X" dopo
  un'operazione git, il sospetto è quello, non il codice.
- `npm run test:affina` — la barra di Scopri: quando affina e quando ricomincia. Esegue il
  corpo **reale** di `submitFree` con le euristiche vere e un `album-lookup` finto. Serve
  perché sbagliare quella decisione **non rompe niente in modo visibile**: escono lo stesso
  tre album, solo sbagliati.
- `npm run test:tema` — il tema sopravvive ai cambi pagina. Estrae la funzione **reale**
  `__ftApplicaTema` da `BaseLayout.astro`, ne verifica la priorità delle fonti (URL,
  sessione, preferenza salvata, default) e simula lo swap di Astro: azzera gli attributi di
  `<html>` come fa il router, poi controlla che il riaggancio rimetta il tema. Verifica
  anche che il listener sia su `astro:after-swap` e non su `astro:page-load`.
- `npm run test:stage` — la geometria dello stage di Scopri. **Sostituisce `test:swipe`**,
  che provava lo swipe-to-close: quel gesto non esiste più, e un test senza soggetto passa
  sempre raccontando di una funzione che non c'è. Restano le due cose fragili e vere:
  `.scopri-stage` deve avere `height` e non `min-height` (con `min-height` non scrolla e la
  salita da sotto diventa una corsa di 1800px che sembra uno scroll), e la barra di ricerca
  sticky deve fermarsi **sotto** la barra del marchio e non a `top: 0`. Controlla anche che
  non sia rimasto un `closeEvent` orfano.
- `npm run test:direzioni` — la guardia che accende le due fasi di `/scopri`. Esegue il
  corpo **reale** di `avviaRicercaLibera` con `album-lookup` finto e controlla che
  "giornata di sole in spiaggia" arrivi marcata vaga, che artista/disco preciso/"simile a X"
  non lo siano, e che un `album-lookup` irraggiungibile non spenga le direzioni. Tiene anche
  il punto fermo che `looksLikeTitle` è `true` su quelle frasi: se un giorno tornasse ad
  essere la guardia, il test lo dice.
- `npm run test:verifica` — i tre esiti della verifica Discogs e chi passa il filtro.
  Esegue il corpo **reale** di `verifyWithDiscogs` e il filtro del punto di chiamata,
  ritagliati da `api/gemini.js`, contro una Discogs finta che si può rendere lenta o guasta.
  Serve perché sbagliare questa regola **non rompe niente in modo visibile**: escono lo
  stesso tre album, solo non verificati. Tiene anche il punto che con Discogs morta si
  finisce con tre album e non con zero.
- `npm run test:atmosfere` — quale atmosfera si vede a che ora. Usa il modulo reale
  `data/atmospheres.js`: ogni ora sta in una sola fascia, la mappatura concordata è
  rispettata, a ogni ora e a ogni mescolamento ci sono sempre tutte e otto (quattro in vista,
  quattro dietro "Altre atmosfere"), e nessun `gloss` supera i 36 caratteri.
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
- Migration Supabase: eseguire `supabase/migrations/000{1..8}_*.sql` **manualmente** nel SQL Editor, in ordine numerico. Nessun runner configurato.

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
end-to-end.*

*Aggiornato il 2026-09-17, dopo la pubblicazione su `main`: **il tema scuro è stato guardato
e funziona** — su Scopri e sul resto del sito. Restano da vedere a occhio i **cinque modali
della Collezione**, che sono diventati scuri per conseguenza della conversione della palette
e non per una scelta guardata schermo per schermo (usano ancora lo shim di leggibilità in
`global.css`), e le pagine statiche. E resta **tutto quanto su mobile**, dove non si è
ancora visto niente.*
- Schermate: Home, Scopri (idle e attivo), overlay dettaglio, Libreria (entrambi i tab), Profilo.
- **Nuovo, non ancora visto a schermo**: la transizione di apertura/chiusura dello stage
  (`ft-scopri-rise`/`-fall`, verso corretto da qualunque pagina, non solo da Home), i
  sottofiltri sticky in alto. Costruito e verificato solo in build/JS-DOM
  (`npm run test:overlay`), non a occhio in un browser reale.
  *I tre risultati in griglia sono stati guardati a schermo con `vercel dev` il
  2026-09-18, tema chiaro e scuro, desktop e mobile (375px).*
  **Nuovo (2026-09-19): `VinylLoader` è tornato al disco singolo con la puntina** (vedi
  Convenzioni) e va riguardato a occhio: il braccio argento su entrambi i temi, la discesa
  all'avvio, e soprattutto **l'uscita** — la puntina deve sollevarsi prima che le card
  compaiano, e se si affina mentre si sta alzando deve riscendere senza strappi. Guardato
  finora solo come fotogrammi fissi renderizzati fuori dal sito (component reale + CSS
  buildato, tema chiaro e scuro), mai nel flusso vero.
  **(2026-09-20) Sincronizzazione del reveal con `revealResults` — verificata da uno screen
  recording reale del 2026-09-21, estraendo i fotogrammi.** Confermato: il disco ora sparisce
  del tutto in un frame e barra/chip/titolo/card compaiono nel frame successivo con
  `ft-rise` (fade-up ~400ms) — nessun ridimensionamento a metà animazione, il difetto
  originale è chiuso. La sensazione di "non perfettamente fluido" riferita insieme al video è
  probabilmente il taglio netto disco→contenuto in sé (nessuna dissolvenza incrociata fra i
  due), non un residuo del vecchio bug: da confermare, non ancora deciso se migliorarlo.
  **Il precaricamento copertine (`precaricaCopertine`), invece, nello stesso video non basta**:
  la copertina di un album è rimasta un riquadro piatto per tutti i 19+ secondi della
  registrazione, ben oltre il timeout di sicurezza di 2500ms. Causa probabile isolata da
  `api/cover.js` (non verificabile dal vivo dall'ambiente di sviluppo remoto, che non ha
  accesso in uscita a iTunes/MusicBrainz/Last.fm): il titolo ufficiale su Apple Music ha un
  prefisso di catalogo ("Ambient 1: Music for Airports" contro "Music for Airports" chiesto),
  e `matchOk()` lo scarta — Dice sotto soglia e il controllo mutuo delle parole fallisce
  (le parole in più stanno nel candidato, non nella richiesta) — quindi iTunes, la fonte
  veloce, salta e la risoluzione cade sul ramo lento MusicBrainz/Cover Art Archive (con
  retry su 429/503), da cui **non torna entro la finestra della registrazione**. Fix proposto
  e non ancora scritto: un terzo criterio in `matchOk()` che accetta quando le parole
  richieste combaciano con la **coda** delle parole del candidato (prefisso di catalogo
  davanti al titolo vero) senza toccare il caso che il controllo mutuo protegge apposta
  ("OK Computer" non deve pescare "OK Computer OKNOTOK", dove le parole in più sono un
  suffisso, non un prefisso — posizione diversa, stesso principio). Va in entrambe le copie
  (`api/cover.js` e `netlify/functions/cover.js`) e verificato su dischi veri prima di
  fidarsene, come le altre funzioni di matching del progetto.
  **Stesso video, terza cosa cambiata**: `ScopriResultCard` è passata a riga orizzontale
  compatta (vedi Convenzioni, "Card risultato — formato compatto") — scritta subito dopo,
  mai vista a schermo.
- `ScopriApp`: ricerca/history con `?r=`, `?mood=`, `?atmo=`, `?source=favorites`
  (back/forward, reload), overlay che non fa ripartire la ricerca sotto.
  *Fatto su desktop: la chiusura dell'overlay (click fuori) non ricarica più — vedi la
  convenzione sui popstate della stessa pagina. Resta da provare: back/forward fra due
  ricerche, che passava dallo stesso difetto, e tutto il resto su mobile.*
- Sottofiltri toggle cumulativi, e la barra che affina invece di ricominciare: da provare
  soprattutto il caso che ha deciso il disegno — scrivere un nome d'artista con dei
  risultati a schermo deve far partire una ricerca NUOVA, non un affinamento.
- **Nuovo: i pulsanti "Ascolta su" nella scheda di dettaglio.** Verificati in-process
  (Spotify e Apple risolvono, anche *Banzai (Lato Blu)* e *Mainstream (Deluxe Edition)*;
  il ramo YouTube su risposte finte, quota compresa), **mai visti a schermo**: restano da
  guardare le pillole-fantasma dell'attesa, i glifi di `PlatformIcon` alla dimensione vera
  (sono disegnati in casa: è il punto in cui si decide se convincono), la riga che scorre su
  mobile, e un album senza match — dove devono restare meno pulsanti, non un buco.
- **Nuovo (2026-09-18), costruito e verificato solo in build/test, mai visto a schermo**:
  la barra del marchio unificata su Home/Libreria/Profilo/statiche — da guardare che la
  grana regga anche lì (il vetro non c'è più dal 2026-09-22: la barra è carta piena, e il
  bordo è stato verificato campionando i pixel del build vero su Scopri, Home, Libreria e
  Profilo, chiaro e scuro — ma a occhio su un telefono vero non è ancora stata vista),
  che il marchio non
  salti passando da Scopri alle altre pagine, e la safe area su iPhone. Insieme a lei:
  l'intro di prima visita su Scopri (localStorage pulito → testo lungo; ricarica →
  sottotitolo breve), che alla prima visita fa scendere di un paio di righe la griglia
  delle atmosfere.
- **Nuovo (2026-09-22): la Sezione 2 di Scopri, la chat musicale.** Prima versione
  minima, guidata con Playwright su un backend finto e mai vista con `vercel dev`
  contro Gemini vero. Da guardare a occhio: quanto è buona davvero la risposta del
  modello col system prompt scritto (è la parte che il banco di prova NON può dire,
  perché lì le risposte sono finte), quanto spesso un disco citato viene scartato da
  Discogs lasciando la prosa a promettere ascolti che non compaiono, e la tastiera di
  iOS sopra il campo (il pannello è `h-[100dvh]` su mobile). Già verificati in build:
  la scheda si apre sopra la chat, l'indietro consuma un overlay per volta, un album
  non verificabile non produce nessuna card.
- Skeleton (forma e shimmer) e transizioni slide (verso corretto in tutte le direzioni).
- Zoom iOS sui campi: deve essere sparito ovunque.
- **Nuovo (2026-09-21): `font-sans` è Bricolage Grotesque.** Confrontata con Archivo solo su
  un mock statico (fuori dal sito, CSS reale ma font-face locali) prima di decidere —
  mai vista nel sito vero con `vercel dev`. Da controllare: il `<link>` Google Fonts
  risponde davvero con l'intervallo `opsz,wght@12..96,200..800` (non pesi fissi), il peso
  scaricato non è peggiorato rispetto ad Archivo (era comunque un variable font, `wdth`+`wght`
  — non un salto da "pesi statici" come si potrebbe pensare), e — soprattutto — che il taglio
  ottico cambi visibilmente fra un titolo da 40px e un tag da 11-13px (`font-optical-sizing:
  auto` che non fa nulla passerebbe inosservato). Tema chiaro e scuro, Chrome/Safari/Firefox.
- Benvenuto prima visita / saluto col nome.

### Spotify — fatto, e cosa resta
**Funziona end-to-end**, provato sull'account reale in locale con `vercel dev` (2026-09-12):
collegamento, riproduzione, e rinnovo del token senza che l'utente se ne accorga.

- `api/spotify/login.js` — verifica il bearer Supabase, registra uno `state` usa-e-getta
  (TTL 10 min), risponde `{ url }`. Non fa redirect: la chiamata arriva da un'isola.
- `api/spotify/callback.js` — consuma lo state, scambia il code, upsert su `spotify_accounts`.
  `Location` **relativo**, così nessun dominio resta incollato nel codice.
- `api/spotify/play.js` — avvia un album sul dispositivo attivo. Accetta `{ uri }` ma di
  fatto riceve `{ artist, title }`, perché **un album qui non porta con sé nessun id**: è
  `{artist, title, genre, year, description}` dalla generazione al salvataggio. La funzione
  risolve con la ricerca Spotify e **verifica che il risultato corrisponda** — un album
  sbagliato che parte a volume è peggio di una copertina sbagliata.
  *Nota (2026-09-16): da quando c'è `api/links.js`, un id Spotify per un album risolto esiste
  eccome, in `album_links`. Riusarlo qui farebbe risparmiare una chiamata quando si
  riaccenderà la riproduzione — ma le due strade restano separate apposta: `links` usa un
  token app-level e non conosce l'utente, `play` usa il token dell'utente. Se un giorno si
  uniscono, la verifica del match non va per strada.*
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
**Erano rimaste senza `grant` per `service_role`** — 42501 sur tutte e tre — quindi la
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
- `AlbumDetailOverlay.jsx`: il filtro sulla piattaforma preferita **c'è già** e ora lavora
  sui link risolti (`platformsFor(album, links)`), con il fallback a tutte se la preferita
  non ha un link per quel disco. Resta inerte finché la preferenza non diventerà un dato
  vero (vedi "Problemi aperti"): non c'è niente da scrivere qui, solo da ricontrollare
  quando `settings.js` smetterà di scartare la chiave.

### Deciso: il sito è scuro, e la palette passa dalle variabili (2026-09-16)
Il tema scuro vale per **tutto il sito**, non più per la sola schermata Scopri: Home,
Libreria, Profilo, pagine statiche e i cinque modali della Collezione. È il default; chi
vuole il chiaro lo sceglie dal **Profilo → Tema**, e la scelta dura (`settings.tema`,
localStorage). **Provato in produzione e funzionante** (2026-09-17). `?tema=` resta come
override della sola **sessione**: è la via rapida per aprire il sito nell'altro tema senza
toccare la propria preferenza. La pagina `/confronto-tema`, che serviva a guardarli
affiancati, **è stata cancellata**: il confronto è stato fatto, ha vinto lo scuro, e il tema
si cambia dal Profilo.

**La conversione della palette è stata fatta, ed è il lavoro che rende tutto il resto
possibile.** `tailwind.config.cjs` non contiene più esadecimali per paper/ink/accent/blue/
rule: contiene `rgb(var(--ft-…) / <alpha-value>)`, e i valori veri stanno in `:root` di
`global.css` come **terne di canali** (`239 228 207`, non `#efe4cf` — la sintassi `rgb()`
le vuole così, e senza canali `<alpha-value>` non funziona). Conseguenze da sapere:
- nel CSS scritto a mano un token di colore va **avvolto**: `rgb(var(--ft-paper))`, mai
  `var(--ft-paper)` nudo, che non è più un colore valido;
- il blocco del tema scuro è passato da ~20 override di classe a una **ridefinizione di
  variabili**. Aggiungere una superficie non richiede più di toccarlo;
- i colori di **contenuto** non seguono il tema, ed è voluto: le otto atmosfere, i sei toni
  dei generi, le tinte dei placeholder di copertina, la senape. Sono identità di quelle
  cose, non superfici — "Notturno" è blu notte su qualunque fondo.

**Due trappole che la conversione crea, entrambe già disinnescate ma da ricordare:**
1. **`bg-ink/45` sul tema scuro è un velo CHIARO**, perché l'inchiostro è chiaro. Dove
   serve una tenda scura in entrambi i temi c'è il token `scrim` (overlay dettaglio,
   AuthModal). Stessa logica per `text-paper/75`, che stava su una tinta di copertina
   FISSA e sul tema scuro diventava testo quasi nero su fondo scuro: ora è `accent-ink`,
   che è chiaro in entrambi i temi.
2. **I colori cablati nelle utility arbitrarie non seguono il tema.** Tre anelli di focus
   erano `shadow-[...rgba(36,28,21,0.22)]` e sul fondo scuro sparivano; il perno della
   puntina in `VinylLoader` era `stroke="#241C15"`. Ora leggono `var(--ft-ink)` e
   `currentColor`. Se ne aggiungi altri, stessa regola.
   **L'eccezione, dichiarata:** il braccio del giradischi in `VinylLoader` è argento
   *cablato* (2026-09-19), e deve restarlo. Non è una svista dello stesso tipo: quello è
   metallo, cioè contenuto, non una superficie del sito — legarlo al tema lo farebbe sparire
   dentro il disco sul chiaro o dentro il fondo sullo scuro. Stessa logica delle atmosfere e
   dei toni dei generi. La regola vera non è "mai colori fissi", è **"le superfici seguono il
   tema, le identità no"**.

**Il tema si applica PRIMA del primo paint**, da uno script inline in `<head>` di
`BaseLayout`, e **va riapplicato a ogni navigazione**. Non è una precauzione: allo swap il
router di Astro **toglie tutti gli attributi da `<html>`** e ricopia quelli del documento
appena scaricato — che è HTML statico e `data-ft-tema` non ce l'ha, perché lo scrive lo
script a runtime. Il sintomo era esatto e sviante: scuro all'avvio, chiaro appena si andava
in Libreria o si toccava il logotipo, col Profilo che continuava a dire "scuro" — perché la
preferenza era giusta, era l'attributo a sparire. Il riaggancio è
`window.__ftApplicaTema()` chiamato su **`astro:after-swap`** dallo script di shell:
`astro:page-load` sarebbe troppo tardi e si vedrebbe il lampo chiaro. Coperto da
`npm run test:tema`, che esegue la funzione reale estratta dal layout e simula lo swap. Quello script è una **copia a mano** di `src/lib/tema.js` (non può
importare): ordine delle fonti — URL, sessione, preferenza salvata, default — e default
stesso vanno tenuti allineati nei due posti. Aggiorna anche `theme-color`, o su mobile la
barra del browser resta color carta sopra un sito scuro.

### Decisioni aperte dopo la dismissione di Netlify
- **Che fare della copia `netlify/functions/*`.** Non serve più traffico, ma è allineata e
  costa poco (`test:parity`). Tenerla = via d'uscita se si cambia o si affianca piattaforma;
  buttarla = un file solo da aggiornare per funzione, e via anche `netlify.toml`,
  `public/_redirects`, `npm run test:parity`, `api/README.md`. **Da decidere, non di
  iniziativa.**
- ~~`site` in `astro.config.mjs`~~ **Chiuso (2026-09-17).** Era `https://fuoritraccia.com`,
  che **non esiste ancora**: il sitemap dichiarava indirizzi morti. Ora punta a
  `https://fuoritracciastudio.vercel.app`, che è dove il sito è davvero pubblico. Quando il
  dominio custom arriverà, si cambia lì e basta.
  **Resta un residuo dello stesso equivoco**: le stringhe `User-Agent` delle funzioni
  (`api/cover.js`, `api/discogs.js`, `api/album-lookup.js` e i gemelli Netlify) si
  presentano a MusicBrainz e Discogs come `FuoriTracciaApp/1.0 (+https://fuoritraccia.com)`.
  Non è un problema di routing — è l'indirizzo di contatto che quelle API chiedono per
  cortesia — ma indica un dominio che non risponde. Cambiarlo tocca **sei file** (le due
  copie di ognuna) e richiede `npm run test:parity`: vale la pena farlo insieme, quando il
  dominio definitivo ci sarà.
- **Supabase → Authentication → URL Configuration**: Site URL e Redirect URLs devono puntare
  al dominio Vercel. Con i domini vecchi, il ritorno dall'OAuth finisce nel posto sbagliato.

### Ancora da ridisegnare
- I 5 modali Collezione (ora coperti solo dallo shim `global.css`) e le pagine statiche
  (chi-siamo, contatti, privacy, 404).
- `AlbumChat.jsx` è codice morto: decidere se rimuoverlo.
- **`VinylLoader` — morph verso le card vere, non ancora fatto.** Oggi il passaggio dal
  loader ai tre `ScopriResultCard` è un taglio netto: sollevata la puntina il disco si
  smonta, la griglia entra con `.ft-rise` (fade-up). L'idea futura è che il disco scivoli/si
  allarghi fino a diventare la copertina vera nella sua posizione finale, invece di sparire e
  farla ricomparire altrove. Non banale: serve misurare il DOM reale
  (`getBoundingClientRect` sulle card, la cui posizione cambia per 1/2/3 colonne e
  mobile/desktop) prima di poter animare l'uno nell'altro. Con un disco solo il problema è
  però più semplice di prima, quando i dischi da far combaciare erano tre e vivevano in un
  sistema di coordinate virtuale tutto suo. Voluto esplicitamente per dopo, non scartato.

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
- **Link di ascolto — tre cose da fare prima che funzionino davvero** (2026-09-16). Il
  codice è a posto e provato, ma dipende da cose fuori dal repo:
  1. **eseguire `supabase/migrations/0008_album_links.sql`** nel SQL Editor. Finché non gira,
     la funzione risponde lo stesso (risolve live) ma non memorizza niente — e ogni apertura
     di scheda brucia una ricerca YouTube. Sintomo: `cache:"errore-lettura"` nella risposta;
  2. **`YOUTUBE_API_KEY`**, in `.env` (la riga c'è, vuota) e su Vercel. Senza, i due pulsanti
     YouTube non compaiono e basta;
  3. `SPOTIFY_CLIENT_ID`/`SECRET` **anche in produzione** — ci sono già per l'OAuth, quindi
     dovrebbe essere a posto: da confermare guardando che il pulsante Spotify compaia.
  Da verificare poi dal pannello Rete, come per le copertine: alla seconda apertura della
  stessa scheda `links` deve dire `cache:"hit"`.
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
- **Una nota "problema aperto" che nessuno rilegge diventa una trappola.** Qui c'era scritto
  per settimane che la piattaforma di streaming preferita "non esiste come dato", che i
  bottoni erano `disabled` e che `settings.js` scartava ogni chiave tranne `lang`. Nel
  frattempo il codice era stato sistemato e nessuno aveva aggiornato la nota: è stata citata
  come fonte per una decisione, ed era falsa. (La preferenza è poi stata tolta del tutto,
  per un motivo diverso — vedi il Profilo.) **Prima di appoggiarsi a una riga di questa
  sezione, verificarla nel codice.**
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

---

## Ultime Modifiche (Novembre 2026)

- **Hub Collezione Unificato**: La sezione Libreria è stata trasformata in un'unica **Collezione** suddivisa in 4 tab dedicate: **⭐ Salvati**, **📁 MP3**, **💽 CD** e **💿 Vinili**.
- **Flag MP3 Scaricato**: Sotto ogni album in formato MP3 è presente un interattivo interruttore/spunta per tracciare se il file è stato scaricato sul dispositivo/DAP (`✓ SÌ / ✕ NO`).
- **Promozione Formati**: Possibilità di aggiungere/promuovere un album da un formato all'altro (es. da MP3 a Vinile o CD) senza che questo scompaia dal formato originale (es. l'MP3 resta nella libreria portatile).
- **Rimozione Sync Discogs Automatizzata**: Rimosse la sincronizzazione automatica pesante della collezione Discogs e l'importazione Excel da quella sezione, mantenendo attiva l'API di Discogs esclusivamente per la ricerca rapida e la catalogazione manuale tramite `CollectionAddFlow`.
- **Nuove funzioni in `src/lib/collection.js`**: Aggiunte `addItem`, `updateItem`, `deleteItem`, `listItems`, `decadeOf` e `normalizeFormat` per supportare la gestione multi-formato e lo stato di download su Supabase (`collection_items`).