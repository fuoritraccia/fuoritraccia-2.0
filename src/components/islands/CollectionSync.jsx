import { useEffect, useRef, useState } from "react";
import { syncFromDiscogs } from "../../lib/collection";

/**
 * Modale di sincronizzazione dalla collezione pubblica Discogs.
 * Parte subito all'apertura; barra di progresso + report finale.
 */
export default function CollectionSync({ username, onClose, onDone }) {
  const [phase, setPhase] = useState("running"); // running | done | error
  const [prog, setProg] = useState({ page: 0, pages: 1, added: 0, skipped: 0, failed: 0 });
  const [error, setError] = useState("");
  const startedRef = useRef(false);

  useEffect(() => {
    if (startedRef.current) return;
    startedRef.current = true;
    (async () => {
      try {
        const res = await syncFromDiscogs(username, { onProgress: setProg });
        setProg((p) => ({ ...p, ...res, page: p.pages }));
        setPhase("done");
        if (res.added > 0) onDone?.();
      } catch (err) {
        setError(err.message || "Sincronizzazione non riuscita.");
        setPhase("error");
      }
    })();
  }, [username, onDone]);

  const pct = prog.pages ? Math.round((prog.page / prog.pages) * 100) : 0;

  return (
    <div className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center bg-black/60 backdrop-blur-sm px-0 sm:px-4">
      <div className="glass w-full sm:max-w-md sm:rounded-2xl rounded-t-2xl p-6 flex flex-col gap-4">
        <div className="flex items-center justify-between">
          <h2 className="font-bold">Sincronizza da Discogs</h2>
          {phase !== "running" && (
            <button onClick={onClose} aria-label="Chiudi" className="tap p-1 -mr-1 text-zinc-400 hover:text-zinc-100">
              <i className="fa-solid fa-xmark"></i>
            </button>
          )}
        </div>

        {phase === "running" && (
          <>
            <p className="text-sm text-zinc-400">
              Leggo la collezione di <span className="text-zinc-200 font-medium">{username}</span>…
            </p>
            <div className="h-2 bg-white/5 rounded-full overflow-hidden">
              <div className="h-full bg-accent transition-all duration-300" style={{ width: `${Math.max(6, pct)}%` }}></div>
            </div>
            <p className="text-xs font-mono text-zinc-500">
              pagina {prog.page || 1}/{prog.pages} · {prog.added} aggiunti · {prog.skipped} già presenti
            </p>
          </>
        )}

        {phase === "done" && (
          <>
            <div className="grid grid-cols-3 gap-3 text-center">
              <div className="rounded-xl border border-emerald-500/25 bg-emerald-500/8 p-3">
                <p className="text-2xl font-extrabold text-emerald-400">{prog.added}</p>
                <p className="text-[11px] uppercase tracking-wider text-zinc-400">aggiunti</p>
              </div>
              <div className="rounded-xl border border-white/10 bg-white/4 p-3">
                <p className="text-2xl font-extrabold text-zinc-300">{prog.skipped}</p>
                <p className="text-[11px] uppercase tracking-wider text-zinc-400">già presenti</p>
              </div>
              <div className="rounded-xl border border-red-500/25 bg-red-500/8 p-3">
                <p className="text-2xl font-extrabold text-red-400">{prog.failed}</p>
                <p className="text-[11px] uppercase tracking-wider text-zinc-400">falliti</p>
              </div>
            </div>
            <p className="text-xs text-zinc-500">
              Le tue note personali (condizioni, prezzo, dove preso) sui dischi già in collezione non sono state toccate.
            </p>
            <button onClick={onClose} className="tap bg-accent hover:bg-accent-hover text-ink font-semibold text-sm px-5 py-2.5 rounded-lg transition self-end">
              Fatto
            </button>
          </>
        )}

        {phase === "error" && (
          <>
            <p className="text-sm text-red-400">{error}</p>
            <button onClick={onClose} className="tap px-4 py-2.5 rounded-lg text-sm text-zinc-400 hover:text-zinc-100 self-end">
              Chiudi
            </button>
          </>
        )}
      </div>
    </div>
  );
}
