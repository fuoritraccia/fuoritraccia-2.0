# FUORITRACCIA — piattaforma multi-pagina

## Setup
```bash
npm install
npm run dev          # solo Astro (le Netlify Functions non girano)
# oppure, per testare anche l'IA in locale:
npm install -g netlify-cli
netlify dev
```

## Variabili d'ambiente (Netlify → Site settings → Environment variables)
- `GEMINI_API_KEY` (obbligatoria)
- `DISCOGS_TOKEN` (opzionale, attiva la doppia verifica)
- `GEMINI_MODEL` (opzionale — forza un modello specifico in cima alla catena di fallback, vedi sotto)
- `PUBLIC_SUPABASE_URL` (opzionale — login) — URL del progetto Supabase
- `PUBLIC_SUPABASE_ANON_KEY` (opzionale — login) — anon/public key del progetto Supabase

Le due `PUBLIC_*` sono lette anche dal client (prefisso `PUBLIC_` di Astro): la anon
key è pubblica per design, protetta lato Supabase da RLS. Vanno impostate **sia** in
locale (`.env`) **sia** su Netlify. Finché sono vuote, il login è disattivato e il
sito funziona come prima (nessuna barriera sul salvataggio).

## Login opzionale (Supabase Auth — Google)

Il tool di scoperta `/scopri` resta libero per chiunque. Il login viene chiesto
**solo** quando un utente non autenticato prova a salvare un album nei preferiti:
compare un modale, e dopo l'accesso l'azione si completa da sola (l'intento è
serializzato in `localStorage` prima del redirect OAuth e ripreso da `AuthBridge`).

### Setup del progetto Supabase
1. Crea un progetto su [supabase.com](https://supabase.com) (free tier sufficiente).
2. **Auth → Providers → Google**: abilita. Client ID/secret vengono dalla
   [Google Cloud Console](https://console.cloud.google.com/) → *APIs & Services →
   Credentials → OAuth client ID* (tipo *Web application*). Come *Authorized redirect
   URI* incolla quello mostrato da Supabase: `https://<ref>.supabase.co/auth/v1/callback`.
3. **Auth → URL Configuration**:
   - *Site URL*: dominio di produzione (o `http://localhost:8888` in dev).
   - *Redirect URLs*: aggiungi `http://localhost:8888/**`, `http://localhost:4321/**`
     e `https://<dominio-produzione>/**`. Devono coprire ogni pagina da cui si può
     premere "Salva" (il redirect torna sull'URL esatto di partenza).
4. **Project Settings → API**: copia *Project URL* e *anon public key* nelle env var.
5. Apple è previsto in uno step successivo (richiede Apple Developer a pagamento).

### File coinvolti
- `src/lib/supabase.js` — client singleton (null se non configurato)
- `src/lib/auth.js` — store di auth vanilla + `requireAuth` + azione in sospeso
- `src/hooks/useAuth.js` — hook `useAuth()` per le isole
- `src/components/islands/AuthModal.jsx` — modale di login
- `src/components/islands/AuthBridge.jsx` — montato in `BaseLayout`, apre il modale
  e riesegue l'azione dopo il login (toast di conferma)
- `src/components/islands/AuthButton.jsx` — stato utente nell'header

I "Preferiti" restano su `localStorage` (`src/lib/library.js`): nessuna migrazione
dati in questo step.

## Collezione (`/collezione`) — dischi fisici posseduti

Sezione **distinta e non collegata** ai Preferiti. Archivio dei vinili/CD che
l'utente possiede fisicamente, salvato su Supabase (tabella `collection_items`).

- **Richiede login** per vedere e modificare. Nessuna vista pubblica: l'isola
  mostra un muro di accesso e la **RLS** blocca qualsiasi lettura senza sessione.
- Pagina con ricerca testuale + filtri per formato, artista e decennio.
- **Aggiungi disco** (`CollectionAddFlow.jsx`): ricerca l'edizione su **Discogs**
  (proxy `netlify/functions/discogs.js`, tiene la `DISCOGS_TOKEN` lato server e
  gestisce i 429 con retry/backoff), l'utente sceglie l'edizione, si apre un form
  precompilato (anno originale dal *master*, anno edizione, etichetta, catalogo,
  formato, paese, copertina) + i campi personali (condizioni, dove l'hai preso,
  prezzo pagato + valuta, note). Se Discogs non trova nulla → inserimento manuale
  completo. Ricerca debounced (600 ms), risultati con transizione `ft-rise`.
- **Import da Excel/CSV**: `src/components/islands/CollectionImport.jsx` — scelta
  file `.xlsx`/`.csv`, parsing con SheetJS (caricato con `import()` dinamico, ~160 kB
  gzip, fuori dal bundle principale), UI di mappatura colonne file → campi tabella
  con auto-match sui nomi header e anteprima, poi inserimento in **batch da 500
  righe** con barra di progresso. Gestisce 2000+ righe senza bloccare la UI.
  Report finale: righe importate / scartate (dati obbligatori mancanti) / fallite,
  con dettaglio riga per riga.

### Collegare Discogs e sincronizzare
Il collegamento è **solo dati**, non un metodo di login (resti dentro con Google).
Non serve OAuth né una app Discogs: usiamo il `DISCOGS_TOKEN` esistente, che legge
qualsiasi collezione **pubblica**.
1. Impostazioni → **Connessioni → Discogs**: inserisci il tuo username (la collezione
   deve essere pubblica). Salvato in `user_profiles.discogs_username` (migration 0003).
2. `/collezione` → **Sincronizza da Discogs**: scorre tutte le pagine, matcha per
   `discogs_release_id` (non per titolo), inserisce solo i nuovi. Le tue note personali
   sugli item già presenti **non** vengono toccate. Report finale aggiunti / già presenti / falliti.

*(Spotify: rimandato a uno step dedicato.)*

### Attivare le tabelle
Esegui le migration **in ordine, una volta** sul progetto Supabase (Dashboard →
*SQL Editor* → incolla → *Run*, oppure `supabase db push`):
- `0001_collection_items.sql` — schema Collezione + indici + trigger + RLS
- `0002_collection_personal_fields.sql` — campi personali + `discogs_release_id`
- `0003_user_profiles.sql` — tabella `user_profiles` (username Discogs), RLS owner-only

La funzione Discogs richiede la env var `DISCOGS_TOKEN` (già usata anche da `gemini.js`).

### File coinvolti
- `supabase/migrations/0001..0003_*.sql`
- `netlify/functions/discogs.js` — proxy Discogs (search / release+master / **collection**, 429 backoff)
- `src/lib/discogs.js` — client ricerca; `src/lib/profile.js` — collegamento account
- `src/components/islands/CollectionSync.jsx` — modale di sincronizzazione
- `src/lib/collection.js` — data layer, costanti, `emptyItem()`/`itemToForm()`/`toItemPayload()`
- `src/components/islands/CollectionApp.jsx` — pagina (gate auth, lista, filtri)
- `src/components/islands/CollectionAddFlow.jsx` — flusso Aggiungi (ricerca Discogs → form)
- `src/components/islands/CollectionFields.jsx` — campi del form condivisi
- `src/components/islands/CollectionItemForm.jsx` — modale di modifica
- `src/components/islands/CollectionImport.jsx` — wizard di import
- `src/pages/collezione.astro`

La condivisione della collezione tra più account non è implementata ma lo schema è
predisposto (`user_id` + RLS): basterà una tabella `collection_shares` e una policy
`select` aggiuntiva, senza toccare `collection_items`.

## Struttura completa del sito

Ordine di navigazione (header): **Libreria · Collezione · Generi · Impostazioni**.
Il footer linka Chi siamo · Contatti · Privacy.

- `/` — **è il tool di scoperta** (`SearchApp`). Barra di ricerca libera protagonista (con dettatura vocale via Web Speech API, `it-IT`) → pipeline IA (`gemini`). `/scopri` fa 301 a `/` (`public/_redirects`, query preservata).
  - **Vetrina "In evidenza adesso"**: 3 album che cambiano con ora/giorno/stagione (`src/data/featured.js`, ~38 album taggati `genre`/`energy`/mood; `getContext()` + `pickFeatured()`). Le card sono `AlbumCard` completi: il tap **le espande** (streaming, "Più come questo", "Salva", pannello "i") — è "Più come questo" a lanciare la ricerca affine. Su **mobile** la vetrina è un'isola collassata (`.vetrina-panel`, tap per aprire) così le 6 card atmosfera restano subito sotto la barra; su desktop è sempre aperta. Solo lato client (niente mismatch di hydration sull'orario).
  - **Invio a vuoto** → i "monoliti": 1 disco per genere dalla lista curata `src/data/genres.js`.
  - **Card atmosfera** secondarie: 6 fisse (Carica, Rilassante, Concentrata, Allegra, Introspettiva, Stupiscimi).
  - Card risultati a fisarmonica; pannello "i" (approfondimento IA lazy + chat); sottofiltri smart; cronologia browser (indietro ripristina senza richiamare l'IA); timeout client a 28s sulla ricerca. Accetta `?mood=...` (da /generi) e `?r=<slug>` / `?r=monoliti`.
- `/libreria` — Preferiti (Supabase, richiede login), soglia IA a 50 album
- `/collezione` — dischi fisici (Supabase, richiede login); "Aggiungi disco" via ricerca Discogs; **"Sincronizza da Discogs"** se hai collegato l'account nelle Impostazioni
- `/generi` — panoramica statica di 12 generi principali con 3 caposaldi ciascuno (`src/data/genres.js`), ognuno con link a `/scopri?mood=…`. **Nessun accenno esplicito a "IA"** nei testi.
- `/impostazioni` — tema / colore accento / lingua (`SettingsPanel.jsx`, persistito in `localStorage`)
- `/chi-siamo` — include in fondo il testo "Solo album, sempre verificati" (ex pagina Come funziona)
- `/contatti`, `/privacy` — testo reale; la privacy riflette lo storage su Supabase legato all'account

**Tecnico:**
- `/404` personalizzata
- `@astrojs/sitemap` (pinnato a `3.4.2` — le 3.7.x rompono il build con Astro 4) + `robots.txt`
- `netlify.toml` con build command, publish dir, functions dir già configurati
- Non ci sono più Content Collections (`src/content/` rimosso): generi, blog e archivio erano collection, ora rimossi/curati staticamente.

## Il fix al problema Gemini
Due cause distinte, risolte in sequenza:
1. La libreria `@google/generative-ai` è deprecata da Google dal 30/11/2025 → sostituita con `@google/genai`.
2. I modelli `gemini-2.0-flash` e `gemini-2.5-flash` sono stati ritirati da Google (agosto 2026): le richieste rispondono 404 con l'indicazione esplicita di usare `gemini-3.6-flash`.

`gemini.js` ora usa `@google/genai` con questa catena di fallback (solo modelli attuali):
`gemini-3.6-flash → gemini-3.5-flash-lite → gemini-3.5-flash`
Puoi forzare un ordine diverso con la variabile d'ambiente `GEMINI_MODEL` senza toccare il codice.

Nota per il futuro: Google ha segnato come deprecato (ma ancora funzionante) il parametro `temperature` nelle release notes di agosto 2026, in favore di un nuovo meccanismo di controllo. Se in futuro smette di funzionare, il punto da rivedere è commentato direttamente in `gemini.js`.

## File chiave
- `src/lib/library.js` — logica Preferiti (oggi ancora localStorage lato client)
- `src/data/genres.js` — mappa curata dei generi + `pickMonoliti()` per /scopri
- `src/components/islands/` — le isole React interattive
- `netlify/functions/gemini.js` — con fallback automatico tra modelli
- `netlify/functions/discogs.js` — proxy Discogs per la Collezione

## Logo

Il simbolo nell'header è l'icona Font Awesome `wave-square` (solid) dentro un
riquadro arrotondato tinta accento (`Header.astro`). Export standalone in
`public/brand/`:
- `logo.svg` / `logo-512.png` / `logo-1024.png` — badge arancione pieno + onda
  scura, angoli trasparenti (logo ufficiale: consenso Google, social, ecc.)
- `logo-faithful.svg` / `logo-faithful-512.png` — replica esatta del trattamento
  dell'header (riquadro tinta 10%, bordo 20%, onda arancione), tutto trasparente
- `public/favicon.svg` e `public/apple-touch-icon.png` (180×180) generati dallo
  stesso mark

Nota licenza: l'icona `wave-square` è Font Awesome Free (CC BY 4.0), che richiede
attribuzione da qualche parte se usata pubblicamente.

## Fluidità / "sensazione app" (fatto)
- **View Transitions native di Astro** (`<ViewTransitions />` in `BaseLayout`): il cambio pagina è un crossfade veloce, niente reload visibile. `transition:persist` su header e layer aurora/grain. `prefetch` (`viewport`) in `astro.config.mjs` → i link sono precaricati.
  - Hook `astro:before-preparation`: le navigazioni con stessa pathname (i cambi `?r=` di `/scopri`) non passano per il router VT, così `SearchApp` gestisce da solo la sua cronologia.
- **Menu mobile a drawer** (`MobileNav.astro`, a livello di `<body>` per lo stacking): si apre toccando il badge del logo, slide laterale da sinistra (`transform`, 0.32s `--ease-fluid`), backdrop, scroll-lock, chiusura con backdrop/X/ESC/tap voce. Su desktop resta la nav orizzontale (`NAV_LINKS` in `src/data/nav.js`).
- **Feedback al tocco**: classe `.tap` (scale + brightness su `:active`) su card, pill, bottoni; `-webkit-tap-highlight-color: transparent` + no-op `touchstart` per far scattare `:active` subito su iOS.
- **Skeleton animati** (`.skeleton` + keyframe `ft-shimmer`): `SearchSkeleton` durante la ricerca (al posto della griglia "congelata"), righe-scheletro nel pannello "i".
- **Perf reale**: verifica Discogs in `Promise.all` (era in serie); prompt di `refine` a lunghezza costante (`baseIntentRef`, non cresce col drill-down); `MoodMarquee` reso statico (niente hydration), `LibraryTeaser` `client:visible`, `SettingsPanel` `client:idle`.
- Tutte le animazioni rispettano `prefers-reduced-motion`.

## Redesign estetico (in corso)
- **Nav**: rimosso il CTA "Inizia" dall'header; "Inizia a cercare" è la prima voce di nav.
- **Impostazioni** (pagina `/impostazioni`, `SettingsPanel.jsx`): tema chiaro/scuro, 3 colori accento (arancione/blu/smeraldo), selettore lingua (solo Italiano attivo, EN/ES visibili ma disabilitati in attesa di i18n vero). Tutto persistito in `localStorage` (`fuoritraccia_settings`), applicato anche prima del primo paint via script inline in `BaseLayout.astro` per evitare il flash del tema sbagliato
- **Colore accento dinamico**: `tailwind.config.cjs` ora lega `accent` a una CSS variable (`--accent-color-rgb`), quindi cambiare colore dal pannello impostazioni ricolora tutto il sito a runtime, senza rebuild
- **Modalità giorno**: prima passata funzionante via override mirato delle utility Tailwind più usate (vedi blocco `html.light` in `global.css`) — copre la maggior parte delle superfici ma non è un refactor completo componente per componente; se emergono zone poco leggibili vanno rifinite lì
- **Home**: `MoodMarquee.astro` — due righe di chip che scorrono (solo CSS, nessun JS), decorative.
- **`/scopri` — gerarchia**: barra di ricerca libera (con dettatura vocale) protagonista; 6 card atmosfera secondarie. Dopo una ricerca la pagina scorre ai risultati.
- **Sottofiltri smart**: niente più etichetta "Affina la ricerca". Il modello genera leve tipizzate — `genre`/`era` (scavi dentro) e `axis` (es. "più ruvido", "meno conosciuti"; mostrate con un'icona ↕). Ancorati ai 3 album usciti, non solo alla query. Igiene lato client (dedup contro query/contesto).

## Rimasto da fare
- Icone/PWA complete (oggi ci sono `public/favicon.svg` e `public/apple-touch-icon.png`; manca eventuale `favicon.ico` / manifest)
- Login: ✅ Google (Supabase Auth). Collezione: ✅ `/collezione` + import Excel/CSV.
  Ancora da fare: provider Apple, migrazione dei preferiti da `localStorage` a Supabase,
  condivisione della Collezione tra account
- Migrare i Preferiti da localStorage a Supabase; sincronizzare anche le impostazioni con l'account
- Sostituire `site: "https://fuoritraccia.com"` in `astro.config.mjs` con il dominio reale quando lo hai
- Menu hamburger anche sotto i 768px come voce a parte non c'è: il drawer è già mobile-first, ma un check su tablet stretti non guasta
- i18n vero per EN/ES (oggi solo la struttura del selettore lingua esiste)
