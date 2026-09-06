# FUORITRACCIA — Design Principles

Questo file **non** ripete le buone pratiche generiche di design (evitare palette scontate, motion sparsa, componenti-placeholder): quelle le copre già il plugin `frontend-design`, che è installato e attivo su questo progetto. Qui ci sono solo le decisioni **specifiche di FUORITRACCIA** — quelle che nessun plugin generico può dedurre da solo, ricavate dal codice reale (`tailwind.config.cjs`, `global.css`, `AlbumCard.jsx`, `SearchApp.jsx`) e verificate sul sito live.

**Regola d'uso**: quando applichi il giudizio del plugin `frontend-design` a una schermata nuova o non ancora ridisegnata di questo progetto, resta dentro la direzione descritta qui sotto. Non proporne una diversa — anche quando, su un brief generico, la tua istinto da designer suggerirebbe un'altra palette, un altro font pairing o un altro linguaggio decorativo. Il carattere del sito è già stato deciso; il lavoro nuovo lo eredita.

## Direzione estetica

Negozio di dischi anni '70, vintage ma sobrio — non nostalgia da poster, non massimalismo da collage. **Tema unico, chiaro e caldo** (carta, non buio): niente dark mode, niente toggle tema, non è mai stato così e non va reintrodotto. Il vintage si legge nella carta, nell'inchiostro, nelle ombre dure e in pochissimi dettagli da negozio di dischi usati (timbro, etichetta di prezzo, fascetta) usati col contagocce — mai come wallpaper decorativo diffuso.

## Palette (hex reali, da `tailwind.config.cjs`)

| Ruolo | Classe | Hex | Uso |
|---|---|---|---|
| Fondo pagina | `paper` | `#EFE4CF` | unico sfondo del sito |
| Superficie card | `paper-card` | `#F7F0E1` | card, pannelli, bustine |
| Ombra dura / fuori pagina | `paper-deep` | `#DCCDB2` | valore offset di ogni `shadow-*` |
| Inchiostro primario | `ink` | `#241C15` | testo, bordi, filetti |
| Inchiostro corpo | `ink-body` | `#3A3026` | paragrafi lunghi |
| Inchiostro secondario | `ink-secondary` | `#4A3D30` | nome artista, testo di supporto |
| Inchiostro muto | `ink-muted` | `#5C4F41` | metadati mono, nav inattiva |
| Accento | `accent` | `#C1471E` (hover `#A63C18`) | unica azione primaria, marchio |
| Testo su accento | `accent-ink` | `#FFF7EA` | |
| Accento come testo su carta | `accent-text` | `#8A3413` | contrasto AA, mai `accent` puro su carta |
| Blu | `blue` | `#17324F` | riga OBI, pannello approfondimento — **non** un secondo accento, è un registro "dato/contesto" |
| Testo su blu | `blue-ink` / `blue-ink-muted` / `blue-body` | `#F3E8D5` / `#C8BCA6` / `#E7DECC` | |
| Senape | `mustard` | `#D89A2B` | **solo collage** (timbri, etichette prezzo, tacche) — mai per UI funzionale (bottoni, stati, nav) |
| Copertine placeholder | `cover-rust/pine/plum` | `#7A3B22` / `#2E4A46` / `#4A3E6B` | rotazione a index%3, mai a caso |
| Divisori | `rule-soft` / `rule-on-blue` | `rgba(36,28,21,.25)` / `rgba(243,232,213,.28)` | |

Sei colori base (paper, ink, accent, blue, mustard + le loro varianti di testo). Nessun settimo colore va introdotto per una schermata nuova senza motivo — se serve un'altra sfumatura, prima si prova a derivarla da queste con opacità/testo-su-superficie, come già fatto per `accent-text` e `rule-soft`.

## Font

- **Inter 800** (`font-logo`) — **esclusivamente** il logotipo "FUORITRACCIA" nell'header, tracking `.05em`. Non usarlo altrove, nemmeno per titoli che "sembrano" branding. È l'unico elemento tipografico del sito che non cambia mai, a prescindere da quanto si ridisegna il resto.
- **Archivo** (`font-sans`) — tutto il resto: titoli, corpo, UI, bottoni. È una variable font: il sito la usa a **larghezza variabile** via `[font-stretch:...]` arbitrario (es. `112%`/`115%` sui titoli album/mood) invece di introdurre un secondo typeface per i display. Quando serve più carattere su un titolo, prima si prova a giocare con `font-stretch` e i pesi già in scala (`fontSize` custom in `tailwind.config.cjs`: `display`, `album`, `section`, `mood`), non si aggiunge un font nuovo.
- **Courier Prime** (`font-mono`) — vedi regola dedicata sotto.

## Regola del monospace: solo dati reali

`font-mono` (Courier Prime, maiuscolo, tracking largo — `.16em` meta / `.18em` obi / `.22em` kicker) è riservato ai **dati veri**: anno, genere, catalogo (`FT-R/1`), formato (`33⅓ RPM`), prezzo (`€ 12,00`), etichette editoriali (`Ed. 2026 — FT/LP`), codici mood (`FT-101`). È il registro "scheda del negozio di dischi": numeri, sigle, metadati che nella realtà sarebbero scritti a macchina su un'etichetta.

**Non va mai usato** come stile decorativo per etichette generiche prive di dato reale (es. un "ETICHETTA" o "SEZIONE" tutto maiuscolo sopra un titolo solo per dargli peso tipografico) — quello è esattamente l'eyebrow-label ALL-CAPS che il plugin `frontend-design` già segnala come tell generico, e su questo sito è doppiamente fuori posto perché romperebbe la convenzione "mono = dato reale, sans = tutto il resto".

## Bordi, ombre, texture

- Bordo unico nel sistema: `border` = 1.5px, `border-strong` = 2.5px (filetto sotto il campo, cerchio del timbro). Non introdurre altri spessori.
- Ombre **solo dure**, offset netto, mai sfumate: `shadow-card` `8px 8px 0 #DCCDB2`, `shadow-card-sm` `5px 5px 0`, `shadow-mood` `7px 7px 0`, `shadow-obi` `10px 10px 0`. Vietati gradienti, glow, blur — non solo come principio generico, ma perché l'ombra dura offset è *l'unico* modo in cui questo sito simula profondità: se serve più enfasi si aumenta l'offset (vedi hover mood: `5px 5px` → `9px 9px`), non si aggiunge blur.
- Angoli sempre vivi (`rounded-none`), eccetto `rounded-full` riservato a marchio, timbri, bollini — mai su card o bottoni generici.
- Unica texture di sfondo pagina: il retino halftone (`bg-halftone`, opacity `.04`, 5×5px) su `body::before`. Non aggiungere altre texture di fondo pagina.

## Dettagli da collage: budget e regole

Sul sito oggi i dettagli "da negozio di dischi usati" (timbro rotondo "Verificato Discogs", etichetta prezzo `€ 12,00 USATO`, tacca ritagliata, fascetta "dead wax", nastro diagonale "a sorpresa", annotazione a matita) seguono un pattern preciso, non casuale:

1. **Ogni dispositivo decorativo è unico** — non viene mai ripetuto identico su più elementi dello stesso gruppo. Le 6 card mood in home hanno *sei* trattamenti diversi (numero d'angolo, tacca, bollino prezzo, pallino blu, nota a matita, nastro diagonale): nessuno riusa la forma di un altro. Prima di copiare un dispositivo esistente su un nuovo elemento, chiedersi se non meriti il suo, diverso.
2. **Non tutti gli elementi di un gruppo devono averne uno.** Nella riga dei 3 risultati, la card centrale non ha nessun dettaglio: il vuoto è deliberato, dà respiro alle due card decorate (timbro sulla prima, etichetta sulla terza).
3. **Rotazione contenuta**: i dispositivi "a timbro/etichetta" ruotano poco (`-9deg`…`9deg`, il tilt di base delle card è ancora più sottile, `±0.5deg`); il nastro diagonale "a sorpresa" è l'unica eccezione a rotazione forte (`34deg`) ed è un tipo di dispositivo a sé (banner diagonale d'angolo), da non moltiplicare.
4. **Colori limitati**: solo `mustard`, `accent`/`accent-text`, `blue`, `ink` su `paper` — mai un colore nuovo per un dettaglio decorativo.
5. **Si nascondono su mobile** nella maggior parte dei casi (`lg:` in su) e comunque **quando il pannello di approfondimento della card è aperto** — sono un arricchimento di superficie, mai un elemento che compete con contenuto o interazione attiva. Le uniche eccezioni tenute anche sotto `lg` (fascetta "dead wax" della card blu, numero "01" della card "carica") sono scelte editoriali già fatte, non un precedente per aggiungerne altre sotto `lg` di default.

## Marcatori numerati (01/02/03…)

Usarli solo quando il contenuto è davvero una sequenza (step, cronologia, classifica). **Non** per alternative parallele tra cui si sceglie una sola.

Le 6 card mood in home violano oggi questa regola: sono sei atmosfere alternative (se ne sceglie una, non le si percorre in ordine) ma portano codici `FT-101`…`FT-106` e un numero "01" visibile sulla prima card, che le fa leggere come una sequenza. È un'incoerenza nota, segnalata qui — **non modificarla in questa passata**: qualunque intervento sulla presentazione delle mood card va discusso a parte, perché tocca dati (`SearchApp.jsx`, array `MOOD_UI`) elencati come "da non toccare senza permesso esplicito" nelle regole permanenti di `CLAUDE.md`.

## Riferimento

I valori sopra sono letti da `tailwind.config.cjs` e `src/styles/global.css`: quelli restano la fonte di verità tecnica. Questo file spiega *perché* quei valori sono quelli e *come* vanno estesi — se in futuro un valore qui riportato risulta diverso dal codice, fidarsi del codice e aggiornare questo file, non viceversa.
