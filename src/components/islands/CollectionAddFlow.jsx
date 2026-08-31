import { useEffect, useRef, useState } from "react";
import { emptyItem, toItemPayload, createItem } from "../../lib/collection";
import { searchDiscogs, getDiscogsRelease, releaseToForm, splitArtistTitle } from "../../lib/discogs";
import CollectionFields from "./CollectionFields";

export default function CollectionAddFlow({ onClose, onSaved }) {
  const [step, setStep] = useState("search"); // search | form
  const [q, setQ] = useState("");
  const [searching, setSearching] = useState(false);
  const [results, setResults] = useState(null); // null = nessuna ricerca fatta
  const [searchError, setSearchError] = useState("");
  const [loadingRelease, setLoadingRelease] = useState(false);

  const [f, setF] = useState(emptyItem);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState("");

  const reqRef = useRef(0);

  async function doSearch(term) {
    const t = term.trim();
    if (t.length < 3) return;
    const id = ++reqRef.current;
    setSearching(true);
    setSearchError("");
    try {
      const r = await searchDiscogs(t);
      if (id === reqRef.current) setResults(r);
    } catch (err) {
      if (id === reqRef.current) {
        setResults([]);
        setSearchError(err.message || "Ricerca non riuscita.");
      }
    } finally {
      if (id === reqRef.current) setSearching(false);
    }
  }

  // Ricerca debounced
  useEffect(() => {
    const t = q.trim();
    if (t.length < 3) {
      setResults(null);
      setSearchError("");
      return;
    }
    const timer = setTimeout(() => doSearch(t), 600);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q]);

  async function selectRelease(hit) {
    setLoadingRelease(true);
    setSearchError("");
    const id = ++reqRef.current;
    try {
      const release = await getDiscogsRelease(hit.id);
      if (id !== reqRef.current) return;
      setF({ ...emptyItem(), ...releaseToForm(release) });
      setStep("form");
    } catch (err) {
      if (id === reqRef.current) setSearchError(err.message || "Non riesco a caricare questa edizione.");
    } finally {
      if (id === reqRef.current) setLoadingRelease(false);
    }
  }

  function enterManual() {
    const guess = splitArtistTitle(q);
    setF({
      ...emptyItem(),
      title: guess.title || q.trim(),
      artist: guess.artist || "",
    });
    setStep("form");
  }

  function set(k, v) {
    setF((prev) => ({ ...prev, [k]: v }));
  }

  async function save(e) {
    e.preventDefault();
    if (!f.title.trim() || !f.artist.trim()) {
      setFormError("Titolo e artista sono obbligatori.");
      return;
    }
    setSaving(true);
    setFormError("");
    try {
      const saved = await createItem(toItemPayload(f));
      onSaved?.(saved, false);
      onClose?.();
    } catch (err) {
      setFormError(err.message || "Salvataggio non riuscito.");
      setSaving(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center bg-black/60 backdrop-blur-sm px-0 sm:px-4"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="glass w-full sm:max-w-lg sm:rounded-2xl rounded-t-2xl flex flex-col max-h-[92vh]"
      >
        <div className="flex items-center justify-between p-4 border-b border-white/10">
          <h2 className="font-bold">
            {step === "search" ? "Aggiungi disco" : "Completa i dati"}
          </h2>
          <button onClick={onClose} aria-label="Chiudi" className="p-2 text-zinc-400 hover:text-zinc-100">
            <i className="fa-solid fa-xmark"></i>
          </button>
        </div>

        {/* STEP 1 — ricerca Discogs */}
        {step === "search" && (
          <>
            <div className="p-4 border-b border-white/10">
              <div className="relative">
                <i className="fa-solid fa-magnifying-glass absolute left-3.5 top-1/2 -translate-y-1/2 text-zinc-500 text-xs"></i>
                <input
                  autoFocus
                  value={q}
                  onChange={(e) => setQ(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && doSearch(q)}
                  placeholder="Titolo e/o artista…"
                  className="w-full bg-white/5 border border-white/10 rounded-lg pl-9 pr-3 py-2.5 text-sm focus:outline-none focus:border-accent"
                />
              </div>
              <p className="text-[11px] text-zinc-500 mt-2">
                Cerchiamo l'edizione su Discogs. Poi scegli quella giusta e compili le tue note.
              </p>
            </div>

            <div className="flex-1 overflow-y-auto p-4 min-h-[8rem]">
              {searching && (
                <p className="text-sm text-zinc-400">
                  <i className="fa-solid fa-record-vinyl fa-spin mr-2"></i> Cerco su Discogs…
                </p>
              )}

              {searchError && !searching && <p className="text-sm text-red-400">{searchError}</p>}

              {!searching && results && results.length === 0 && !searchError && (
                <p className="text-sm text-zinc-400">Nessuna edizione trovata su Discogs per "{q.trim()}".</p>
              )}

              {!searching && results && results.length > 0 && (
                <ul className="flex flex-col gap-2">
                  {results.map((hit, i) => (
                    <li key={hit.id} className="ft-rise" style={{ animationDelay: `${Math.min(i, 8) * 40}ms` }}>
                      <button
                        onClick={() => selectRelease(hit)}
                        disabled={loadingRelease}
                        className="w-full text-left flex gap-3 p-2.5 rounded-xl border border-white/8 bg-white/[0.03] hover:border-accent/30 hover:bg-accent/5 transition disabled:opacity-50"
                      >
                        <div className="w-14 h-14 rounded-lg bg-white/5 border border-white/10 shrink-0 overflow-hidden flex items-center justify-center">
                          {hit.thumb ? (
                            <img src={hit.thumb} alt="" className="w-full h-full object-cover" loading="lazy" />
                          ) : (
                            <i className="fa-solid fa-compact-disc text-zinc-600"></i>
                          )}
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-semibold leading-snug line-clamp-2">{hit.title}</p>
                          <p className="text-[11px] font-mono text-zinc-500 mt-1">
                            {[hit.year, hit.format, hit.country].filter(Boolean).join(" · ")}
                          </p>
                          {(hit.label || hit.catno) && (
                            <p className="text-[11px] text-zinc-500 truncate">
                              {[hit.label, hit.catno].filter(Boolean).join(" — ")}
                            </p>
                          )}
                        </div>
                      </button>
                    </li>
                  ))}
                </ul>
              )}

              {loadingRelease && (
                <p className="text-sm text-zinc-400 mt-3">
                  <i className="fa-solid fa-record-vinyl fa-spin mr-2"></i> Carico l'edizione…
                </p>
              )}
            </div>

            <div className="p-4 border-t border-white/10 flex items-center justify-between gap-2">
              <button onClick={onClose} className="px-3 py-2.5 rounded-lg text-sm text-zinc-400 hover:text-zinc-100">
                Annulla
              </button>
              <button
                onClick={enterManual}
                className="text-sm font-medium bg-white/5 border border-white/10 hover:border-accent/30 hover:text-accent rounded-lg px-4 py-2.5 transition"
              >
                {results && results.length > 0 ? "Nessuno di questi — a mano" : "Inserisci a mano"}
              </button>
            </div>
          </>
        )}

        {/* STEP 2 — form precompilato */}
        {step === "form" && (
          <form onSubmit={save} className="flex flex-col min-h-0 flex-1">
            <div className="flex-1 overflow-y-auto p-4">
              {f.cover_url && (
                <div className="flex items-center gap-3 mb-4 ft-rise">
                  <img src={f.cover_url} alt="" className="w-16 h-16 rounded-lg object-cover border border-white/10" />
                  <div className="min-w-0">
                    <p className="text-sm font-bold truncate">{f.title || "—"}</p>
                    <p className="text-sm text-accent truncate">{f.artist || "—"}</p>
                  </div>
                </div>
              )}
              <CollectionFields f={f} set={set} />
              {formError && <p className="text-sm text-red-400 mt-3">{formError}</p>}
            </div>

            <div className="p-4 border-t border-white/10 flex justify-between gap-2">
              <button
                type="button"
                onClick={() => setStep("search")}
                className="px-3 py-2.5 rounded-lg text-sm text-zinc-400 hover:text-zinc-100"
              >
                <i className="fa-solid fa-arrow-left text-xs mr-1.5"></i> Indietro
              </button>
              <button
                type="submit"
                disabled={saving}
                className="bg-accent hover:bg-accent-hover text-ink font-semibold text-sm px-5 py-2.5 rounded-lg transition disabled:opacity-50"
              >
                {saving ? "Salvataggio…" : "Aggiungi alla collezione"}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
