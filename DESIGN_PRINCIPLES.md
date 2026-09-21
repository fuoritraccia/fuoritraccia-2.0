# FUORITRACCIA — Design Principles

> **Riscritto per il redesign strutturale.** La direzione precedente (collage da
> negozio di dischi usati, angoli vivi, ombre dure offset, retino halftone, washi
> tape) è stata **abbandonata**. Se trovi ancora quel linguaggio in una superficie
> non toccata, è codice da aggiornare, non un riferimento.

Questo file contiene le decisioni estetiche **specifiche di FUORITRACCIA** — quelle
che il plugin `frontend-design` non può dedurre da solo. La fonte di verità tecnica
resta `tailwind.config.cjs` + `src/styles/global.css`.

## Direzione estetica

Intuitività e cura di Spotify, **etica ed estetica opposte**: qui la musica si
scopre e si conserva con attenzione, non si consuma in automatico. Tema unico,
chiaro e caldo — carta vintage anni 70. Densità bassa, molta aria, poco testo per
schermata. La copertina è la protagonista di ogni card.

Un solo tema, nessuna dark mode, nessun toggle.

## Palette (hex reali da `tailwind.config.cjs`)

Sei ruoli. La **profondità nasce dal contrasto tra superfici**, mai da ombre
persistenti, bordi decorativi o texture.

| Ruolo | Classe | Hex |
|---|---|---|
| Fondo pagina | `paper` | `#EFE4CF` |
| Superficie "sopra" (card, righe, sidebar, bottom nav) | `paper-card` / `paper-surface` | `#FBF7EC` |
| Superficie "sotto" (barra di ricerca, chip, input) | `paper-sunk` | `#E7DAC1` |
| Fondo neutro copertina / skeleton | `paper-deep` | `#DCCDB2` |
| Inchiostro primario | `ink` | `#241C15` |
| Inchiostro corpo / supporto / muto | `ink-body` `ink-secondary` `ink-muted` | `#3A3026` `#4A3D30` `#5C4F41` |
| Azione unica, marchio | `accent` (hover `accent-hover`, testo su carta `accent-text`) | `#C1471E` / `#A63C18` / `#8A3413` |
| Registro "note di copertina" (pannello IA, callout) | `blue` + varianti testo | `#17324F` |

**Palette generi** (`genre.rust/ochre/avocado/teal/plum/brick`) — tono 70s smorzato,
testo `paper` sopra. **Solo** per le tile categoria (Scopri, "Generi in evidenza").
Assegnata per indice via `toneForIndex(i)`, mai a caso.

**Senape** (`mustard`) e `bg-surprise-tape`: **solo** la striscia "Sorprendimi".

## Forma

- **Raggio unico**: `rounded` = `--radius: 14px` su card, immagini, bottoni, input,
  tile, modali. Unica eccezione: `rounded-pill` (`999px`) per la barra di ricerca
  compatta e i chip filtro. `rounded-full` per avatar e pallini.
- **Niente bordi decorativi.** `border` è ora 1px ed è riservato a filetti
  funzionali rari (divisori, hairline della bottom nav via colore). Le card non
  hanno bordo: si staccano dal fondo perché più chiare.
- **Niente ombre a riposo.** L'unica ombra ammessa è il feedback di hover/tap:
  `.card-interactive:hover` → `translateY(-2px)` + `shadow-hover`. Coerente ovunque.
  `shadow-pop` solo per menu/overlay flottanti.
- **Niente texture di fondo pagina**, niente `bg-cover-lines` (tranne placeholder
  copertina), niente gradienti morbidi, blur o glow.

## Tipografia

- **Inter 800** (`font-logo`) — solo il logotipo "FUORITRACCIA".
- **Bricolage Grotesque** (`font-sans`) — tutto il resto (era Archivo, cambiato 2026-09-21).
  Variable font con asse `opsz` oltre a `wght`: `font-optical-sizing: auto` su `body` lascia
  scegliere al browser il taglio ottico giusto per la dimensione resa, senza regole per ogni
  breakpoint. Scala calma (niente display da poster):
  `text-screen-title` (30px) / `text-screen-title-lg` (40px) per il titolo schermata,
  `text-row-title` (20px) per il titolo di una riga, `text-card-title` (15px) per il
  titolo card, 14px per corpo e sottotitoli.
- **Courier Prime** (`font-mono`) — **solo dati catalogo reali** (anno, etichetta,
  numero di catalogo, formato). Sentence case o maiuscolo leggero (`tracking-meta`
  = .08em), mai il tracking pesante di prima. Mai come stile decorativo per
  etichette generiche.

## Regole di composizione

1. **La copertina è la card.** Immagine quadrata a raggio pieno che occupa la parte
   dominante; sotto, solo titolo (`text-card-title`) ed eventuale sottotitolo di una
   riga. Tap → overlay di dettaglio (`ft:open-album`).
2. **Righe orizzontali, non griglie infinite.** Home e Scopri sono "scaffali":
   `CardRow` + `.row-scroll` con snap, scrollbar nascosta. Le griglie a più colonne
   restano ai risultati di ricerca e alla Libreria.
3. **Allineamento a sinistra.** Titoli, righe, liste. Centrato solo negli stati
   vuoti e d'errore.
4. **Dimensioni card diverse per contesto** (featured `w-44`, tile genere `w-52`,
   risultati in griglia) — non un unico kit di card identiche.
5. **Motion: o è risposta, o è attesa.** Un solo momento non innescato — l'ingresso
   scaglionato delle righe della Home (`.stagger`). Tutto il resto risponde a qualcosa:
   - **navigazione** → slide direzionale del contenuto (`ft-slide-in` / `ft-slide-out`
     su `::view-transition-*(main-content)`). Il verso non è nei keyframes ma in due
     variabili CSS scritte prima dello swap: avanti/più a fondo entra da destra,
     indietro da sinistra. Il dettaglio album entra da destra su mobile
     (`detail-in-x`) e sale su desktop (`detail-in`), dov'è un pannello centrato.
   - **attesa** → skeleton con un passaggio di luce lento (`ft-shimmer`: sweep per il
     60% del ciclo, poi pausa; sfasato di card in card con `--sk-delay`). Mai uno
     spinner, mai un blocco vuoto. Lo skeleton ha la **forma dell'elemento che
     sostituisce** — stesse proporzioni, stesso raggio, stessa superficie — e il suo
     colore vive nella palette: `paper-deep` con luce `paper-card` sulla carta,
     `.skeleton-on-blue` dentro il pannello "note di copertina".
   - **hover/tap, apertura pannelli** → sempre benvenuto.

   Tutto resta rapido (entrata 300ms, uscita 150ms) e rispetta `prefers-reduced-motion`
   — blocco unico in fondo a `global.css`, che spegne a parte anche gli pseudo-elementi
   `::view-transition-*` (il selettore `*` non li raggiunge).
6. **Copy**: niente eyebrow ALL-CAPS, niente meta unite da "·" come decorazione,
   niente "→" appeso ai bottoni, niente marcatori 01/02/03 per scelte parallele.
   I bottoni dicono l'azione ("Salva nei preferiti", "Ascolta su Spotify").

## La striscia "Sorprendimi"

È **l'unico** punto dove sopravvive il linguaggio "a sorpresa": nastro diagonale
(`bg-surprise-tape`), fascetta ruotata "a sorpresa", colore acceso. Vive nello stato
idle di `/scopri`. Non replicare quel trattamento altrove.

## L'evento /scopri

`/scopri` è un evento a schermo intero, non una pagina come le altre — ma **il tema non
cambia**: stessa carta, stessa palette, stessa grana leggera del resto del sito. A
distinguerlo sono altre tre cose, non il colore: occupa tutto lo schermo senza chrome di
navigazione, ci si entra con una transizione sua, e si chiude come un modale (X in alto a
sinistra, swipe verso il basso, Esc).

Attesa risultati: `VinylLoader` (il disco gira a 33⅓, il braccio scende dal suo appoggio
sul primo solco e poi deriva pianissimo verso il centro), non uno skeleton — unica attesa
figurativa del sito, vedi CLAUDE.md.

Risultati: tre `ScopriResultCard` **della stessa dimensione**, in riga da `sm` in su, una
sotto l'altra su mobile. Nessuna card "principale" più grande delle altre: sono tre
proposte pari, e il confronto fra tre copertine uguali è il punto della schermata. Anno e
genere sono una riga `font-mono` sotto la copertina, mai stampati sopra l'immagine.

Transizione di apertura/chiusura: `main` dedicato (`transition:name="scopri-stage"`),
keyframes propri (`ft-scopri-rise`/`-fall`) — una copertina che si sfila verticalmente
dalla custodia, non la slide orizzontale generica delle altre pagine. La pagina che resta
sotto non scivola: sta ferma e si attenua appena (è la custodia).

## Navigazione

- **Mobile** (`< lg`): bottom nav fissa a 3 voci (Home, Scopri, Libreria — non 4: il
  Profilo si apre dall'avatar, non dalla nav), icone di linea `currentColor`, attivo =
  `accent-text`. La voce "Scopri" è sollevata: un disco `accent` da 42px che sfonda il
  bordo superiore della barra dentro un alone `paper-card` — non porta a una pagina di
  contenuto, avvia l'evento. **Sporge ~15px, non di più** (`--bottom-nav-raise`): deve
  leggersi come un'azione senza sembrare un pulsante appiccicato sopra la nav; se il
  rilievo cresce, il disco smette di appartenere alla barra. Top bar minima solo con
  logo + account. `env(safe-area-inset-bottom)` sempre.
- **Desktop** (`>= lg`): sidebar 232px sticky, stesse 3 voci (nessun disco in rilievo:
  in una colonna verticale non significherebbe niente), account in fondo.
- Sorgente unica: `src/data/nav.js` (`NAV_LINKS` + `isNavActive`), reso da
  `NavItems.astro`.

## Icone

Icone di linea inline (`<svg>` 24×24, `currentColor`) per la navigazione e i
controlli ridisegnati. Font Awesome resta caricato solo per le superfici non ancora
ridisegnate (modali Collezione) — non aggiungerne di nuovi usi.
