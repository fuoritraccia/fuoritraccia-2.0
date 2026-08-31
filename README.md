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

### Attivare la tabella
Esegui le migration **in ordine, una volta** sul progetto Supabase (Dashboard →
*SQL Editor* → incolla → *Run*, oppure `supabase db push`):
- `supabase/migrations/0001_collection_items.sql` — schema + indici + trigger + RLS
- `supabase/migrations/0002_collection_personal_fields.sql` — campi `acquired_from`,
  `price_paid`, `price_currency`, `discogs_release_id`, `discogs_url`

La funzione Discogs richiede la env var `DISCOGS_TOKEN` (già usata anche da `gemini.js`).

### File coinvolti
- `supabase/migrations/0001_*.sql`, `0002_*.sql`
- `netlify/functions/discogs.js` — proxy Discogs (search + release+master, 429 backoff)
- `src/lib/discogs.js` — client (`searchDiscogs`, `getDiscogsRelease`, `releaseToForm`)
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

**Pagine con contenuto reale, pronte:**
- `/` — Home
- `/scopri` — tool di scoperta. Barra di ricerca libera protagonista (con dettatura vocale via Web Speech API, `it-IT`) → pipeline IA (`gemini`).
  - **Invio a vuoto** → i "monoliti": lista **curata** in `src/data/monoliti.js` (9 generi × 3 dischi, 1 per genere ruotato per sessione via `src/data/rotation.js`), nessuna chiamata IA. I sottofiltri diventano i nomi dei generi.
  - **Card atmosfera** in posizione secondaria ("…o parti da qui: cerchi un'atmosfera?"): 6 fisse (Carica, Rilassante, Concentrata, Allegra, Introspettiva, Stupiscimi). Il tap invia il prompt del mood alla stessa pipeline.
  - Dopo invio/tap la pagina scorre automaticamente ai risultati (sottofiltri in cima); il tasto indietro **non** forza lo scroll.
  - Card risultati a fisarmonica; pannello "i" con approfondimento IA lazy + chat sull'album; sottofiltri IA; cronologia browser (tasto indietro ripristina i risultati senza richiamare l'IA).
  - Accetta `?mood=...` (da /generi, /archivio) e `?r=<slug>` / `?r=monoliti`.
- `/libreria` — libreria personale (localStorage), soglia IA a 50 album
- `/come-funziona`, `/chi-siamo` — testo reale scritto
- `/contatti`, `/privacy` — testo reale ma con placeholder da sostituire (email vera, informativa legale vera)

**Pagine strutturate come Content Collections — la struttura c'è già, vanno solo riempiti i contenuti (nessun codice da toccare):**
- `/generi` + `/generi/[slug]` — 4 generi di esempio in `src/content/generi/*.md`. Aggiungi un file `.md` con lo stesso frontmatter (name, tagline, moodPrompt, highlights) per aggiungerne uno nuovo
- `/blog` + `/blog/[slug]` — 1 articolo di esempio in `src/content/blog/*.md` (title, excerpt, publishedAt, testo Markdown)
- `/archivio` + `/archivio/[slug]` — 1 voce di esempio in `src/content/archivio/*.md` (artist, title, genre, year, description, featuredAt, testo Markdown)

**Tecnico:**
- `/404` personalizzata
- Sitemap generata automaticamente al build (`@astrojs/sitemap`) + `robots.txt` già collegato
- `netlify.toml` con build command, publish dir, functions dir già configurati

## Il fix al problema Gemini
Due cause distinte, risolte in sequenza:
1. La libreria `@google/generative-ai` è deprecata da Google dal 30/11/2025 → sostituita con `@google/genai`.
2. I modelli `gemini-2.0-flash` e `gemini-2.5-flash` sono stati ritirati da Google (agosto 2026): le richieste rispondono 404 con l'indicazione esplicita di usare `gemini-3.6-flash`.

`gemini.js` ora usa `@google/genai` con questa catena di fallback (solo modelli attuali):
`gemini-3.6-flash → gemini-3.5-flash-lite → gemini-3.5-flash`
Puoi forzare un ordine diverso con la variabile d'ambiente `GEMINI_MODEL` senza toccare il codice.

Nota per il futuro: Google ha segnato come deprecato (ma ancora funzionante) il parametro `temperature` nelle release notes di agosto 2026, in favore di un nuovo meccanismo di controllo. Se in futuro smette di funzionare, il punto da rivedere è commentato direttamente in `gemini.js`.

## File chiave
- `src/lib/library.js` — logica libreria personale (localStorage)
- `src/content/` — tutti i contenuti editoriali (generi, blog, archivio) come Markdown
- `src/components/islands/` — le isole React interattive
- `netlify/functions/gemini.js` — con fallback automatico tra modelli

## Redesign estetico (in corso)
- **Nav**: tolto il link "Scopri" (ridondante col CTA), CTA header rinominato "Inizia"
- **Impostazioni** (icona ingranaggio in header, `SettingsMenu.jsx`): tema chiaro/scuro, 3 colori accento (arancione/blu/smeraldo), selettore lingua (solo Italiano attivo, EN/ES visibili ma disabilitati in attesa di i18n vero). Tutto persistito in `localStorage` (`fuoritraccia_settings`), applicato anche prima del primo paint via script inline in `BaseLayout.astro` per evitare il flash del tema sbagliato
- **Colore accento dinamico**: `tailwind.config.cjs` ora lega `accent` a una CSS variable (`--accent-color-rgb`), quindi cambiare colore dal pannello impostazioni ricolora tutto il sito a runtime, senza rebuild
- **Modalità giorno**: prima passata funzionante via override mirato delle utility Tailwind più usate (vedi blocco `html.light` in `global.css`) — copre la maggior parte delle superfici ma non è un refactor completo componente per componente; se emergono zone poco leggibili vanno rifinite lì
- **Home**: la vecchia card mood singola (`MoodShowcase`) è stata sostituita da `MoodMarquee.jsx` — due righe di chip che scorrono automaticamente in direzioni opposte, integrate nello sfondo, non cliccabili (puramente decorative)
- **`/scopri` — gerarchia**: la barra di ricerca libera (con dettatura vocale) è l'elemento principale; le 6 card atmosfera sono scese in posizione secondaria ("…o parti da qui: cerchi un'atmosfera?"). Dopo una ricerca la pagina scorre automaticamente ai risultati.

**Ancora da fare su questo fronte:** micro-animazioni/transizioni più diffuse (hover, cambi pagina, scroll) e sfondi ancora più elaborati — richiesta esplicita di "sensazione fluida generale", questa è la prima parte (struttura + impostazioni + naming), la seconda parte (movimento diffuso) è da affrontare a parte.

## Rimasto da fare
- Riempire i contenuti reali (generi aggiuntivi, articoli blog, voci archivio, testi legali, "Chi siamo")
- Favicon reali in `/public` (oggi solo referenziate in BaseLayout)
- Login: ✅ Google (Supabase Auth). Collezione: ✅ `/collezione` + import Excel/CSV.
  Ancora da fare: provider Apple, migrazione dei preferiti da `localStorage` a Supabase,
  condivisione della Collezione tra account
- Sincronizzare anche le impostazioni (`src/lib/settings.js`) con l'account
- Sostituire `site: "https://fuoritraccia.com"` in `astro.config.mjs` con il dominio reale quando lo hai
- Micro-animazioni/transizioni diffuse (hover, cambi pagina, scroll) — seconda metà del redesign estetico richiesto
- i18n vero per EN/ES (oggi solo la struttura del selettore lingua esiste)
