import { useState, useRef, useEffect } from "react";
import ScopriResultCard from "./ScopriResultCard";
import { REGOLA_VOCE } from "../../data/voce";

const GEMINI_MODEL = "gemini-3.5-flash-lite";

/** Stesso tetto della ricerca vera: la verifica Discogs può costare fino a
 *  quattro interrogazioni per album, e sono in parallelo ma non gratis.
 *  Senza `AbortController` un invio che non torna lascerebbe `sending` a true
 *  per sempre — è il difetto che ha bloccato il sito in produzione, vedi
 *  CLAUDE.md, "Ogni fetch del percorso di caricamento ha un timeout". */
const TIMEOUT_MS = 28000;

/** Quanti scambi rimandare al modello per dare continuità ("e di quello
 *  prima?"). Sei messaggi = tre domande e tre risposte: abbastanza da reggere
 *  un filo di discorso, poco abbastanza da non gonfiare ogni richiesta. */
const MEMORIA_TURNI = 6;

const SYSTEM = `Sei l'assistente musicale di FUORITRACCIA, un sito di scoperta di ALBUM (mai singoli).
Rispondi SOLO di musica: artisti, album, generi, scene, etichette, storia della musica.
Se ti chiedono altro, dillo in una riga e riporta il discorso sulla musica.
Parli italiano, con il "noi" di una redazione, non da assistente.

Rispondi SEMPRE con questo JSON e nient'altro:
{"risposta": "<il tuo testo>", "albums": [{"artist": "...", "title": "...", "genre": "...", "year": "...", "description": "..."}]}

Regole sugli album, da rispettare alla lettera:
- ogni disco che vuoi CONSIGLIARE va in "albums", MAI elencato dentro "risposta";
- in "risposta" spieghi il perché e il contesto, senza fare elenchi di titoli:
  quei titoli vengono verificati uno per uno e quelli che non esistono
  spariscono, quindi un elenco nel testo resterebbe a promettere dischi che
  l'utente non vede;
- al massimo 3 album per risposta, e SOLO se la domanda chiede o suggerisce
  un ascolto. A una domanda di pura storia o definizione, "albums" resta [];
- solo album realmente esistenti, con l'artista giusto e l'anno giusto;
- "description" è una riga sola sul perché quel disco sta lì.

${REGOLA_VOCE}`;

function estraiJson(raw) {
  const clean = String(raw || "").replace(/```json/gi, "").replace(/```/g, "").trim();
  try {
    const parsed = JSON.parse(clean);
    return {
      testo: typeof parsed.risposta === "string" ? parsed.risposta : "",
      albums: Array.isArray(parsed.albums) ? parsed.albums : [],
    };
  } catch {
    // Il modello ha risposto in prosa invece che in JSON: meglio mostrare
    // quello che ha detto che un errore. Niente album, quindi niente card:
    // la garanzia "mai un disco non verificato" non dipende da questo ramo.
    return { testo: clean, albums: [] };
  }
}

/**
 * SEZIONE 2 di /scopri — chat libera su temi musicali.
 *
 * La Sezione 1 (atmosfera → tre album → "Affina") non è toccata: questa vive
 * in un overlay sopra lo stage, quindi non ne cambia il layout, non rimonta
 * `ScopriApp` e non ne tocca lo stato.
 *
 * **La verifica Discogs qui è gratis, e va capito perché**: `api/gemini.js`
 * verifica gli album quando la risposta è JSON, `verifyAlbums` non è `false`
 * e c'è un array `albums` di primo livello. Filtra quell'array e ri-serializza
 * l'oggetto INTERO, quindi le altre chiavi — qui `risposta` — passano intatte.
 * È la stessa identica pipeline della Sezione 1, senza una riga di backend in
 * più e senza un gemello Netlify da allineare.
 *
 * Limite noto e accettato in questa prima versione: il filtro avviene sul
 * server, prima che il client veda la risposta, quindi da qui NON si distingue
 * "zero album perché non ne ha citati" da "zero perché li ha scartati tutti".
 * Chiuderlo vorrebbe dire far tornare alla function quanti ne ha buttati, cioè
 * toccare entrambe le copie e rifare `test:parity`. La mitigazione di adesso
 * sta nel prompt: i consigli vanno in `albums`, la prosa non fa elenchi.
 *
 * Non riusa `AlbumChatThread`: quello ha un album cablato nel prompt, risponde
 * in testo semplice e non verifica niente. Piegarlo a fare entrambe le cose
 * peggiorerebbe tutti e due. Condividono invece il linguaggio visivo
 * (`.chat-bubble-*` in `global.css`), che è la parte che deve restare uguale.
 */
export default function MusicChat({ open, onClose }) {
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const scrollRef = useRef(null);
  const inputRef = useRef(null);

  useEffect(() => {
    scrollRef.current?.scrollTo({
      top: scrollRef.current.scrollHeight,
      behavior: "smooth",
    });
  }, [messages, sending]);

  useEffect(() => {
    if (open) inputRef.current?.focus();
  }, [open]);

  async function invia(testo) {
    const msg = (testo ?? input).trim();
    if (!msg || sending) return;

    // La memoria va letta PRIMA di aggiungere il messaggio nuovo, o il
    // modello se lo ritroverebbe due volte: una nello storico e una come
    // domanda.
    const storico = messages
      .slice(-MEMORIA_TURNI)
      .map((m) => `${m.sender === "user" ? "Utente" : "Tu"}: ${m.text}`)
      .join("\n");

    setMessages((m) => [...m, { sender: "user", text: msg }]);
    setInput("");
    setSending(true);

    const prompt =
      (storico ? `Conversazione finora:\n${storico}\n\n` : "") +
      `Domanda dell'utente: "${msg}"`;

    const ctrl = new AbortController();
    const killer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
    try {
      const res = await fetch("/.netlify/functions/gemini", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: ctrl.signal,
        body: JSON.stringify({
          model: GEMINI_MODEL,
          // Assente = la function verifica su Discogs. È il punto di tutta la
          // Sezione 2: mai un album inventato.
          payload: {
            systemInstruction: { parts: [{ text: SYSTEM }] },
            contents: [{ parts: [{ text: prompt }] }],
            // Niente `temperature`: il default della function è 0.0, che per
            // domande fattuali su dischi reali è quello che serve.
            generationConfig: { responseMimeType: "application/json" },
          },
        }),
      });
      const data = await res.json();
      // Stesso trattamento della ricerca: un sovraccarico si dice, non si
      // maschera dietro un errore generico.
      if (data?.error?.motivo === "sovraccarico") {
        const e = new Error("sovraccarico");
        e.ftSovraccarico = true;
        throw e;
      }
      const raw = data?.candidates?.[0]?.content?.parts?.[0]?.text;
      if (!raw) throw new Error("Risposta vuota");
      const { testo: risposta, albums } = estraiJson(raw);
      setMessages((m) => [
        ...m,
        {
          sender: "ai",
          text: risposta || "Non ho trovato niente da dire su questo. Riprova a chiedermelo in un altro modo.",
          albums,
        },
      ]);
    } catch (err) {
      setMessages((m) => [
        ...m,
        {
          sender: "ai",
          text: err?.ftSovraccarico
            ? "In questo momento ci sono troppe richieste e il servizio non risponde. Non è colpa tua: riprova fra un minuto."
            : err?.name === "AbortError"
            ? "Ci sto mettendo troppo. Riprova fra un attimo."
            : "Non sono riuscito a rispondere. Controlla la connessione e riprova.",
        },
      ]);
    } finally {
      clearTimeout(killer);
      setSending(false);
    }
  }

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-[50] flex sm:items-center sm:justify-center">
      <div
        className="detail-backdrop absolute inset-0 bg-scrim/45"
        onClick={onClose}
        aria-hidden="true"
      />

      <div
        role="dialog"
        aria-modal="true"
        aria-label="Chiedi di musica a FUORITRACCIA"
        className="detail-panel relative w-full sm:max-w-2xl bg-paper sm:rounded h-[100dvh] sm:h-[80vh] flex flex-col"
      >
        {/* Intestazione: opaca e senza blur, come tutte le barre del sito. */}
        <div className="flex items-center gap-3 bg-paper px-4 py-3 shrink-0">
          <button
            onClick={onClose}
            aria-label="Chiudi"
            className="tap w-9 h-9 -ml-1 rounded-full flex items-center justify-center text-ink-muted hover:text-ink"
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" className="w-5 h-5" aria-hidden="true">
              <path d="M6 6l12 12M18 6L6 18" />
            </svg>
          </button>
          <div className="min-w-0">
            <p className="text-[16px] font-bold text-ink leading-tight">Chiedi di musica</p>
            <p className="text-[13px] text-ink-secondary leading-tight">
              Artisti, generi, scene, dischi verificati
            </p>
          </div>
        </div>

        <div ref={scrollRef} className="flex-1 min-h-0 overflow-y-auto px-4 pb-4 flex flex-col gap-3">
          {messages.length === 0 && !sending && (
            /* In alto, non centrato: centrandolo restava un buco di mezzo
               schermo sopra il testo, e le tre domande d'esempio finivano
               lontane dal punto in cui si guarda entrando. */
            <div className="pt-1 pb-6">
              <p className="text-[16px] leading-[1.6] text-ink-body max-w-prose">
                Chiedici di un artista, di un genere, di una scena o di un anno.
                Se la risposta porta a dei dischi, te li mostriamo qui sotto, e sono
                dischi che esistono davvero, verificati uno per uno.
              </p>
              <div className="mt-4 flex flex-col items-start gap-2">
                {[
                  "Cos'è il krautrock e da dove nasce?",
                  "Da dove comincio con i Talk Talk?",
                  "Tre dischi per capire il post-punk inglese",
                ].map((q) => (
                  <button
                    key={q}
                    type="button"
                    onClick={() => invia(q)}
                    className="tap text-left rounded-pill bg-paper-sunk text-ink text-[15px] px-4 py-2.5 transition hover:bg-paper-deep"
                  >
                    {q}
                  </button>
                ))}
              </div>
            </div>
          )}

          {messages.map((m, i) => (
            <div key={i} className="flex flex-col gap-2.5">
              <div
                className={`px-4 py-3 max-w-[88%] text-[16px] leading-[1.6] whitespace-pre-line ${
                  m.sender === "user" ? "chat-bubble-user" : "chat-bubble-ai"
                }`}
              >
                {m.text}
              </div>
              {/* Le card usano `ScopriResultCard` così com'è: è già il formato
                  compatto, e un tap apre l'overlay di dettaglio — che sta a
                  `z-[60]`, quindi si apre SOPRA questa chat e non sotto. */}
              {m.albums?.length > 0 && (
                <div className="flex flex-col gap-2.5">
                  {m.albums.map((a, j) => (
                    <ScopriResultCard key={`${a.artist}-${a.title}-${j}`} album={a} index={j} />
                  ))}
                </div>
              )}
            </div>
          ))}

          {sending && (
            <div className="px-4 py-3 chat-bubble-ai text-[16px] tracking-[0.3em]">…</div>
          )}
        </div>

        <div className="flex items-center gap-2 px-4 py-3 shrink-0 border-t border-rule-soft">
          <input
            ref={inputRef}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && invia()}
            placeholder="Scrivi una domanda sulla musica…"
            className="flex-1 min-w-0 rounded-pill bg-paper-sunk px-4 py-2.5 text-ink placeholder:text-ink-muted focus:outline-none"
          />
          <button
            onClick={() => invia()}
            disabled={sending || !input.trim()}
            className="tap rounded-full bg-accent hover:bg-accent-hover text-accent-ink w-10 h-10 flex items-center justify-center shrink-0 disabled:opacity-50"
            aria-label="Invia"
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className="w-[18px] h-[18px]" aria-hidden="true">
              <path d="M12 19V5M5 12l7-7 7 7" />
            </svg>
          </button>
        </div>
      </div>
    </div>
  );
}
