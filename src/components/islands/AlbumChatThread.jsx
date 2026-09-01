import { useState, useRef, useEffect } from "react";

const GEMINI_MODEL = "gemini-3.5-flash-lite";

const VARIANTS = {
  inline: {
    root: "flex flex-col gap-3",
    scroll: "overflow-y-auto flex flex-col gap-2.5 max-h-60 pr-1 empty:hidden",
    inputWrap: "flex items-center gap-2",
    placeholder: "Chiedi qualcosa su questo disco…",
  },
  modal: {
    root: "flex-1 min-h-0 flex flex-col",
    scroll: "flex-1 min-h-0 overflow-y-auto flex flex-col gap-2.5 p-4",
    inputWrap: "flex items-center gap-2 p-3 border-t border-white/10",
    placeholder: "Scrivi un messaggio...",
  },
};

/**
 * Motore di chat riutilizzabile sull'IA di FUORITRACCIA a proposito di un
 * singolo album. Usato sia dal pannello "i" delle card di /scopri
 * (variant="inline") sia dalla modale AlbumChat (variant="modal").
 */
export default function AlbumChatThread({ album, greeting, variant = "inline" }) {
  const v = VARIANTS[variant] || VARIANTS.inline;
  // Nessun messaggio automatico: la chat parte vuota, a meno che chi la usa
  // non passi esplicitamente un messaggio di benvenuto (es. la modale).
  const [messages, setMessages] = useState(
    greeting ? [{ sender: "ai", text: greeting }] : []
  );
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const scrollRef = useRef(null);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" });
  }, [messages]);

  async function sendMessage() {
    const msg = input.trim();
    if (!msg || sending) return;
    setMessages((m) => [...m, { sender: "user", text: msg }]);
    setInput("");
    setSending(true);

    const prompt = `Sei l'assistente IA esperto di musica di FUORITRACCIA. Rispondi in lingua italiana riguardante l'album/EP "${album.title}" di "${album.artist}".
Domanda utente: "${msg}"
Rispondi in modo conciso e utile (massimo 2-3 frasi).`;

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
      const text = data?.candidates?.[0]?.content?.parts?.[0]?.text;
      setMessages((m) => [
        ...m,
        { sender: "ai", text: text || "Scusa, non sono riuscito a elaborare la risposta. Riprova." },
      ]);
    } catch {
      setMessages((m) => [...m, { sender: "ai", text: "Errore di connessione con l'IA." }]);
    } finally {
      setSending(false);
    }
  }

  return (
    <div className={v.root}>
      <div ref={scrollRef} className={v.scroll}>
        {messages.map((m, i) => (
          <div
            key={i}
            className={`px-4 py-2.5 max-w-[85%] text-sm shadow-sm leading-relaxed ${
              m.sender === "user" ? "chat-bubble-user" : "chat-bubble-ai"
            }`}
          >
            {m.text}
          </div>
        ))}
        {sending && (
          <div className="px-4 py-2.5 chat-bubble-ai text-sm">
            <i className="fa-solid fa-ellipsis fa-fade"></i>
          </div>
        )}
      </div>

      <div className={v.inputWrap}>
        <input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && sendMessage()}
          placeholder={v.placeholder}
          className="flex-1 bg-white/5 border border-white/10 rounded-xl px-4 py-2.5 text-sm focus:outline-none focus:border-accent"
        />
        <button
          onClick={sendMessage}
          disabled={sending}
          className="tap bg-accent hover:bg-accent-hover text-ink w-10 h-10 rounded-xl flex items-center justify-center shrink-0 disabled:opacity-50"
          aria-label="Invia"
        >
          <i className="fa-solid fa-paper-plane text-sm"></i>
        </button>
      </div>
    </div>
  );
}
