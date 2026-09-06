# FUORITRACCIA — CLAUDE.md

Guida di ripresa lavoro per Claude Code (o chiunque altro) su questo progetto, scritta per non richiedere contesto pregresso. Il progetto passa da qui a VS Code: questo file è la memoria condivisa.

> `README.md` esiste già ma è **antecedente al redesign visivo** (tema scuro, colore accento dinamico, `MoodMarquee` attivo, "modalità giorno"): non è più affidabile per palette/font/componenti. Per l'estetica e le convenzioni attuali fai fede a questo file e al codice.

> Il plugin `frontend-design` è installato e attivo per le buone pratiche generiche di design. **`DESIGN_PRINCIPLES.md`** (root del progetto) contiene le decisioni estetiche specifiche di FUORITRACCIA che quel plugin non può dedurre da solo (palette reale, uso del monospace, budget dei dettagli da collage, regola sui marcatori numerati): leggilo prima di disegnare o ridisegnare qualunque schermata, e resta dentro quella direzione anche quando il giudizio generico del plugin suggerirebbe altro.

## Cos'è

Sito di scoperta musicale: l'utente scrive una richiesta libera o sceglie una di 6 atmosfere fisse, riceve 3 album (mai singoli) generati da Gemini e verificati su Discogs. Estetica "vintage anni 70 da negozio di dischi": carta calda, inchiostro scuro, ombre dure, un solo bordo, niente sfumature. Tema unico, nessuna modalità scura.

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
  components/            Header.astro, Footer.astro, MobileNav.astro — chrome condivisa, non isole
    islands/*.jsx         componenti React interattivi (client:load/idle)
  layouts/BaseLayout.astro  <head>, font, ViewTransitions, script inline (drawer, touch feedback)
  pages/*.astro          routing basato su file (index=/scopri, salvati, collezione, impostazioni, generi, statiche)
  data/*.js              dati statici puri (nessun side-effect): mood, generi, pool "in evidenza", nav
  lib/*.js               helper/wrapper con side-effect (Supabase, localStorage, fetch a Discogs)
  hooks/useAuth.js        hook condiviso sullo stato auth
  styles/global.css       token CSS, classi utility ricorrenti, retino di fondo, reduced-motion centralizzato
netlify/functions/*.js   backend: gemini, cover, album-lookup, weather, discogs
supabase/migrations/*.sql  DDL — da eseguire manualmente nel SQL Editor Supabase, non c'è un runner
```

## Stato attuale

### Funzionante e completo
- **Home/`/scopri`** (`index.astro` → `SearchApp.jsx`): campo libero, 6 atmosfere, vetrina "in evidenza" contestuale (ora/stagione/meteo), risultati con card espandibili, sottofiltri, pannello approfondimento IA + chat.
- **Riconoscimento intento** prima della ricerca principale: `detectSimilarity()` (regex client, niente chiamata) per "qualcosa di simile a X"; `looksLikeTitle()` decide quando interpellare `album-lookup.js` (classifica + verifica Discogs) per bloccare un titolo esatto come primo risultato.
- **Copertine**: risolte **sempre lato server** da `cover.js` (mai dal client, mai dal modello). Ordine: cache Supabase → iTunes Search → MusicBrainz + Cover Art Archive. Matching severo (Dice sui bigrammi + normalizzazione, soglie 0.85) — meglio nessuna copertina che una sbagliata.
- **Meteo contestuale**: `weather.js` (Open-Meteo, no key) + opt-in geolocalizzazione una tantum in `SearchApp.jsx` (mai richiesta all'avvio).
- **Collezione** (`collezione.astro` → `CollectionApp.jsx`): CRUD completo su Supabase (`collection_items`), ricerca Discogs per aggiungere dischi (`CollectionAddFlow.jsx`), **import bulk da Excel/CSV già implementato** (`CollectionImport.jsx`, libreria `xlsx`, auto-mapping colonne, batch da 500), sync da collezione Discogs pubblica (`CollectionSync.jsx`). È l'area più matura del progetto.
- **Auth**: solo Google OAuth (`lib/auth.js`). Pattern "azione sospesa": `requireAuth({type, payload, run})` salva l'intento in localStorage e apre il modale (`AuthBridge.jsx`); dopo login lo riesegue. **Gestisce solo `type:"save-favorite"`** — altri tipi di azione sospesa andrebbero aggiunti se servono.
- **Collegamento Discogs** (solo username, non OAuth): `impostazioni.astro` → `SettingsPanel.jsx` → `lib/profile.js`, verifica che la collezione sia pubblica, upsert su `user_profiles`.
- **Salvati** (`salvati.astro` → `LibraryApp.jsx`): preferiti in **localStorage** (non Supabase, non richiede login), soglia 50 per sbloccare "Scegli per me" (IA sceglie tra i salvati), filtri genere/artista.

### A metà / da correggere (vedi Roadmap sotto per i dettagli)
- Cache copertine Supabase: il codice c'è (tabella `cover_cache`, migration `0004`) ma **non è verificato che scriva davvero in produzione** — richiede `SUPABASE_SERVICE_ROLE_KEY` su Netlify, mai confermato impostato.
- Impostazioni: solo lingua (placeholder `en`/`es` disabilitati). Tema/colore accento **rimossi** (feature superata, non reintrodurre).

### Codice morto (non importato da nessuna pagina — verificato con grep)
- `src/components/islands/MoodMarquee.jsx`
- `src/components/islands/LibraryTeaser.jsx` (probabilmente superato da `LibraryApp.jsx`)

Non cancellarli senza chiedere: potrebbero essere lasciati apposta per riuso futuro.

## Convenzioni

- **Naming file**: `PascalCase.jsx` per isole React, `PascalCase.astro` per componenti/pagine Astro, `camelCase.js` per `lib/`/`data/`/`hooks/`.
- **Isole vs lib**: `data/*.js` = solo dati/costanti, zero side-effect, zero fetch. `lib/*.js` = wrapper con side-effect (localStorage, Supabase, fetch). Le isole in `components/islands/` orchestrano UI + chiamano `lib/`.
- **Funzioni Netlify**: CommonJS (`exports.handler = async (event) => {...}`), oggetto `CORS` con gli header ripetuto in ogni file (non condiviso), branch `OPTIONS` sempre per primo, `JSON.parse(event.body || "{}")` in try/catch, risposta sempre `{statusCode, headers, body: JSON.stringify(...)}`. **Codice duplicato tra funzioni apposta** (es. `normalize()`/Dice-similarity in sia `cover.js` sia `album-lookup.js`): Netlify tratta ogni file in `netlify/functions/` come una function a sé, un modulo condiviso richiederebbe una sottocartella `_`-prefixata (non ancora fatto).
- **Pattern "una card/pannello aperto alla volta"**: stato sollevato nel genitore (es. `expandedKey` in `SearchApp.jsx`), passato giù come `expanded`/`onToggle`; il figlio chiama `onToggle()` che fa `k => k === key ? null : key`.
- **Pattern accordion ad altezza animata**: classe CSS `grid-template-rows: 0fr` → `.is-open { grid-template-rows: 1fr }`, con `> div { overflow:hidden; min-height:0 }` sul figlio diretto. Tre varianti in `global.css`: `.card-accordion` (pannelli info), `.vetrina-panel` (sempre aperto da `lg:` in su), `.result-disclosure` (idem, per la card risultato mobile). Reduced-motion centralizzato in un unico blocco `@media (prefers-reduced-motion: reduce)` in fondo a `global.css` — aggiungere lì ogni nuova classe animata, non sparpagliare.
  ⚠️ **Attenzione debugging**: interrogare `getComputedStyle()`/`getBoundingClientRect()` su questi elementi subito dopo un cambio classe via script può riportare valori stantii (es. altezza 0 quando in realtà è aperto) — capitato durante lo sviluppo. Verificare sempre con uno screenshot reale, non fidarsi solo della lettura DOM programmatica.
- **Copertine**: mai chiedere URL immagine al modello. `AlbumCover` (dentro `AlbumCard.jsx`) fa il fetch a `cover.js` **dopo il mount**, scaglionato di `index * 350ms` per non fare burst su MusicBrainz.
- **Icone**: nessuna icon-font nelle superfici ridisegnate — solo glyph unicode (`→ ↵ ↕ ↗ ▵ ↑ ⅓ ▾`). Font Awesome resta caricato in `BaseLayout.astro` (CDN) solo per le superfici non ancora ridisegnate (Generi, Collezione, modali) — non rimuoverlo.
- **Lingua**: tutto in italiano (copy UI e commenti nel codice).
- **Dati/metadati** (cataloghi, durate, generi, anni): sempre `font-mono` (Courier Prime), maiuscolo, tracking largo.

## Design system (valori reali da `tailwind.config.cjs` + `global.css`)

> Per il *perché* dietro questi valori e le regole di estensione (budget dei dettagli da collage, uso del monospace, marcatori numerati) vedi **`DESIGN_PRINCIPLES.md`**.

**Palette** (`tailwind.config.cjs theme.extend.colors`):
| Ruolo | Classe | Hex |
|---|---|---|
| Fondo pagina | `paper` | `#EFE4CF` |
| Superficie card/pannelli | `paper-card` | `#F7F0E1` |
| Ombra dura / fuori pagina | `paper-deep` | `#DCCDB2` |
| Testo primario, bordi | `ink` | `#241C15` |
| Paragrafi lunghi | `ink-body` | `#3A3026` |
| Testo di supporto | `ink-secondary` | `#4A3D30` |
| Metadati, nav inattiva | `ink-muted` | `#5C4F41` |
| Azione primaria, marchio | `accent` | `#C1471E` (hover `#A63C18`) |
| Testo su accent | `accent-ink` | `#FFF7EA` |
| Accento come testo su carta (AA) | `accent-text` | `#8A3413` |
| OBI, pannello approfondimento | `blue` | `#17324F` |
| Testo su blue | `blue-ink` / `blue-ink-muted` / `blue-body` | `#F3E8D5` / `#C8BCA6` / `#E7DECC` |
| Solo collage (bollini, fascette) | `mustard` | `#D89A2B` |
| Copertine placeholder | `cover-rust/pine/plum` | `#7A3B22` / `#2E4A46` / `#4A3E6B` |
| Divisori | `rule-soft` / `rule-on-blue` | `rgba(36,28,21,.25)` / `rgba(243,232,213,.28)` |

**Font**: `font-logo` = Inter 800 (**solo** il logotipo FUORITRACCIA, tracking `.05em`, mai altrove) · `font-sans` = Archivo (titoli/UI/corpo, variabile larghezza via `[font-stretch:...]` arbitrario) · `font-mono` = Courier Prime (ogni dato/metadato). Caricati via Google Fonts `<link>` in `BaseLayout.astro`, non da npm.

**Scale tipografiche custom**: `text-display` 82px/0.94/900 (`display-sm` 44px), `text-album` 44px/1/900 (`album-sm` 24px), `text-section` 29px/1.1/800 (`section-sm` 20px), `text-mood` 37px/1/900. Letter-spacing nominati: `logo` .05em, `meta` .16em, `obi` .18em, `kicker` .22em.

**Bordi e ombre**: bordo unico `border` = 1.5px (`borderWidth.DEFAULT`), `border-strong` = 2.5px (filetto sotto il campo, cerchio timbro). Ombre **solo dure**, mai sfumate: `shadow-card` `8px 8px 0 #DCCDB2`, `shadow-card-sm` `5px 5px 0`, `shadow-mood` `7px 7px 0`, `shadow-obi` `10px 10px 0`. Radii: nessuna estensione custom — angoli vivi ovunque (`rounded-none`/default), `rounded-full` solo per marchio/timbri/bollini.

**Texture**: `bg-halftone` (retino puntinato 5×5px, opacity .04, applicato a `body::before`), `bg-cover-lines` (righe diagonali 135° per le copertine placeholder), `bg-ink-stripes` (barre ritmiche card mood "Carica"). Vietati: gradienti morbidi, glow, blur.

**Spaziatura**: nessuna scala custom in Tailwind config — si usano valori arbitrari ricorrenti che seguono comunque un ritmo fisso: **8 · 12 · 20 · 26 · 44 · 72px** (72 = margine pagina desktop, 26 = padding card desktop, 20 = padding mobile).

**Variabili CSS** (`global.css :root`, uso raro diretto in JSX — quasi tutto passa dalle classi Tailwind sopra): `--ft-*` per ogni colore, `--ease-fluid: cubic-bezier(.16,1,.3,1)`, `--ease-out: cubic-bezier(.22,.61,.36,1)` (quest'ultima è l'easing standard per tutte le transizioni del sito, riusarla invece di inventarne altre).

**Breakpoint chiave**: `lg` (1024px) è il punto in cui la card risultato passa da impilata/chiudibile (mobile) a griglia a 3 colonne sempre aperta (desktop) — non introdurre altre soglie senza motivo.

## Variabili d'ambiente (`.env`, mai committato)

| Chiave | Serve a | Obbligatoria? |
|---|---|---|
| `GEMINI_API_KEY` | `gemini.js`, `album-lookup.js` | Sì, senza il sito non genera risultati |
| `DISCOGS_TOKEN` | verifica album, ricerca Collezione | Sì per verifica/collezione, degrada senza |
| `PUBLIC_SUPABASE_URL` / `PUBLIC_SUPABASE_ANON_KEY` | login, Collezione | No — assenti = niente login, sito identico |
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

### In corso adesso
- Impostazioni: piattaforma di streaming preferita, filtra i link se scelta
- Verificare che la cache copertine su Supabase scriva davvero (tabella cover_cache, controllare SUPABASE_SERVICE_ROLE_KEY su Netlify)

### Prestazioni
- Diagnosi già fatta: il collo di bottiglia è chiamata al modello Gemini (~65%) + verifica Discogs (~34%), in sequenza, prima che una card sia visibile. Le copertine sono già progressive e non bloccano.
- Interventi a basso rischio non ancora fatti: parallelizzare i controlli Cover Art Archive in fromMusicBrainz; spostare/ridurre lo stagger delle richieste copertina lato server
- Da decidere (non tecnico, di prodotto): se rendere la verifica Discogs non bloccante, rompendo la garanzia attuale "mai un album non verificato"
- Streaming della risposta Gemini: valutare, non urgente

### Sezione Salvati
- Trasformarla nel sostituto della libreria Spotify: catalogo personale organizzato (filtri per genere, decennio, artista, stato: da ascoltare/ascoltato/da comprare in vinile)
- Ricerca diretta dentro Salvati per aggiungere album senza passare da /scopri (lookup deterministico iTunes/MusicBrainz, non chiama il modello)
- Mini card con toggle vista a due colonne / vista a righe, persistito nelle preferenze utente
- Design già fatto su Claude Design, da implementare

### Schermate ancora da disegnare/implementare
- Collezione, Impostazioni, menu (hero, card risultato e una prima passata di restyling di /scopri già live: header fisso allo scroll, hover uniformato su mood/vetrina, transizione di cambio pagina)

### Feature più grandi, non ancora iniziate
- Scaffale della Collezione: dorsi verticali dei dischi da sfogliare
- Import in blocco del file Excel della Collezione (2000+ pezzi)
- Connessione account Discogs nelle Impostazioni (OAuth), probabilmente legata all'import della Collezione
- Sezione Generi come enciclopedia: macrogeneri con 3 album simbolo, poi sottogeneri con 3 album chiave ciascuno; card cromatiche stile anni 70
- Sezione "Etichette" (stessa struttura di Generi, dopo)
- Bot Vinted/Discogs per occasioni sui vinili: da fare a parte, in locale, non integrato nel sito per ora
- Inserimento del nuovo logo quando pronto (in lavorazione altrove)

### Problemi aperti
- Risultati ripetitivi cliccando le stesse card mood: ipotesi non ancora implementate — pool di varianti di prompt per mood, lista di esclusione degli album già mostrati
- Da tenere d'occhio nel tempo: eventuali copertine sbagliate o inventate

## Importante

La sezione Roadmap è la parte che invecchia: quando un punto viene completato, va tolto da lì, non lasciato spuntato. Dillo esplicitamente quando un lavoro è finito, così la aggiorniamo insieme invece che lasciarla disallineata dal codice reale.
