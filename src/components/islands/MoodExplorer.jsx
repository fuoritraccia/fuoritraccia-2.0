import { useCallback, useEffect, useRef, useState } from "react";
import { ATMOSPHERES } from "../../data/atmospheres";
import { GENRE_FAMILIES } from "../../data/genre-families";
import { DEPTHS, DECADES, discoverAlbums, fameLabel } from "../../lib/catalog";
import { findEntry } from "../../lib/collection";
import { useLibrary } from "../../hooks/useLibrary";
import MediaCard from "./MediaCard";
import SaveButton from "./SaveButton";

const PAGE = 24;
const STEPS = ["Atmosfera", "Genere", "Profondità"]; // poi: risultati (step 3)

function Skeleton() {
  return (
    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-x-4 gap-y-6" aria-busy="true" aria-label="Cerco gli album">
      {Array.from({ length: 8 }).map((_, i) => (
        <div key={i} style={{ "--sk-delay": `${(i % 4) * 0.14}s` }}>
          <div className="skeleton aspect-square w-full rounded" />
          <div className="skeleton h-3.5 w-3/4 rounded-pill mt-2.5" />
          <div className="skeleton h-3 w-1/2 rounded-pill mt-2" />
        </div>
      ))}
    </div>
  );
}

/**
 * Esplora: tre scelte, tutte saltabili (atmosfera → genere → profondità), poi i dischi.
 * In alto, nei risultati, ogni scelta si può cambiare al volo. Sui dischi c'è un solo
 * pulsante: "Aggiungi ai salvati". Nessuna IA: la ricerca è sul catalogo.
 */
export default function MoodExplorer() {
  useLibrary(); // si riaggiorna quando salvi un disco
  const [step, setStep] = useState(0); // 0..2 = scelte · 3 = risultati
  const [moods, setMoods] = useState([]);
  const [match, setMatch] = useState("all");
  const [families, setFamilies] = useState([]);
  const [depth, setDepth] = useState(0);
  const [decade, setDecade] = useState("");
  const [seed, setSeed] = useState(null);
  const [hideSaved, setHideSaved] = useState(true); // nasconde i dischi già nel catalogo
  const [albums, setAlbums] = useState([]);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(false);
  const [error, setError] = useState("");
  const token = useRef(0);

  const run = useCallback(async (append, offset = 0) => {
    const t = ++token.current;
    append ? setLoadingMore(true) : setLoading(true);
    setError("");
    try {
      const rows = await discoverAlbums({
        moods, families, match, depth, seed, decade: decade ? Number(decade) : null, limit: PAGE, offset,
        excludeSaved: hideSaved,
        // con un genere già scelto, un segnale di mood più debole è comunque significativo
        minScore: families.length ? 35 : 50,
      });
      if (t !== token.current) return;
      setAlbums((prev) => (append ? [...prev, ...rows] : rows));
      setHasMore(rows.length === PAGE);
    } catch (err) {
      if (t !== token.current) return;
      setError(err?.message || "Ricerca non riuscita. Riprova tra poco.");
      if (!append) setAlbums([]);
    } finally {
      if (t === token.current) { setLoading(false); setLoadingMore(false); }
    }
  }, [moods, families, match, depth, seed, decade, hideSaved]);

  // I risultati si caricano solo quando si è sulla schermata finale; ogni cambio riparte da capo.
  useEffect(() => { if (step === 3) run(false, 0); }, [step, run]);

  const toggle = (setter) => (key) => setter((cur) => (cur.includes(key) ? cur.filter((k) => k !== key) : [...cur, key]));
  const toggleMood = toggle(setMoods);
  const toggleFamily = toggle(setFamilies);
  const next = () => setStep((s) => Math.min(3, s + 1));
  const back = () => setStep((s) => Math.max(0, s - 1));
  const restart = () => { setMoods([]); setFamilies([]); setDepth(0); setDecade(""); setSeed(null); setStep(0); };

  const seg = (on) =>
    `tap rounded-pill px-3.5 py-1.5 text-[13px] font-semibold transition ${
      on ? "bg-accent text-accent-ink" : "bg-paper-sunk text-ink-muted hover:text-ink"
    }`;
  const primary = "tap rounded-pill bg-accent text-accent-ink text-[14px] font-semibold px-6 py-2.5 transition hover:bg-accent-hover";
  const ghost = "tap rounded-pill text-[14px] font-semibold px-5 py-2.5 text-ink-muted hover:text-ink transition";

  // ----- Risultati -----
  if (step === 3) {
    // I dischi salvati mentre guardi restano a schermo, ma il server li esclude dalla ricerca successiva:
    // per non saltarne nessuno, "Mostrane altri" parte da quanti NON salvati ho già mostrato.
    const savedNow = hideSaved ? albums.filter((a) => findEntry(a.artist, a.title)).length : 0;
    const moodLabels = moods.map((k) => ATMOSPHERES.find((a) => a.key === k)?.label).filter(Boolean);
    const familyLabels = families.map((k) => GENRE_FAMILIES.find((f) => f.key === k)?.label).filter(Boolean);
    const shuffled = seed !== null;
    const summary = [
      { text: moodLabels.length ? moodLabels.join(" + ") : "Ogni atmosfera", go: 0 },
      { text: familyLabels.length ? familyLabels.join(", ") : "Ogni genere", go: 1 },
      { text: DEPTHS.find((d) => d.id === depth)?.label, go: 2 },
    ];
    return (
      <div className="flex flex-col gap-5">
        <div>
          <h1 className="text-screen-title sm:text-screen-title-lg text-ink">Ecco cosa ho trovato</h1>
          <div className="flex flex-wrap gap-2 mt-3" aria-label="Le tue scelte">
            {summary.map((s) => (
              <button key={s.go} type="button" onClick={() => setStep(s.go)} className={`${seg(true)} !text-[12.5px]`} title="Cambia questa scelta">
                {s.text} ✎
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {moods.length > 1 && (
            <>
              <button type="button" className={seg(match === "all")} onClick={() => setMatch("all")}>Mood tutti insieme</button>
              <button type="button" className={seg(match === "any")} onClick={() => setMatch("any")}>Almeno un mood</button>
            </>
          )}
          <select value={decade} onChange={(e) => setDecade(e.target.value)} aria-label="Decennio"
            className="rounded-pill bg-paper-sunk text-base px-3.5 py-1.5 focus:outline-none">
            <option value="">Tutti i decenni</option>
            {DECADES.map((d) => <option key={d} value={d}>Anni {d}</option>)}
          </select>
          <button type="button" className={seg(hideSaved)} onClick={() => setHideSaved((v) => !v)} aria-pressed={hideSaved}>
            Nascondi quelli che ho già
          </button>
          <button type="button" className={seg(!shuffled)} onClick={() => setSeed(null)}>Più ascoltati prima</button>
          <button type="button" className={seg(shuffled)} onClick={() => setSeed(Math.floor(Math.random() * 1_000_000_000))}>
            {shuffled ? "Mescola di nuovo" : "Sorprendimi"}
          </button>
          <button type="button" className={ghost} onClick={restart}>Ricomincia</button>
        </div>

        <section aria-live="polite">
          {error && <p className="text-sm text-accent-text mb-4">{error}</p>}
          {loading && <Skeleton />}
          {!loading && !error && albums.length === 0 && (
            <div className="rounded bg-paper-card px-6 py-10 text-center max-w-prose mx-auto">
              <p className="text-ink font-semibold">Nessun album con queste scelte</p>
              <p className="text-sm text-ink-muted mt-1.5">Prova una profondità diversa, togli il decennio o un genere.</p>
            </div>
          )}
          {!loading && albums.length > 0 && (
            <>
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-x-4 gap-y-6">
                {albums.map((a, i) => (
                  <div key={a.id}>
                    <MediaCard
                      album={{ id: a.id, artist: a.artist, title: a.title, genre: "" }}
                      coverIndex={i}
                      coverUrl={a.coverUrl}
                      meta={[a.year, fameLabel(a.popPct)].filter(Boolean).join(" · ")}
                    />
                    <div className="mt-2">
                      <SaveButton album={{ artist: a.artist, title: a.title, year: a.year, coverUrl: a.coverUrl }} />
                    </div>
                  </div>
                ))}
              </div>
              {hasMore && (
                <div className="flex justify-center mt-8">
                  <button type="button" onClick={() => run(true, albums.length - savedNow)} disabled={loadingMore}
                    className="tap rounded-pill bg-paper-sunk text-ink text-[14px] font-semibold px-6 py-2.5 hover:bg-paper-card disabled:opacity-60">
                    {loadingMore ? "Carico…" : "Mostrane altri"}
                  </button>
                </div>
              )}
            </>
          )}
        </section>
      </div>
    );
  }

  // ----- Le tre scelte, una per schermata -----
  return (
    <div className="flex flex-col gap-6 min-h-[60vh]">
      <style>{`@keyframes ftStep{from{opacity:0;transform:translateY(10px)}to{opacity:1;transform:none}}
        @media (prefers-reduced-motion:no-preference){.ft-step{animation:ftStep .28s ease both}}`}</style>

      <div className="flex items-center justify-between gap-3">
        <p className="text-[12px] font-mono uppercase tracking-meta text-ink-muted">
          {step + 1} di {STEPS.length} · {STEPS[step]}
        </p>
        <div className="flex gap-1.5" aria-hidden="true">
          {STEPS.map((_, i) => (
            <span key={i} className={`h-1.5 w-6 rounded-pill ${i <= step ? "bg-accent" : "bg-paper-sunk"}`} />
          ))}
        </div>
      </div>

      <div key={step} className="ft-step flex flex-col gap-5">
        {step === 0 && (
          <>
            <div>
              <h1 className="text-screen-title sm:text-screen-title-lg text-ink">Che atmosfera cerchi?</h1>
              <p className="text-sm text-ink-muted mt-1">Scegline una o più, oppure salta.</p>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {ATMOSPHERES.map((a) => {
                const on = moods.includes(a.key);
                return (
                  <button key={a.key} type="button" onClick={() => toggleMood(a.key)} aria-pressed={on}
                    className={`card card-interactive relative overflow-hidden flex flex-col justify-between text-left ${a.bgClass} ft-carta-tinta text-accent-ink p-3.5 h-28 transition ${
                      on ? "outline outline-2 -outline-offset-2 outline-accent-ink/80" : moods.length ? "opacity-60" : ""
                    }`}>
                    <span className="block text-[15px] font-bold leading-[1.15] line-clamp-2">{a.label}</span>
                    <span className="text-[11.5px] leading-[1.25] text-accent-ink/85 line-clamp-2">{a.gloss}</span>
                  </button>
                );
              })}
            </div>
            {moods.length > 1 && (
              <div className="flex items-center gap-2" role="group" aria-label="Combinazione">
                <button type="button" className={seg(match === "all")} onClick={() => setMatch("all")}>Tutte insieme</button>
                <button type="button" className={seg(match === "any")} onClick={() => setMatch("any")}>Almeno una</button>
              </div>
            )}
          </>
        )}

        {step === 1 && (
          <>
            <div>
              <h1 className="text-screen-title sm:text-screen-title-lg text-ink">Che genere?</h1>
              <p className="text-sm text-ink-muted mt-1">Anche più di uno. Se non scegli niente, vale ogni genere.</p>
            </div>
            <div className="flex flex-wrap gap-2.5">
              {GENRE_FAMILIES.map((f) => (
                <button key={f.key} type="button" onClick={() => toggleFamily(f.key)} aria-pressed={families.includes(f.key)}
                  className={`${seg(families.includes(f.key))} !text-[14px] !px-4 !py-2`}>
                  {f.label}
                </button>
              ))}
            </div>
          </>
        )}

        {step === 2 && (
          <>
            <div>
              <h1 className="text-screen-title sm:text-screen-title-lg text-ink">Quanto in profondità?</h1>
              <p className="text-sm text-ink-muted mt-1">Dagli indispensabili alle chicche. Puoi cambiarlo dopo.</p>
            </div>
            <div className="flex flex-col gap-3" role="radiogroup" aria-label="Profondità">
              {DEPTHS.map((d) => (
                <button key={d.id} type="button" role="radio" aria-checked={depth === d.id} onClick={() => setDepth(d.id)}
                  className={`card card-interactive text-left p-4 transition ${
                    depth === d.id ? "bg-accent text-accent-ink" : "bg-paper-card text-ink"
                  }`}>
                  <span className="block text-[16px] font-bold">{d.label}</span>
                  <span className={`block text-[13px] mt-0.5 ${depth === d.id ? "text-accent-ink/85" : "text-ink-muted"}`}>{d.hint}</span>
                </button>
              ))}
            </div>
          </>
        )}
      </div>

      <div className="flex items-center justify-between gap-3 mt-auto pt-2">
        <button type="button" onClick={back} disabled={step === 0} className={`${ghost} disabled:opacity-30`}>Indietro</button>
        <div className="flex items-center gap-2">
          <button type="button" onClick={next} className={ghost}>Salta</button>
          <button type="button" onClick={next} className={primary}>{step === 2 ? "Mostra i dischi" : "Avanti"}</button>
        </div>
      </div>
    </div>
  );
}
