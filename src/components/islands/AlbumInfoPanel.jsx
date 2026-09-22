import { useEffect, useRef, useState } from "react";
import AlbumChatThread from "./AlbumChatThread";
import { REGOLA_VOCE } from "../../data/voce";

const GEMINI_MODEL = "gemini-3.5-flash-lite";

// Il modello ogni tanto infila enfasi markdown: la togliamo per non mostrare
// asterischi/underscore a schermo.
function stripMarkdown(s) {
  return s
    .replace(/\*\*(.+?)\*\*/g, "$1")
    .replace(/\*(.+?)\*/g, "$1")
    .replace(/_(.+?)_/g, "$1")
    .replace(/^#{1,6}\s+/gm, "")
    .replace(/`([^`]+)`/g, "$1");
}

/**
 * Pannello "i" di una card di /scopri.
 * - descrizione estesa dell'album generata LAZY: una sola chiamata IA, al
 *   primo apri del pannello (non per tutte le card insieme)
 * - sotto, chat di follow-up sullo stesso album (AlbumChatThread)
 * Nessun link d'acquisto, nessun collegamento alla Collezione.
 */
export default function AlbumInfoPanel({ album, open }) {
  const [text, setText] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const startedRef = useRef(false);

  async function load() {
    setLoading(true);
    setError("");
    const ctx = [album.genre, album.year].filter(Boolean).join(", ");
    const prompt = `Sei l'assistente musicale di FUORITRACCIA. In 2-3 frasi (massimo ~55 parole), spiega cosa rende speciale l'album "${album.title}" di ${album.artist}${ctx ? ` (${ctx})` : ""}: il suo carattere e il suo sound, e perché vale la pena ascoltarlo.
Tono appassionato ma diretto, in italiano. Niente elenchi, niente formattazione markdown (nessun asterisco o underscore).

${REGOLA_VOCE}`;

    try {
      const res = await fetch("/.netlify/functions/gemini", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          model: GEMINI_MODEL,
          payload: { contents: [{ parts: [{ text: prompt }] }] },
        }),
      });
      const data = await res.json();
      const out = data?.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
      if (!out) throw new Error("Risposta vuota");
      setText(stripMarkdown(out));
    } catch {
      setError("Non sono riuscito a generare l'approfondimento adesso.");
    } finally {
      setLoading(false);
    }
  }

  // Lazy: la chiamata parte solo al primo apri del pannello
  useEffect(() => {
    if (!open || startedRef.current) return;
    startedRef.current = true;
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  function retry() {
    load();
  }

  return (
    <div>
      <p className="text-[15px] font-semibold text-blue-ink mb-3">Cosa rende speciale questo disco</p>

      {loading && (
        <div
          className="space-y-2.5 py-1"
          aria-live="polite"
          aria-busy="true"
          aria-label="Sto raccogliendo il contesto"
        >
          <div className="skeleton-on-blue h-3.5 w-full rounded-pill"></div>
          <div className="skeleton-on-blue h-3.5 w-[92%] rounded-pill" style={{ "--sk-delay": "0.12s" }}></div>
          <div className="skeleton-on-blue h-3.5 w-3/4 rounded-pill" style={{ "--sk-delay": "0.24s" }}></div>
        </div>
      )}

      {error && !loading && (
        <p className="text-sm text-blue-ink py-2">
          {error}{" "}
          <button onClick={retry} className="underline hover:text-mustard">
            Riprova
          </button>
        </p>
      )}

      {text && (
        <div className="text-[15px] sm:text-base text-blue-body leading-relaxed space-y-2.5 max-w-prose">
          {text.split(/\n{2,}/).map((p, i) => (
            <p key={i}>{p.trim()}</p>
          ))}
        </div>
      )}

      {(text || (error && !loading)) && (
        <div className="mt-5 pt-5 border-t border-rule-on-blue">
          <p className="text-[14px] font-semibold text-blue-ink mb-3">Chiedi a FUORITRACCIA</p>
          <AlbumChatThread album={album} />
        </div>
      )}
    </div>
  );
}
