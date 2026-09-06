import { useState, useEffect, useMemo } from "react";
import CardRow from "./CardRow";
import MediaCard from "./MediaCard";
import GenreTile, { toneForIndex } from "./GenreTile";
import { ATMOSPHERES, SURPRISE_PROMPT } from "../../data/atmospheres";
import { GENRES } from "../../data/genres";
import { getContext, pickFeatured } from "../../data/featured";

const TILE_W = "w-44 sm:w-52";
const ALBUM_W = "w-40 sm:w-44";

function moodHref(text) {
  return `/?mood=${encodeURIComponent(text)}`;
}

export default function ScopriApp() {
  const [query, setQuery] = useState("");
  const [ctx, setCtx] = useState(null);
  const [weather, setWeather] = useState(null);

  useEffect(() => {
    setCtx(getContext());
  }, []);

  // Meteo: solo se già concesso altrove, in silenzio.
  useEffect(() => {
    let stored = null;
    try {
      stored = window.localStorage.getItem("fuoritraccia_geo");
    } catch {
      /* noop */
    }
    if (stored !== "granted" || !("geolocation" in navigator)) return;
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = Math.round(pos.coords.latitude * 10) / 10;
        const lon = Math.round(pos.coords.longitude * 10) / 10;
        fetch("/.netlify/functions/weather", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ lat, lon }),
        })
          .then((r) => (r.ok ? r.json() : null))
          .then((d) => {
            if (d && d.tag) setWeather(d);
          })
          .catch(() => {});
      },
      () => {},
      { enableHighAccuracy: false, timeout: 8000, maximumAge: 30 * 60 * 1000 }
    );
  }, []);

  const forNow = useMemo(
    () => (ctx ? pickFeatured(ctx, 12, 0, weather) : []),
    [ctx, weather]
  );

  function submit() {
    const q = query.trim();
    if (q) window.location.href = moodHref(q);
  }

  return (
    <div className="max-w-content mx-auto px-5 sm:px-6 lg:px-10 pt-4 sm:pt-8">
      <h1 className="text-screen-title sm:text-screen-title-lg text-ink">Scopri</h1>
      <p className="text-[15px] text-ink-muted mt-1.5 max-w-prose">
        Parti da un'atmosfera, un genere o dal momento della giornata.
      </p>

      <div className="mt-5 flex items-center gap-2 rounded-pill bg-paper-sunk px-4 h-12 max-w-xl transition-shadow focus-within:shadow-[0_0_0_2px_rgba(36,28,21,0.22)]">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" className="w-[18px] h-[18px] text-ink-muted shrink-0" aria-hidden="true">
          <circle cx="11" cy="11" r="7" />
          <path d="m20 20-3.5-3.5" />
        </svg>
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && submit()}
          placeholder="Cerca un mood o un disco…"
          aria-label="Cerca musica"
          className="ft-searchfield flex-1 min-w-0 bg-transparent border-0 outline-none text-[15px] text-ink placeholder:text-ink-muted"
        />
        {query && (
          <button
            onClick={submit}
            className="tap shrink-0 rounded-pill bg-accent text-accent-ink text-[13px] font-semibold px-4 h-8"
          >
            Cerca
          </button>
        )}
      </div>

      {/* Striscia "Fidati della puntina" — unico pick casuale, unico collage superstite */}
      <a
        href={moodHref(SURPRISE_PROMPT)}
        className="tap group relative block mt-10 overflow-hidden rounded bg-genre-brick text-accent-ink"
      >
        <span
          aria-hidden="true"
          className="absolute -right-10 -top-6 w-40 h-40 rotate-12 bg-surprise-tape opacity-90"
        />
        <span
          aria-hidden="true"
          className="absolute right-6 top-4 rotate-6 bg-paper text-ink font-mono text-[10px] font-bold uppercase tracking-[0.18em] px-2.5 py-1"
        >
          a sorpresa
        </span>
        <span className="relative block px-6 py-7 sm:px-8 sm:py-9">
          <span className="block text-2xl sm:text-3xl font-extrabold [text-wrap:balance] max-w-[16ch]">
            Fidati della puntina
          </span>
          <span className="block text-[13px] text-accent-ink/80 mt-2 max-w-[42ch]">
            Un disco eclettico, fuori dagli schemi, che difficilmente avresti cercato da solo.
          </span>
        </span>
      </a>

      <CardRow title="Atmosfere">
        {ATMOSPHERES.map((a) => (
          <GenreTile
            key={a.key}
            href={moodHref(a.prompt)}
            label={a.label}
            sublabel={a.gloss}
            bgClass={a.bgClass}
            width={TILE_W}
          />
        ))}
      </CardRow>

      {forNow.length > 0 && (
        <CardRow title={ctx ? `Consigli per ${ctx.label.toLowerCase()}` : "Consigli per data e ora"}>
          {forNow.map((a, i) => (
            <MediaCard
              key={`${a.artist}-${a.title}`}
              album={{ ...a, description: a.blurb }}
              subtitle={a.artist}
              coverIndex={i}
              width={ALBUM_W}
            />
          ))}
        </CardRow>
      )}

      <CardRow title="Esplora per genere">
        {GENRES.map((g, i) => (
          <GenreTile
            key={g.slug}
            href={moodHref(g.mood)}
            label={g.name}
            sublabel={g.blurb}
            tone={toneForIndex(i)}
            width={TILE_W}
          />
        ))}
      </CardRow>

      <a
        href="/?r=monoliti"
        className="tap card card-interactive flex items-center justify-between gap-4 mt-10 px-6 py-6 bg-blue text-blue-ink"
      >
        <span>
          <span className="block text-row-title text-blue-ink">I monoliti</span>
          <span className="block text-[13px] text-blue-ink-muted mt-1">
            Un disco fondamentale per ogni grande genere.
          </span>
        </span>
        <span aria-hidden="true" className="text-2xl shrink-0">→</span>
      </a>
    </div>
  );
}
