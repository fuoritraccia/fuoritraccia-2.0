# FUORITRACCIA — CLAUDE.md

Guida di ripresa lavoro per Claude Code (o chiunque altro) su questo progetto, scritta per non richiedere contesto pregresso. Il progetto passa da qui a VS Code: questo file è la memoria condivisa.

> `README.md` è **obsoleto** (tema scuro, accento dinamico, ecc.): ignoralo per palette/font/componenti.

> **Redesign strutturale fatto (2026).** L'app è passata da "collage da negozio di dischi" (angoli vivi, ombre dure, retino, washi tape) a "Spotify calmo, etica opposta": tema chiaro caldo, angoli arrotondati ovunque, profondità dal contrasto di superficie, copertine grandi, niente collage tranne la striscia "Sorprendimi". Navigazione a 4 voci (Home, Scopri, Libreria, Profilo). **`DESIGN_PRINCIPLES.md`** è stato riscritto su questa direzione: leggilo prima di toccare qualunque schermata. `tailwind.config.cjs` + `src/styles/global.css` restano la fonte di verità tecnica dei token.

## Cos'è

Sito di scoperta musicale: l'utente scrive una richiesta libera o sceglie una di 6 atmosfere fisse, riceve 3 album (mai singoli) generati da Gemini e verificati su Discogs. Estetica: tema unico chiaro e caldo (carta vintage anni 70), densità bassa, copertina protagonista di ogni card. Nessuna modalità scura.

## Stack e architettura

- **Astro 4** (SSG, `astro build` → `dist/`) + **React 18** per le parti interattive, montate come isole (`client:load` / `client:idle`) dentro pagine `.astro`.
- **Tailwind 3** (`@astrojs/tailwind`, `applyBaseStyles:false` — il reset/base arriva dalla direttiva `@tailwind base` dentro `src/styles/global.css`, non dall'integrazione).
- **Netlify Functions** (`netlify/functions/*.js`, CommonJS, `exports.handler`) fanno da backend leggero: proxy verso Gemini/Discogs/iTunes/MusicBrainz/Open-Meteo, tengono le chiavi fuori dal client.
- **Supabase**: opzionale per login (Google OAuth) e Collezione; **il sito funziona identico senza** se `PUBLIC_SUPABASE_URL`/`PUBLIC_SUPABASE_ANON_KEY` non sono impostate (vedi `src/lib/supabase.js`, flag `isSupabaseConfigured`).
- **Netlify** per hosting + functions + redirect (`astro.config.mjs` → `redirects: {"/libreria":"/salvati"}`).

**Come comunicano i tre livelli:**
1. Un'isola React fa `fetch("/.netlify/functions/<nome>", {...})` (path relativo, mai chiamate dirette a servizi esterni dal browser).
2. La function valida l'input, chiama l'API esterna che le compete, normalizza la risposta, ritorna `{statusCode, headers: {CORS...}, body: JSON.stringify(...)}`.
3. Il client fa `res.json()`, applica eventuale enforcement/filtri lato client (es. `pin`/`exclude` album in `SearchApp.jsx`), aggiorna lo stato React.

Le pagine Astro sono guscio statico (SEO, `<head>`, nav, layout); tutta l'interattività vive nelle isole sotto `src/components/islands/`.

## Struttura cartelle

```
src/
  components/            Header.astro (top-bar solo mobile), Footer.astro (solo desktop),
                         SideNav.astro (sidebar desktop), BottomNav.astro (barra fissa mobile),
                         NavItems.astro (voci nav condivise) — chrome, non isole
    islands/*.jsx         componenti React interattivi (client:load/idle)
  layouts/BaseLayout.astro  <head>, font, ViewTransitions, .app-shell (sidebar+main),
                         monta AlbumDetailOverlay + AuthBridge globali
  pages/*.astro          routing basato su file: index (=Home/ricerca), scopri, libreria,
                         profilo, statiche. Vecchie rotte → redirect in astro.config.mjs
  data/*.js              dati statici puri: atmospheres, genres, featured pool, nav
  lib/*.js               wrapper con side-effect (Supabase, localStorage, fetch)
  hooks/useAuth.js        hook condiviso sullo stato auth
  styles/global.css       token CSS, .card / .row-scroll / .app-shell / overlay, reduced-motion
netlify/functions/*.js   backend: gemini, cover, album-lookup, weather, discogs
supabase/migrations/*.sql  DDL — da eseguire manualmente nel SQL Editor Supabase, non c'è un runner
```

**Componenti card riusati ovunque:** `AlbumCover.jsx` (fetch copertina lato server, staggerato),
`MediaCard.jsx` (card cover-forward → apre l'overlay via evento `ft:open-album`),
`CardRow.jsx` (riga orizzontale con snap), `GenreTile.jsx` (tile cromatica → link, `/?mood=` per i generi, `/?atmo=` per le atmosfere),
`AlbumDetailOverlay.jsx` (schermata dettaglio globale: cover, salva, ascolta, pannello IA + chat).

## Stato attuale

### Navigazione e struttura (post-redesign)
- **4 sezioni**: Home (`/`), Scopri (`/scopri`), Libreria (`/libreria`), Profilo (`/profilo`).
  Bottom nav fissa su mobile (`BottomNav.astro`), sidebar su desktop (`SideNav.astro`),
  voci da `src/data/nav.js`. Vecchie rotte redirette in `astro.config.mjs`
  (`/salvati`→`/libreria`, `/collezione`→`/libreria?tab=collezione`,
  `/impostazioni`→`/profilo`, `/generi`→`/scopri`).
- **Home** (`index.astro` → `SearchApp.jsx`): stato idle = titolo di saluto + barra di
  ricerca compatta + righe orizzontali ("Consigliati per te" contestuale, "Salvati di
  recente" da localStorage, "Generi in evidenza"). Stato attivo = risultati in griglia
  + sottofiltri.
  **Saluto**: alla prima visita (flag `fuoritraccia_home_seen`, scritto solo quando la
  Home a riposo è davvero a schermo) il titolo è "Benvenuto" + un paragrafo editoriale
  sopra la barra di ricerca — nessun popup, nessun tutorial, compare una volta sola.
  Dalle visite dopo: saluto orario (`GREETING[ctx.slot]`) o "Bentornato" (~30% dei
  caricamenti), col nome quando `useAuth()` lo conosce → "Buonasera, Davide". Mai
  l'email come nome.
  Logica di ricerca/history estesa con `?atmo=` e `?source=favorites` (vedi sotto), il
  resto (`?r=`, `?mood=`, back/forward, restore da `history.state`) invariato.
- **Scopri** (`scopri.astro` → `ScopriApp.jsx`): righe di tile che linkano nella ricerca.
  Le **8 atmosfere** → `/?atmo=<key>` (SearchApp pesca una delle 3-4 varianti di prompt in
  `data/atmospheres.js`, così click ripetuti danno risultati diversi). Generi, "per il
  momento", striscia "Sorprendimi" → `/?mood=<testo>`. Link "I monoliti" → `/?r=monoliti`.
  Nessuna chiamata IA in questa pagina.
- **Strumento atmosfere / sorgente dei risultati** (dentro `SearchApp.jsx`): ogni ricerca ha
  una `source` — `web` (default: Gemini genera album nuovi, verifica Discogs) o `favorites`
  (Gemini sceglie **solo dai preferiti salvati**, `verifyAlbums:false`, enforcement client che
  interseca coi salvati reali). Toggle "Nuove scoperte / Dai tuoi salvati" sopra i risultati.
  In modalità `favorites` i sottofiltri IA lasciano il posto alle **pill delle 8 atmosfere**
  (affinamento tra i salvati). Param URL: `?atmo=<key>` e/o `?source=favorites`.
- **Sottofiltri (modalità web) = toggle cumulativi**: tap per attivare, tap per disattivare;
  più vincoli attivi si combinano nel prompt IA (`filterClause()` → "rispetta INSIEME…").
  Stato in `activeFilters` (string[]), riproposto in `history.state`. Le proposte di Gemini
  (`subfilters`) escludono i vincoli già attivi. Ultimo chip = **"+ altro"**: diventa un
  input a pillola (`ChipInput` + `.ft-chip-input`), il testo digitato entra in `activeFilters`
  come gli altri. Nessun reset: per ripartire pulito si torna in `/scopri`. Cambiare `source`
  azzera i vincoli (concetto solo-web).
- **Libreria** (`libreria.astro` → `LibraryTabs.jsx`): due tab, `?tab=preferiti|collezione`.
  **Dati separati**: Preferiti = `LibraryApp.jsx` (localStorage), Collezione =
  `CollectionApp.jsx` (Supabase). Le card aprono l'overlay di dettaglio. "Scegli per me"
  (Preferiti) è un link a `/?source=favorites` — **nessuna soglia minima di salvati**.
  In cima alla tab Preferiti c'è `LibrarySearchAdd.jsx`: ricerca album (Discogs `master-search`)
  e "Aggiungi" diretto (`requireAuth` + `saveAlbum`), senza passare da `/scopri`.
- **Profilo** (`profilo.astro` → `ProfilePanel.jsx`): blocco account (login/logout Google)
  + `SettingsPanel.jsx` (lingua, connessione Discogs `#discogs`, placeholder streaming).
- **Overlay dettaglio album** (`AlbumDetailOverlay.jsx`, montato in BaseLayout): qualsiasi
  card lo apre con `ft:open-album`. Contiene cover, salva, link "Ascolta su", pannello IA
  (`AlbumInfoPanel`) + chat. Apre con `history.pushState({ftOverlay:true})` così il tasto
  indietro lo chiude senza toccare la history di `SearchApp` (che ora ignora `ftOverlay`).

### Invariato dal redesign
- **Riconoscimento intento**: `detectSimilarity()` / `looksLikeTitle()` in `SearchApp.jsx`.
- **Copertine**: sempre lato server da `cover.js` (cache Supabase → iTunes → MusicBrainz/CAA,
  matching Dice ≥ 0.85). `AlbumCover.jsx` fa il fetch dopo il mount, staggerato `index*350`.
- **Meteo contestuale**: `weather.js` + geolocalizzazione opt-in (mai all'avvio).
- **Collezione**: CRUD Supabase (`collection_items`), ricerca Discogs (`CollectionAddFlow`),
  import Excel/CSV (`CollectionImport`, `xlsx`, batch 500), sync Discogs (`CollectionSync`).
  I 5 modali Collezione non sono ancora ridisegnati in alta fedeltà (usano lo shim di
  leggibilità in `global.css`).
- **Auth**: Google OAuth. `requireAuth({type,payload,run})` → `AuthBridge.jsx` riesegue dopo
  login. Gestisce solo `type:"save-favorite"`.
- Cache copertine Supabase (`cover_cache`, migration `0004`): da verificare
  `SUPABASE_SERVICE_ROLE_KEY` su Netlify.

### Codice morto (non importato — verificato con grep)
- `src/components/islands/MoodMarquee.jsx`
- `src/components/islands/LibraryTeaser.jsx`
- `src/components/islands/AlbumChat.jsx` (era usato da `LibraryApp`; ora "Scegli per me"
  è un link a `/?source=favorites`). `AlbumChatThread.jsx` è ancora vivo, usato dall'overlay.
- `src/lib/library.js` → `libraryStats` / `LIBRARY_UNLOCK_THRESHOLD`: usati solo da
  `LibraryTeaser.jsx` (morto). Inerti ma lasciati.

Non cancellarli senza chiedere.

## Convenzioni

- **Naming file**: `PascalCase.jsx` per isole React, `PascalCase.astro` per componenti/pagine Astro, `camelCase.js` per `lib/`/`data/`/`hooks/`.
- **Isole vs lib**: `data/*.js` = solo dati/costanti, zero side-effect, zero fetch. `lib/*.js` = wrapper con side-effect (localStorage, Supabase, fetch). Le isole in `components/islands/` orchestrano UI + chiamano `lib/`.
- **Funzioni Netlify**: CommonJS (`exports.handler = async (event) => {...}`), oggetto `CORS` con gli header ripetuto in ogni file (non condiviso), branch `OPTIONS` sempre per primo, `JSON.parse(event.body || "{}")` in try/catch, risposta sempre `{statusCode, headers, body: JSON.stringify(...)}`. **Codice duplicato tra funzioni apposta** (es. `normalize()`/Dice-similarity in sia `cover.js` sia `album-lookup.js`): Netlify tratta ogni file in `netlify/functions/` come una function a sé, un modulo condiviso richiederebbe una sottocartella `_`-prefixata (non ancora fatto).
- **Card → dettaglio**: ogni card cover-forward (`MediaCard`, e i risultati di `SearchApp`)
  apre l'overlay globale con `window.dispatchEvent(new CustomEvent("ft:open-album", { detail:{ album } }))`.
  L'accordion in-place delle card è stato rimosso. `.card-accordion` in `global.css` resta
  **solo** per il "Chiedi a FUORITRACCIA" dentro `AlbumInfoPanel`.
- **Righe orizzontali**: `CardRow` + utility `.row-scroll` (flex + scroll-snap + scrollbar
  nascosta). Restano orizzontali anche su desktop — è la cifra "scaffale". I chip (sottofiltri
  IA, pill atmosfera) usano `ChipRow`/`Chip` in `SearchApp.jsx`, stesso pattern `.row-scroll` +
  `.row-fade`. Chip selezionato = `bg-accent text-accent-ink` (mai il blu, non è in palette);
  non selezionato = `bg-paper-sunk` + bordo 1px. Il gradiente di `.row-fade::after` è
  `top:0 / bottom:0` — deve coprire esattamente l'altezza della riga, non di più.
- **Campi di testo — 16px reali (anti-zoom iOS)**: Safari iOS zooma sui campi con font-size
  < 16px al focus. Regola base in `global.css` (`input/textarea/select { font-size:16px }`) +
  **niente utility `text-*` sub-16px sugli `<input>`** delle superfici ridisegnate (si tengono
  compatti con padding/altezza). Dove 16px sarebbero sproporzionati (chip "+ altro") →
  `.ft-chip-input` / `.ft-chip-input-wrap`: 16px reali + `transform: scale(.8125)` + wrapper
  compensato. Mai `user-scalable=no` nel viewport. Focus dei campi: `rgba(36,28,21,.35)`, mai
  l'arancio (`.ft-searchfield` sposta il focus sul contenitore a pillola via `focus-within`).
- **Ricerca — parametri e sorgente** (`SearchApp.jsx`): `?mood=<testo>` (generi, testo libero,
  "Album simili"), `?r=<slug>` / `?r=monoliti`, `?atmo=<key>` (atmosfera → variante random da
  `data/atmospheres.js`), `?source=favorites` (Gemini sceglie dai preferiti). Combinabili.
  `runSearch({ source, atmoKey, filtersActive, avoid })` — `source:"favorites"` manda
  `verifyAlbums:false` alla function `gemini` e fa enforcement client contro `getLibrary()`;
  `filtersActive` = i toggle cumulativi (vedi sopra), `avoid` = titoli da non riproporre.
- **Navigazione**: sorgente unica `src/data/nav.js` (`NAV_LINKS` + `isNavActive`), reso da
  `NavItems.astro`. Lo stato attivo si calcola lato server per pagina — quindi BottomNav e
  SideNav **non** usano `transition:persist` (altrimenti `aria-current` non si aggiorna).
- **Copertine**: mai chiedere URL immagine al modello. `AlbumCover.jsx` fa il fetch a
  `cover.js` **dopo il mount**, scaglionato di `index * 350ms`. Tre stati distinti:
  ricerca in corso → skeleton; trovata → immagine in dissolvenza al `load` (`.ft-img-in`);
  inesistente → placeholder tinto col titolo (`bg-cover-lines`).
- **Skeleton**: `.skeleton` (carta) / `.skeleton-on-blue` (pannello IA) danno solo fondo
  + sweep `ft-shimmer`. **Il raggio va nel markup**, non nella classe: uno skeleton deve
  avere la forma dell'elemento che sostituisce (`rounded` per le cover, `rounded-pill`
  per le righe di testo). `--sk-delay` su un antenato sfasa lo shimmer. Mai spinner,
  mai "Caricamento…" nudo.
- **Transizioni di pagina**: `<main transition:name="main-content">` in `BaseLayout`,
  animazioni `ft-slide-in`/`ft-slide-out`. La **direzione** è calcolata dallo script
  inline prima dello swap (ordine di `NAV_LINKS`; pagina fuori nav = più a fondo;
  `event.direction === "back"` = indietro) e scritta su `<html>` come
  `--ft-slide-in-x` / `--ft-slide-out-x`. I listener della shell sono registrati una
  volta sola per documento (`window.__ftShellInit`), perché il `<body>` viene rimpiazzato
  a ogni transizione.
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

| Chiave | Serve a | Obbligatoria? |
|---|---|---|
| `GEMINI_API_KEY` | `gemini.js`, `album-lookup.js` | Sì, senza il sito non genera risultati |
| `DISCOGS_TOKEN` | verifica album, ricerca Collezione | Sì per verifica/collezione, degrada senza |
| `PUBLIC_SUPABASE_URL` / `PUBLIC_SUPABASE_ANON_KEY` | login, Collezione (il tab Preferiti è localStorage) | No — assenti = niente login, sito identico |
| `SUPABASE_SERVICE_ROLE_KEY` | scrittura cache copertine (`cover_cache`) | No — assente = copertine funzionano ma non si cachano. **Da verificare se impostata su Netlify** (vedi Roadmap) |

## Comandi

- `npm run dev` — solo Astro, **le funzioni Netlify NON rispondono** (404 su `/.netlify/functions/*`, il sito degrada bene: copertine restano placeholder, ricerche falliscono con l'errore gestito).
- `netlify dev` (richiede `netlify-cli`, vedi config `netlify-dev` in `.claude/launch.json` come riferimento) — stack completo incluse le funzioni, usa `.env` in locale. Se un'istanza precedente è stata terminata in modo brusco può restare un processo `node` orfano sulla porta 8888: la nuova istanza parte comunque ma su una porta casuale. Se succede, individuare il processo (`netstat -ano` sulla 8888) e chiuderlo prima di riavviare.
- `npm run build` — build statica in `dist/`.
- Nessuna suite di test automatici nel repo: verifica manuale via browser.
- Migration Supabase: eseguire `supabase/migrations/000{1..4}_*.sql` **manualmente** nel SQL Editor, in ordine numerico. Nessun runner configurato.

## Regole permanenti — da rispettare sempre, anche senza che l'utente le ripeta

1. **Non modificare senza permesso esplicito**: stato React (`useState`/`useReducer`), `useEffect`, handler di eventi, chiamate alle funzioni Netlify (`fetch` verso `/.netlify/functions/*`), parsing delle risposte JSON, `localStorage`, routing (pagine/redirect Astro), view transitions (`<ViewTransitions />`, `transition:persist`, script `astro:page-load`/`astro:before-swap`).
2. **Nessuna nuova dipendenza npm** senza chiedere prima.
3. **Prima di scrivere codice**: elencare i file che si toccheranno e cosa cambia in ciascuno, poi fermarsi ad aspettare conferma — non procedere in autonomia su modifiche non banali.
4. **Mai `git commit`** (né altre azioni git che alterano storia o remoto) senza che l'utente lo chieda esplicitamente in quel momento.

---

## Roadmap — cose da fare, in ordine di priorità indicativo

### Verifica a schermo — arretrato
Tutto il lavoro dal redesign in poi è stato scritto **senza controllo visivo** (build e
risposte delle function verificate, resa e interazioni no). Serve `netlify dev`, su mobile
**e** desktop:
- Schermate: Home, Scopri, overlay dettaglio, Libreria (entrambi i tab), Profilo.
- `SearchApp`: ricerca/history con `?r=`, `?mood=`, `?atmo=`, `?source=favorites`
  (back/forward, reload), overlay che non fa ripartire la ricerca sotto.
- Sottofiltri toggle cumulativi + chip "+ altro" (incl. lo scale trick su mobile reale).
- Skeleton (forma e shimmer) e transizioni slide (verso corretto in tutte le direzioni).
- Zoom iOS sui campi: deve essere sparito ovunque.
- Benvenuto prima visita / saluto col nome.

### Ancora da ridisegnare
- I 5 modali Collezione (ora coperti solo dallo shim `global.css`) e le pagine statiche
  (chi-siamo, contatti, privacy, 404).
- `AlbumChat.jsx` è codice morto: decidere se rimuoverlo.

### In corso adesso
- Impostazioni → Profilo: piattaforma di streaming preferita (placeholder già in UI), filtrare
  l'array `platforms` in `AlbumDetailOverlay.jsx` quando scelta.
- Verificare che la cache copertine su Supabase scriva davvero (tabella cover_cache, controllare SUPABASE_SERVICE_ROLE_KEY su Netlify)

### Prestazioni
- Diagnosi già fatta: il collo di bottiglia è chiamata al modello Gemini (~65%) + verifica Discogs (~34%), in sequenza, prima che una card sia visibile. Le copertine sono già progressive e non bloccano.
- Interventi a basso rischio non ancora fatti: parallelizzare i controlli Cover Art Archive in fromMusicBrainz; spostare/ridurre lo stagger delle richieste copertina lato server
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
- Risultati ripetitivi cliccando le stesse tile: per le **atmosfere** c'è il pool di 3-4
  varianti di prompt (`data/atmospheres.js`). Manca ancora: varianti per i **generi**, e una
  lista di esclusione degli album già mostrati nella sessione.
- "Album simili" dall'overlay perde l'esclusione fine che aveva `findSimilar` in `SearchApp`
  (ora è un `?mood=` generico) — accettabile, migliorabile.
- Sottofiltri IA in modalità `?source=favorites`: nascosti (sostituiti dalle pill atmosfera)
  perché su un pool piccolo darebbero spesso zero risultati — migliorabile.
- Toggle di più sottofiltri + `avoid` dei risultati precedenti insieme: se i vincoli sono
  molti/stretti la ricerca può tornare 0 album (i vecchi restano a schermo con un errore
  sotto). Recuperabile disattivando un vincolo; si potrebbe ammorbidire l'`avoid`.
- Chip "+ altro": lo scale trick (`transform: scale(.8125)`) va verificato visivamente su
  mobile reale — se stona, fallback = accettare 16px e riga un filo più alta in modifica.
- Da tenere d'occhio: copertine sbagliate o inventate.

## Importante

La sezione Roadmap è la parte che invecchia: quando un punto viene completato, va tolto da lì, non lasciato spuntato. Dillo esplicitamente quando un lavoro è finito, così la aggiorniamo insieme invece che lasciarla disallineata dal codice reale.
