# brand/ — sorgenti del marchio

Qui stanno i file da cui si **generano** le icone, non quelli che il sito serve.

**Perché non in `public/`:** tutto ciò che sta in `public/` viene pubblicato così
com'è. Un master da 1024px lì dentro sarebbe scaricabile da chiunque e finirebbe
nel deploy senza che nessuna pagina lo usi mai — peso in più e un file interno
esposto. Questa cartella invece resta nel repository e basta.

## Contenuto

- `master-1024.png` — il disco con monogramma FT a 1024px, sorgente delle misure
  servite.

## Cosa genera, e dove finisce

Le misure vere stanno in `public/`, alla radice: è lì che i browser e iOS le
cercano da soli (`/favicon.ico`, `/apple-touch-icon.png`) anche senza un tag che
le dichiari, e spostarle in una sottocartella romperebbe quel recupero
automatico.

| file in `public/` | misura | a cosa serve |
|---|---|---|
| `favicon.ico` | — | browser vecchi e richiesta automatica alla radice |
| `favicon-16.png` | 16×16 | scheda del browser (senza, si usa il 32 rimpicciolito e il monogramma diventa una macchia) |
| `favicon-32.png` | 32×32 | scheda e segnalibri |
| `apple-touch-icon.png` | 180×180 | "Aggiungi alla schermata Home" su iOS |
| `icon-192.png` | 192×192 | icona del manifest PWA |
| `icon-512.png` | 512×512 | icona del manifest PWA |
| `mark-transparent-512.png` | 512×512 | il solo disco, senza fondo quadrato, per usi dentro l'app |
| `mark-transparent-1024.png` | 1024×1024 | idem, per superfici grandi |

Dichiarate nel `<head>` di `src/layouts/BaseLayout.astro` le prime quattro.

**Le altre quattro non le usa ancora nessuno**, ed è voluto, non una svista:
`icon-192`/`icon-512` servono a un `manifest.json` che **non esiste** (il sito
non è una PWA), e i due `mark-transparent` allo slot del marchio nella
schermata di benvenuto (`WelcomeSplash.astro`, `.ft-splash-mark`), che è ancora
vuoto. Se una delle due cose non si farà, quei file vanno via di conseguenza.
