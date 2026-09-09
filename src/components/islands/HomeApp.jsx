import { useState, useEffect, useRef, useMemo } from "react";
import MediaCard from "./MediaCard";
import CardRow from "./CardRow";
import GenreTile, { toneForIndex } from "./GenreTile";
import { GENRES } from "../../data/genres";
import { getContext, pickFeatured } from "../../data/featured";
import { getLibrary } from "../../lib/library";
import { ATMOSPHERES } from "../../data/atmospheres";
import { useAuth } from "../../hooks/useAuth";

/**
 * Home: superficie leggera, non fa mai chiamate a Gemini/Discogs. Saluto +
 * righe di contenuto (consigli, salvati, atmosfere, generi, monoliti); ogni
 * riga che avvia una ricerca è un link verso `/scopri` — l'evento immersivo
 * a schermo intero che fa davvero la ricerca (vedi ScopriApp.jsx). Prima di
 * questa passata, la ricerca viveva qui: la logica non è cambiata, si è solo
 * spostata di file — vedi CLAUDE.md, "Doppio deploy"... context a parte,
 * "Home ↔ Scopri" nella sezione Architettura.
 */

const GREETING = {
  notte: "Ancora sveglio",
  mattina: "Buongiorno",
  pomeriggio: "Buon pomeriggio",
  sera: "Buonasera",
};

// Ogni tanto al posto del saluto orario esce "Bentornato": la Home non dice
// sempre la stessa cosa. Scelto una volta al mount, mai in fase di render
// (altrimenti cambierebbe a ogni aggiornamento di stato).
const BACK_GREETING_ODDS = 0.3;

// Prima visita: il messaggio di benvenuto compare una volta sola, per
// dispositivo. Segnato solo quando la Home a riposo è davvero a schermo.
const HOME_SEEN_KEY = "fuoritraccia_home_seen";

// "Consigliati per te": la selezione resta fissa per tutta la giornata (in
// localStorage, per data). Cambia da sola al giorno dopo; "Rimescola" ne forza
// una nuova subito e la fissa come selezione del giorno.
//
// È una cadenza diversa e complementare a "Consigli per <momento>" (più giù,
// via useMemo su ctx/weather, MAI in cache): quella riflette la fascia oraria
// e il meteo di ADESSO — cambia da un caricamento all'altro se li cambi tu
// (es. carichi la pagina la mattina, poi di nuovo la sera) — questa resta la
// stessa per tutto il giorno finché non lo rimescoli tu.
const HOME_FEAT_KEY = "fuoritraccia_home_featured";
const todayStr = () => new Date().toISOString().slice(0, 10);

function loadDailyFeatured() {
  try {
    const raw = JSON.parse(window.localStorage.getItem(HOME_FEAT_KEY) || "null");
    if (raw && raw.date === todayStr() && Array.isArray(raw.albums) && raw.albums.length) {
      return raw.albums;
    }
  } catch {
    /* noop */
  }
  return null;
}
function saveDailyFeatured(albums) {
  try {
    window.localStorage.setItem(HOME_FEAT_KEY, JSON.stringify({ date: todayStr(), albums }));
  } catch {
    /* noop */
  }
}

function moodHref(text) {
  return `/scopri?mood=${encodeURIComponent(text)}`;
}

// --- stato che deve sopravvivere ai cambi pagina -------------------------
// Le View Transitions smontano e rimontano quest'isola a ogni ritorno in Home,
// ma NON ricaricano il contesto JS: quello che sta qui, a livello di modulo,
// resta vivo per tutta la navigazione. È l'aggancio giusto per le due cose che
// devono restare come le hai lasciate.

/**
 * `pickFeatured` non è idempotente: scrive i propri pick nella memoria
 * "mostrati di recente" e all'inizio la rilegge per penalizzarli. Chiamarla
 * due volte con lo stesso identico contesto dà due elenchi DIVERSI. Senza
 * questa cache, la riga "Consigli per <momento>" cambiava album a ogni ritorno.
 * Chiave: giorno + fascia + meteo — cioè esattamente ciò che dovrebbe farla
 * cambiare davvero.
 */
let liveNowCache = { chiave: null, albums: [] };

/** L'ingresso scaglionato è un benvenuto, non un effetto: una volta a sessione. */
let staggerGiaVisto = false;

export default function HomeApp() {
  const [query, setQuery] = useState("");
  const [ctx, setCtx] = useState(null); // contesto ora/giorno/stagione, solo dopo il mount
  const [featured, setFeatured] = useState([]); // "Consigliati per te" — stabile per 24h
  const [weather, setWeather] = useState(null); // { tag, condition, temp, isDay } — solo se disponibile
  const [geoState, setGeoState] = useState("unknown"); // unknown | prompt | granted | denied | unsupported
  const [recent, setRecent] = useState([]); // ultimi salvati (localStorage)
  const [firstVisit, setFirstVisit] = useState(false); // mai vista la Home su questo dispositivo
  const [useBackGreeting, setUseBackGreeting] = useState(false); // "Bentornato" invece del saluto orario

  const { user } = useAuth();
  const firstName = (
    user?.user_metadata?.full_name ||
    user?.user_metadata?.name ||
    ""
  )
    .trim()
    .split(/\s+/)[0]; // solo un nome vero: mai la parte prima della @ dell'email

  const geoAskedRef = useRef(false);

  // Contesto (ora/giorno/stagione), prima visita e variante del saluto: tutto
  // lato client e nello stesso effetto, così il titolo si assesta in un colpo solo.
  useEffect(() => {
    setCtx(getContext());
    setUseBackGreeting(Math.random() < BACK_GREETING_ODDS);
    try {
      setFirstVisit(!window.localStorage.getItem(HOME_SEEN_KEY));
    } catch {
      /* storage non disponibile: nessun benvenuto, nessun danno */
    }
  }, []);

  // Il benvenuto vale per chi la Home l'ha davvero vista: segnato al mount,
  // qui non c'è più uno stato "ricerca attiva" che lo ritarderebbe.
  useEffect(() => {
    if (!firstVisit) return;
    try {
      window.localStorage.setItem(HOME_SEEN_KEY, "1");
    } catch {
      /* noop */
    }
  }, [firstVisit]);

  // Ultimi salvati per la Home + aggiornamento quando cambiano i preferiti
  useEffect(() => {
    setRecent(getLibrary());
    function onFav() {
      setRecent(getLibrary());
    }
    window.addEventListener("ft:favorite-changed", onFav);
    return () => window.removeEventListener("ft:favorite-changed", onFav);
  }, []);

  // Al mount: usa la selezione del giorno se c'è, altrimenti generane una nuova
  // e fissala. Il meteo che arriva dopo NON rimescola (stabilità giornaliera).
  useEffect(() => {
    if (!ctx) return;
    const cached = loadDailyFeatured();
    if (cached) {
      setFeatured(cached);
      return;
    }
    const picks = pickFeatured(ctx, 12, 0, weather);
    setFeatured(picks);
    saveDailyFeatured(picks);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ctx]);

  function reshuffleFeatured() {
    if (!ctx) return;
    const salt = Math.floor(Math.random() * 1e9);
    const picks = pickFeatured(ctx, 12, salt, weather);
    setFeatured(picks);
    saveDailyFeatured(picks); // la nuova selezione resta fissa per il resto della giornata
  }

  // "Consigli per <momento>": riflette la fascia oraria + il meteo di ADESSO.
  // Salt diverso da "Consigliati per te" così le due righe non ripropongono la
  // stessa selezione — vedi il commento su HOME_FEAT_KEY. La selezione si
  // calcola UNA volta per contesto e poi resta (vedi `liveNowCache`): cambia
  // quando cambia davvero il momento, non ogni volta che torni in Home.
  const liveNow = useMemo(() => {
    if (!ctx) return [];
    const chiave = `${todayStr()}|${ctx.slot}|${weather ? weather.tag : ""}`;
    if (liveNowCache.chiave === chiave) return liveNowCache.albums;
    const albums = pickFeatured(ctx, 12, 7, weather);
    liveNowCache = { chiave, albums };
    return albums;
  }, [ctx, weather]);

  const recentSorted = useMemo(
    () =>
      [...recent]
        .sort((a, b) => new Date(b.savedAt) - new Date(a.savedAt))
        .slice(0, 12),
    [recent]
  );

  // --- Meteo: dimensione extra della vetrina. Nessuna richiesta all'avvio. ---
  function fetchWeatherOnce() {
    if (geoAskedRef.current || !("geolocation" in navigator)) return;
    geoAskedRef.current = true;
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        try {
          window.localStorage.setItem("fuoritraccia_geo", "granted");
        } catch {
          /* noop */
        }
        setGeoState("granted");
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
      () => {
        try {
          window.localStorage.setItem("fuoritraccia_geo", "denied");
        } catch {
          /* noop */
        }
        setGeoState("denied");
      },
      { enableHighAccuracy: false, timeout: 8000, maximumAge: 30 * 60 * 1000 }
    );
  }

  useEffect(() => {
    if (!("geolocation" in navigator)) {
      setGeoState("unsupported");
      return;
    }
    let stored = null;
    try {
      stored = window.localStorage.getItem("fuoritraccia_geo");
    } catch {
      /* noop */
    }
    if (stored === "denied") {
      setGeoState("denied");
      return;
    }
    let cancelled = false;
    (async () => {
      let perm = "prompt";
      try {
        if (navigator.permissions?.query) {
          const p = await navigator.permissions.query({ name: "geolocation" });
          perm = p.state;
        }
      } catch {
        /* noop */
      }
      if (cancelled) return;
      setGeoState(perm);
      if (perm === "granted" || stored === "granted") fetchWeatherOnce();
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Le righe hanno dei dati da mostrare: da qui in poi la Home non è più vuota.
  // La schermata di benvenuto aspetta questo segnale (più qualche copertina
  // assestata) invece di un tempo fisso. Marca anche lo stagger come già visto,
  // così i ritorni successivi non lo rigiocano.
  const righePronte = liveNow.length > 0 || featured.length > 0;
  useEffect(() => {
    if (!righePronte) return;
    staggerGiaVisto = true;
    window.dispatchEvent(new CustomEvent("ft:home-ready"));
  }, [righePronte]);

  // Titolo della Home: benvenuto alla prima visita, altrimenti saluto (orario o
  // "Bentornato") col nome quando lo conosciamo.
  const baseGreeting =
    useBackGreeting || !ctx ? "Bentornato" : GREETING[ctx.slot] || "Bentornato";
  const headline = firstVisit
    ? "Benvenuto"
    : firstName
      ? `${baseGreeting}, ${firstName}`
      : baseGreeting;

  function goSearch() {
    const q = query.trim();
    window.location.href = q ? moodHref(q) : "/scopri";
  }

  return (
    <div className="max-w-content mx-auto px-5 sm:px-6 lg:px-10 pt-4 sm:pt-8">
      <div
        className={`flex items-baseline justify-between gap-4 ${
          firstVisit ? "mb-2.5" : "mb-4"
        }`}
      >
        <h1 className="text-screen-title sm:text-screen-title-lg text-ink">{headline}</h1>
        <a
          href="/scopri"
          className="tap text-[13px] font-semibold text-accent-text hover:text-accent shrink-0"
        >
          Esplora
        </a>
      </div>

      {firstVisit && (
        <p className="text-[15px] leading-relaxed text-ink-body max-w-prose mb-5">
          Qui non si cercano canzoni, si cercano dischi. Racconta un'atmosfera,
          un momento, un disco appena finito — ne escono tre album interi,
          verificati uno per uno.
        </p>
      )}

      {/* Lancia l'evento immersivo su /scopri: la ricerca vera (riconoscimento
          intento, chiamate Gemini/Discogs) resta tutta in ScopriApp.jsx. */}
      <div className="flex items-center gap-2 rounded-pill bg-paper-sunk px-4 h-12 max-w-xl transition-shadow focus-within:shadow-[0_0_0_2px_rgba(36,28,21,0.22)]">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" className="w-[18px] h-[18px] text-ink-muted shrink-0" aria-hidden="true">
          <circle cx="11" cy="11" r="7" />
          <path d="m20 20-3.5-3.5" />
        </svg>
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && goSearch()}
          placeholder="Racconta un'atmosfera, un momento, un disco…"
          aria-label="Cerca musica"
          className="ft-searchfield flex-1 min-w-0 bg-transparent border-0 outline-none text-ink placeholder:text-ink-muted"
        />
        {query && (
          <button
            type="button"
            onClick={goSearch}
            className="tap shrink-0 rounded-pill bg-accent text-accent-ink text-[13px] font-semibold px-4 h-8"
          >
            Cerca
          </button>
        )}
      </div>

      {/* `stagger` solo la prima volta della sessione: al ritorno la Home deve
          essere già lì com'era, non ricostruirsi a vista riga per riga. */}
      <div className={`mt-8${staggerGiaVisto ? "" : " stagger"}`}>
        {/* 1. Consigli per <momento>: riflette la fascia oraria + il meteo
            di ADESSO, mai in cache — vedi il commento su `liveNow`. */}
        {liveNow.length > 0 && (
          <CardRow
            title={
              ctx
                ? ctx.slot === "notte"
                  ? "Consigli per la notte fonda"
                  : `Consigli per ${ctx.label.toLowerCase()}`
                : "Consigli per data e ora"
            }
          >
            {liveNow.map((a, i) => (
              <MediaCard
                key={`${a.artist}-${a.title}`}
                album={{ ...a, description: a.blurb }}
                subtitle={a.artist}
                coverIndex={i}
                width="w-40 sm:w-44"
              />
            ))}
          </CardRow>
        )}

        {/* 2. Consigliati per te: stessa cadenza di sempre — fissa per il
            giorno, "Rimescola" ne forza una nuova subito. */}
        {featured.length > 0 && (
          <CardRow
            title="Consigliati per te"
            action={
              <button
                onClick={reshuffleFeatured}
                className="tap text-[13px] font-medium text-ink-muted hover:text-ink shrink-0"
              >
                Rimescola
              </button>
            }
          >
            {featured.map((a, i) => (
              <MediaCard
                key={`${a.artist}-${a.title}`}
                album={{ ...a, description: a.blurb }}
                subtitle={a.artist}
                coverIndex={i}
                width="w-40 sm:w-44"
              />
            ))}
          </CardRow>
        )}

        {/* 3. Salvati di recente: personale come le due righe sopra, resta
            nello stesso gruppo prima delle righe di navigazione statica. */}
        {recentSorted.length > 0 && (
          <CardRow
            title="Salvati di recente"
            action={
              <a
                href="/libreria"
                className="tap text-[13px] font-medium text-ink-muted hover:text-ink shrink-0"
              >
                Vedi tutti
              </a>
            }
          >
            {recentSorted.map((a, i) => (
              <MediaCard
                key={a.id || `${a.artist}-${a.title}`}
                album={a}
                subtitle={a.artist}
                coverIndex={i}
                width="w-40 sm:w-44"
              />
            ))}
          </CardRow>
        )}

        {/* 4. Atmosfere (card mood): entrano nell'evento immersivo con i
            risultati già pronti — vedi ScopriApp.jsx. */}
        <CardRow title="Atmosfere">
          {ATMOSPHERES.map((a) => (
            <GenreTile
              key={a.key}
              href={`/scopri?atmo=${a.key}`}
              label={a.label}
              sublabel={a.gloss}
              bgClass={a.bgClass}
              width="w-40 sm:w-44"
            />
          ))}
        </CardRow>

        {/* 5. Esplora per genere (card generi): stesso evento immersivo. */}
        <CardRow title="Esplora per genere">
          {GENRES.map((g, i) => (
            <GenreTile
              key={g.slug}
              href={moodHref(g.mood)}
              label={g.name}
              sublabel={g.blurb}
              tone={toneForIndex(i)}
              width="w-40 sm:w-44"
            />
          ))}
        </CardRow>

        {/* 6. I monoliti: idem. */}
        <a
          href="/scopri?r=monoliti"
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

      {ctx && geoState === "prompt" && !weather && featured.length > 0 && (
        <button
          onClick={fetchWeatherOnce}
          className="tap mt-6 text-[13px] text-ink-muted hover:text-accent-text"
        >
          Usa il meteo per i consigli
        </button>
      )}
    </div>
  );
}
