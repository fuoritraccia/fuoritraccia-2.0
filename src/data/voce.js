/**
 * La voce di FUORITRACCIA nei testi generati dal modello.
 *
 * Perché esiste questo file: gran parte della prosa che si legge sul sito —
 * le descrizioni sotto ogni album, il pannello "note di copertina", le
 * risposte della chat — non la scrive il codice, la scrive Gemini. Correggere
 * il copy statico e lasciare i prompt com'erano avrebbe sistemato le poche
 * frasi nostre e nessuna di quelle che l'utente legge davvero.
 *
 * La regola, per ora una sola, è **il trattino lungo**. Non è una questione di
 * gusto tipografico: l'inciso fra lineette è la punteggiatura più riconoscibile
 * dei testi scritti da un'IA, e basta a far suonare artificiale una frase per
 * il resto giusta. FUORITRACCIA deve leggersi come qualcuno che di dischi ne
 * capisce, non come un assistente. Le alternative ci sono già tutte: una
 * virgola, i due punti, o due frasi invece di una.
 *
 * Va aggiunta a **ogni** prompt che produce testo destinato allo schermo. Oggi
 * sono quattro: le descrizioni degli album e il pannello IA, la chat sul
 * singolo disco e la chat libera della Sezione 2. Chi ne aggiunge un quinto la
 * aggiunga lì, o quella superficie tornerà a parlare come le altre non parlano
 * più.
 */
export const REGOLA_VOCE = `Come si scrive su FUORITRACCIA: non usare MAI il trattino lungo (— o –), né per un inciso né per introdurre una precisazione. Al suo posto una virgola, i due punti, oppure due frasi separate.`;

/*
 * NOTA (2026-09-23): qui c'era anche "Niente elenchi puntati e niente markdown",
 * ed è stata tolta. Due motivi:
 * - è ridondante: `AlbumInfoPanel` lo chiede già per conto suo, nel suo prompt;
 * - è rischiosa dove serve meno: questa regola viene agganciata anche al prompt
 *   della ricerca, che chiede un JSON fatto di ARRAY con
 *   `responseMimeType: "application/json"`. "Niente elenchi" dentro una richiesta
 *   il cui formato È un elenco è un'istruzione che contraddice il formato.
 * La regola deve fare una cosa sola: il trattino. Tutto il resto lo dice il
 * prompt che la ospita, che conosce il proprio formato.
 */
