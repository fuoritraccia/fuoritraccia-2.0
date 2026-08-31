import { useEffect, useRef, useState } from "react";
import AlbumChatThread from "./AlbumChatThread";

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
    const prompt = `Sei l'assistente musicale di FUORITRACCIA. Scrivi una descrizione approfondita e argomentata dell'album "${album.title}" di ${album.artist}${ctx ? ` (${ctx})` : ""}.
Copri in modo discorsivo: il contesto in cui nasce, lo stile e il sound che lo caratterizzano, e perché vale la pena ascoltarlo oggi.
Tono appassionato ma diretto e concreto, in italiano. Niente elenchi puntati, niente formattazione markdown (nessun asterisco o underscore). Massimo 2 paragrafi brevi (120-150 parole in totale).`;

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
    <div className="mt-4 pt-4 border-t border-zinc-800/40">
      <p className="text-[11px] font-mono font-semibold uppercase tracking-wider text-accent mb-2">
        <i className="fa-solid fa-circle-info mr-1.5"></i> Approfondimento
      </p>

      {loading && (
        <p className="text-sm text-zinc-400 py-2">
          <i className="fa-solid fa-record-vinyl fa-spin mr-2"></i> Sto raccogliendo il contesto…
        </p>
      )}

      {error && !loading && (
        <p className="text-sm text-red-400 py-2">
          {error}{" "}
          <button onClick={retry} className="underline hover:text-red-300">
            Riprova
          </button>
        </p>
      )}

      {text && (
        <div className="text-sm text-zinc-300 leading-relaxed space-y-2.5">
          {text.split(/\n{2,}/).map((p, i) => (
            <p key={i}>{p.trim()}</p>
          ))}
        </div>
      )}

      {(text || (error && !loading)) && (
        <div className="mt-4 pt-4 border-t border-zinc-800/40">
          <p className="text-[11px] font-mono font-semibold uppercase tracking-wider text-zinc-500 mb-3">
            <i className="fa-solid fa-comment-dots mr-1.5"></i> Chiedi all'IA di FUORITRACCIA
          </p>
          <AlbumChatThread
            album={album}
            greeting={`Sono qui per "${album.title}" di ${album.artist}. Chiedimi quello che vuoi su questo disco.`}
          />
        </div>
      )}
    </div>
  );
}
