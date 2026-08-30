import { useState, useRef, useEffect } from "react";

const GEMINI_MODEL = "gemini-3.5-flash-lite";

export default function AlbumChat({ album, onClose }) {
  const [messages, setMessages] = useState([
    { sender: "ai", text: `Ciao! Dimmi pure, di cosa vorresti parlare riguardo a "${album.title}" di ${album.artist}?` },
  ]);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const scrollRef = useRef(null);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight });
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
      setMessages((m) => [...m, { sender: "ai", text: text || "Scusa, non sono riuscito a elaborare la risposta. Riprova." }]);
    } catch {
      setMessages((m) => [...m, { sender: "ai", text: "Errore di connessione con l'IA." }]);
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 backdrop-blur-sm px-0 sm:px-4">
      <div className="glass w-full sm:max-w-md sm:rounded-2xl rounded-t-2xl flex flex-col max-h-[85vh]">
        <div className="flex items-center justify-between p-4 border-b border-white/10">
          <div>
            <p className="text-xs text-zinc-500 font-mono uppercase">{album.artist}</p>
            <p className="font-semibold">{album.title}</p>
          </div>
          <button onClick={onClose} className="p-2 text-zinc-400 hover:text-zinc-100" aria-label="Chiudi">
            <i className="fa-solid fa-xmark"></i>
          </button>
        </div>

        <div ref={scrollRef} className="flex-1 overflow-y-auto p-4 flex flex-col gap-2.5">
          {messages.map((m, i) => (
            <div key={i} className={`px-4 py-2.5 max-w-[85%] text-sm shadow-sm leading-relaxed ${m.sender === "user" ? "chat-bubble-user" : "chat-bubble-ai"}`}>
              {m.text}
            </div>
          ))}
          {sending && <div className="px-4 py-2.5 chat-bubble-ai text-sm"><i className="fa-solid fa-ellipsis fa-fade"></i></div>}
        </div>

        <div className="p-3 border-t border-white/10 flex items-center gap-2">
          <input
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && sendMessage()}
            placeholder="Scrivi un messaggio..."
            className="flex-1 bg-white/5 border border-white/10 rounded-xl px-4 py-2.5 text-sm focus:outline-none focus:border-accent"
          />
          <button onClick={sendMessage} className="bg-accent hover:bg-accent-hover text-ink w-10 h-10 rounded-xl flex items-center justify-center shrink-0" aria-label="Invia">
            <i className="fa-solid fa-paper-plane text-sm"></i>
          </button>
        </div>
      </div>
    </div>
  );
}
