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

## Struttura completa del sito

**Pagine con contenuto reale, pronte:**
- `/` — Home
- `/scopri` — tool di ricerca (accetta `?mood=...` per arrivare da /generi o /archivio con ricerca già lanciata)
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
- **Naming**: le 5 atmosfere di ricerca in `/scopri` rinominate con etichette più evocative (Accendersi, Decomprimere, Tunnel, Fuori giri, Riavvolgere) al posto delle vecchie (Carica, Calma, Focus, Festa, Nostalgia)

**Ancora da fare su questo fronte:** micro-animazioni/transizioni più diffuse (hover, cambi pagina, scroll) e sfondi ancora più elaborati — richiesta esplicita di "sensazione fluida generale", questa è la prima parte (struttura + impostazioni + naming), la seconda parte (movimento diffuso) è da affrontare a parte.

## Rimasto da fare
- Riempire i contenuti reali (generi aggiuntivi, articoli blog, voci archivio, testi legali, "Chi siamo")
- Favicon reali in `/public` (oggi solo referenziate in BaseLayout)
- Accesso Google per la libreria e per le impostazioni (struttura dati già pronta per la migrazione, vedi `src/lib/library.js` e `src/lib/settings.js`)
- Sostituire `site: "https://fuoritraccia.com"` in `astro.config.mjs` con il dominio reale quando lo hai
- Micro-animazioni/transizioni diffuse (hover, cambi pagina, scroll) — seconda metà del redesign estetico richiesto
- i18n vero per EN/ES (oggi solo la struttura del selettore lingua esiste)
