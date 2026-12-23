# FUORITRACCIA — CLAUDE.md

Guida di ripresa lavoro, **versione compatta (dicembre 2026)**. La vecchia guida, di circa 1.800
righe (storia del redesign, convenzioni dettagliate di Scopri e Home, roadmap superata), è in
`docs/archivio/CLAUDE-pre-v3.md`: consultarla solo per capire perché una cosa del vecchio flusso
è fatta in un certo modo. `DESIGN_PRINCIPLES.md` descrive lo stile attuale (chiaro, sobrio) e
verrà riscritto con la nuova direzione grafica.

## Cos'è

Catalogo musicale personale con un **motore di mood senza IA**. Circa 35.000 album (MusicBrainz +
ListenBrainz) con tag e mood; l'utente li esplora, li salva e li cataloga (vinile / CD / digitale,
"ce l'ho" / "lo voglio" / "da vendere"). Sezioni: **Home**, **Scopri** (vecchio flusso con IA, sarà
sostituito da **Chiedi**), **Esplora** (`/esplora`), **Catalogo** (`/libreria`), **Profilo**.
Nessun player: l'ascolto avviene fuori (app Musica, CD, vinile). Link d'ascolto: solo Spotify e Apple Music.

## Stack

Astro 4 (SSG) + React 18 (isole) + Tailwind 3 · Supabase (Postgres, login Google, RLS) · Vercel
(hosting + funzioni in `api/`) · GitHub Actions (importazione catalogo, pulizie) · Gemini
(`@google/genai`) solo nelle funzioni del vecchio flusso (`api/gemini.js`, `api/album-lookup.js`).
Produzione: `fuoritracciastudio.vercel.app`. Si carica direttamente su `main`: Vercel pubblica da solo.

## Mappa del progetto

- `src/pages/` — `index` (Scopri), `home`, `esplora`, `libreria` (= Catalogo), `profilo`, pagine legali.
- `src/components/islands/` — **nuove**: `MoodExplorer` (Esplora, tre passi), `CatalogApp` (Catalogo),
  `CollectionAddFlow`, `CopyEditor`, `FormatChips`, `SaveButton`, `ModalShell`.
  **Vecchio flusso (da rimuovere con Chiedi)**: `HomeApp`, `ScopriApp`, `MusicChat`, `AlbumDetailOverlay`, ecc.
- `src/lib/` — `collection.js` (libreria dell'utente: store condiviso + funzioni), `catalog.js`
  (ricerca ed Esplora), `library.js` (Preferiti del vecchio Scopri, con "specchio" nel catalogo),
  `normalize.js`, `auth.js`, `supabase.js`.
- `src/data/` — `nav.js` (menu; `FT_NAV` in `BaseLayout.astro` ne è una copia a mano: cambiarli insieme),
  `atmospheres.js` (le 8 atmosfere), `genre-families.js` (**generato**), `streaming.js`.
- `supabase/migrations/` — `0001`…`0017`, da eseguire a mano nel SQL Editor, in ordine; sono
  **additive e rieseguibili**. `supabase/seed/taxonomy.sql` è **generato**.
- `scripts/taxonomy/taxonomy.mjs` — tassonomia (mood, tag, alias, famiglie di generi): **unica fonte**.
- `scripts/catalog/import.mjs` + `.github/workflows/import-catalog.yml` — importazione del catalogo.
- `api/` — funzioni serverless (Vercel). `docs/archivio/` — documentazione storica.

## Modello dati

- **Catalogo condiviso**: `albums`, `album_raw_tags`, `album_tags`, `tags`, `tag_aliases`, `tag_moods`,
  `moods`, `genre_families`, `tag_families`, vista materializzata `album_mood_scores`.
  Chiave di confronto = `norm_text()` in SQL, identica a `src/lib/normalize.js` e a `api/cover.js`
  (se ne cambi una, cambia le altre due).
- **Libreria dell'utente**: `user_albums` (un album; senza copie = "salvato") + `user_album_formats`
  (le copie: formato, stato, dettagli) · `lists`, `list_items`.
- **Vecchie, in dismissione**: `collection_items`, `favorites`, `user_profiles`; cache: `cover_cache`, `album_links`.
- **Funzioni SQL**: `add_to_library`, `remove_saved_album`, `discover_albums` (Esplora), `search_albums`,
  `search_catalog_text`, `remap_album_tags`, `refresh_album_mood_scores`, `set_album_listeners`, `prune_catalog`.
- RLS su tutto. Su Supabase i nuovi oggetti nascono accessibili ad `anon` e `authenticated`:
  i permessi si restringono **sempre in modo esplicito** nella migrazione.

## Catalogo: come si lavora

- **Tassonomia**: modifica `scripts/taxonomy/taxonomy.mjs` → `node scripts/build-taxonomy-sql.mjs`
  → esegui `supabase/seed/taxonomy.sql` su Supabase → `select remap_album_tags(); select refresh_album_mood_scores();`
- **Importazione**: GitHub → Actions → "Importa catalogo". Fasi: `discover`, `seed`, `enrich`,
  `popularity`, `remap`, `prune` (o `all`). Segreti: `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`,
  `CONTACT_EMAIL`. Fonti: MusicBrainz (1 richiesta/secondo) e ListenBrainz. **Last.fm non si usa**
  (chiavi a pagamento dal 1/12/2026).
- **Controlli**: `select * from catalog_stats;` · `select * from unmapped_raw_tags limit 60;` (tag che la
  tassonomia non riconosce ancora).

## Variabili d'ambiente (Vercel → Settings → Environment Variables)

| Chiave | Serve a |
|---|---|
| `PUBLIC_SUPABASE_URL`, `PUBLIC_SUPABASE_ANON_KEY` | login e libreria (senza, il sito si sfoglia ma non si salva) |
| `SUPABASE_SERVICE_ROLE_KEY` | cache copertine (`cover_cache`) e link (`album_links`) |
| `GEMINI_API_KEY` | vecchio flusso (`gemini.js`, `album-lookup.js`) |
| `DISCOGS_TOKEN` | verifica album nel vecchio flusso (sarà rimossa con esso) |
| `SPOTIFY_CLIENT_ID`, `SPOTIFY_CLIENT_SECRET`, `SPOTIFY_REDIRECT_URI` | collegamento Spotify (`api/spotify/*`) |

## Comandi

- `npm run dev` — solo Astro: le funzioni `api/` non rispondono. `vercel dev --listen 4321` le esegue.
- `npm run build` — build statica in `dist/`. **Va lanciata dopo ogni modifica.**
- `npm run test:*` — test del vecchio flusso (`affina`, `tema`, `stage`, `direzioni`, `verifica`, `atmosfere`,
  `home`, `splash`, `overlay`): usano il codice reale estratto dai sorgenti. Spariranno con il vecchio flusso.

## Regole permanenti — da rispettare sempre, anche senza che l'utente le ripeta

1. **Non modificare senza permesso esplicito**: stato React (`useState`/`useReducer`), `useEffect`, handler di eventi, chiamate alle funzioni serverless (`fetch` verso `/.netlify/functions/*`, che su Vercel il rewrite gira su `/api/*`), parsing delle risposte JSON, `localStorage`, routing (pagine/redirect Astro), view transitions (`<ViewTransitions />`, `transition:persist`, script `astro:page-load`/`astro:before-swap`).
2. **Nessuna nuova dipendenza npm** senza chiedere prima.
3. **Prima di scrivere codice**: elencare i file che si toccheranno e cosa cambia in ciascuno, poi fermarsi ad aspettare conferma — non procedere in autonomia su modifiche non banali.
4. **Mai `git commit`** (né altre azioni git che alterano storia o remoto) senza che l'utente lo chieda esplicitamente in quel momento.
5. Testi dell'interfaccia in italiano. Le migrazioni SQL sono additive e rieseguibili: mai `drop` di dati.

## Roadmap

1. **Struttura e pulizia** (in corso). Fatto: libreria unica con copie per formato, Catalogo, Esplora, importazione,
   menu a quattro voci, solo Spotify/Apple Music, niente Discogs lato utente.
   Resta: rimuovere Home/Scopri vecchi, `favorites`, Discogs lato server (`gemini.js`, `album-lookup.js`),
   `api/links.js` + YouTube, i test del vecchio flusso, e aggiornare `privacy` e `chi-siamo` (citano Discogs).
2. **Chiedi**: barra a parole con IA che traduce una frase in filtri (mood, famiglie, epoca, profondità) e cerca nel catalogo.
3. **Estetica** (stile Wrapped con tocco analogico): prima il sistema (colori sfumati, grana, movimento), poi le schermate.
4. **Per te**: suggerimenti calcolati in tempo reale dai tag del catalogo dell'utente, senza IA.

Quando un punto è completato, va tolto da qui, non lasciato spuntato.
