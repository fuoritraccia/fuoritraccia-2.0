import { useEffect, useState } from "react";
import { MOSTRA_SPOTIFY } from "../../data/features";
import { useAuth } from "../../hooks/useAuth";
import { signInWithGoogle, signOut } from "../../lib/auth";
import SettingsPanel from "./SettingsPanel";

// Messaggi per i codici che api/spotify/callback.js puo' rimandare nell'URL.
// Chi non e' qui dentro cade sul messaggio generico: meglio una frase vaga
// che un codice tecnico in faccia all'utente.
const SPOTIFY_ERRORI = {
  access_denied: "Hai annullato il collegamento a Spotify.",
  invalid_state: "Sessione di collegamento scaduta, riprova.",
  expired_state: "Sessione di collegamento scaduta, riprova.",
  state_lookup_failed: "Non riesco a verificare la sessione, riprova.",
  token_exchange_failed: "Spotify ha rifiutato il collegamento, riprova.",
  save_failed: "Errore nel salvataggio, riprova.",
  missing_params: "Collegamento interrotto, riprova.",
  not_configured: "Spotify non è configurato su questo ambiente.",
};

export default function ProfilePanel() {
  const { user, session, loading, configured } = useAuth();
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  const [spotifyConnecting, setSpotifyConnecting] = useState(false);
  const [spotifyStatus, setSpotifyStatus] = useState(null); // { type, message }

  // Esito del ritorno da /api/spotify/callback, che atterra qui con
  // ?spotify_connected=1 oppure ?spotify_error=<codice>.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const connected = params.get("spotify_connected");
    const errore = params.get("spotify_error");

    if (connected) {
      setSpotifyStatus({ type: "success", message: "Spotify collegato." });
    } else if (errore) {
      setSpotifyStatus({
        type: "error",
        message: SPOTIFY_ERRORI[errore] || "Qualcosa è andato storto, riprova.",
      });
    }

    if (connected || errore) {
      // Ripulisce l'URL, o il messaggio tornerebbe a ogni ricarica. Si passa
      // `window.history.state`, non `{}`: lo stato della voce corrente serve
      // alle altre isole (vedi la convenzione sui popstate in CLAUDE.md).
      try {
        window.history.replaceState(window.history.state, "", window.location.pathname);
      } catch {
        /* noop */
      }
    }
  }, []);

  // Il token della sessione Supabase e' quello che la funzione `login`
  // verifica per sapere chi sta collegando Spotify.
  async function connectSpotify() {
    if (spotifyConnecting) return;
    if (!session?.access_token) {
      setSpotifyStatus({ type: "error", message: "Devi accedere per collegare Spotify." });
      return;
    }
    setSpotifyConnecting(true);
    setSpotifyStatus(null);
    try {
      const res = await fetch("/api/spotify/login", {
        headers: { Authorization: `Bearer ${session.access_token}` },
      });
      if (!res.ok) {
        // La funzione risponde {error} con un messaggio gia' scritto per
        // l'utente (401 sessione scaduta, 503 non configurato): meglio quello
        // di una frase generica.
        const body = await res.json().catch(() => null);
        throw new Error(body?.error || "");
      }
      const { url } = await res.json();
      if (!url) throw new Error("");
      // Non si rimette `spotifyConnecting` a false: si sta navigando via, e
      // il bottone deve restare "Connessione…" fino a che la pagina cambia.
      window.location.href = url;
    } catch (err) {
      setSpotifyStatus({
        type: "error",
        message: err?.message || "Impossibile avviare il collegamento, riprova.",
      });
      setSpotifyConnecting(false);
    }
  }

  const label =
    user?.user_metadata?.full_name ||
    user?.user_metadata?.name ||
    user?.email ||
    "Account";
  const avatarUrl = user?.user_metadata?.avatar_url;
  const initial = (label[0] || "?").toUpperCase();

  return (
    <div className="max-w-content mx-auto px-5 sm:px-6 lg:px-10 pt-4 sm:pt-8">
      <h1 className="text-screen-title sm:text-screen-title-lg text-ink">Profilo</h1>

      {/* Account */}
      <section className="mt-6 rounded bg-paper-card p-5">
        {!mounted || loading ? (
          <div
            className="flex items-center gap-4"
            aria-live="polite"
            aria-busy="true"
            aria-label="Carico l'account"
          >
            <div className="skeleton w-14 h-14 rounded-full shrink-0" />
            <div className="min-w-0 flex-1">
              <div className="skeleton h-4 w-40 max-w-full rounded-pill" />
              <div
                className="skeleton h-3 w-56 max-w-full rounded-pill mt-2.5"
                style={{ "--sk-delay": "0.12s" }}
              />
            </div>
          </div>
        ) : !configured ? (
          <p className="text-sm text-ink-secondary max-w-prose">
            Il login non è configurato su questo ambiente. La scoperta funziona lo stesso;
            per salvare i preferiti e la collezione servono le variabili{" "}
            <code className="text-accent-text">PUBLIC_SUPABASE_*</code>.
          </p>
        ) : user ? (
          <div className="flex items-center gap-4">
            <span className="w-14 h-14 rounded-full bg-paper-sunk flex items-center justify-center overflow-hidden shrink-0">
              {avatarUrl ? (
                <img src={avatarUrl} alt="" className="w-full h-full object-cover" />
              ) : (
                <span className="text-xl font-bold text-ink">{initial}</span>
              )}
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-[15px] font-semibold text-ink truncate">{label}</p>
              <button
                onClick={() => signOut()}
                className="tap text-[13px] font-medium text-ink-muted hover:text-accent-text mt-0.5"
              >
                Esci
              </button>
            </div>
          </div>
        ) : (
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <p className="text-sm text-ink-secondary max-w-prose">
              Accedi per salvare i tuoi preferiti e tenere la collezione dei dischi che possiedi.
              La scoperta resta libera per tutti.
            </p>
            <button
              onClick={() => signInWithGoogle()}
              className="tap rounded-pill bg-accent text-accent-ink text-[13px] font-semibold px-5 py-2.5 shrink-0"
            >
              Accedi con Google
            </button>
          </div>
        )}
      </section>

      {/* Spotify — sezione intera dietro `MOSTRA_SPOTIFY`: titolo, promessa e
          bottone. Lasciare "Collega il tuo account per ascoltare i dischi che
          scopri" senza il bottone sarebbe una promessa senza porta. L'effetto
          che legge ?spotify_connected / ?spotify_error resta attivo: ripulisce
          comunque l'URL se qualcuno torna da un collegamento in sospeso. */}
      {MOSTRA_SPOTIFY && (
      <section className="mt-4 rounded bg-paper-card p-5">
        <h2 className="text-row-title text-ink mb-1">Spotify</h2>
        <p className="text-sm text-ink-secondary max-w-prose">
          Collega il tuo account per ascoltare i dischi che scopri senza uscire da qui.
        </p>

        {spotifyStatus && (
          <p
            aria-live="polite"
            className={`text-sm mt-3 ${
              spotifyStatus.type === "success" ? "text-ink font-medium" : "text-accent-text"
            }`}
          >
            {spotifyStatus.message}
          </p>
        )}

        <div className="mt-4">
          {!mounted || loading ? (
            <div
              className="skeleton h-10 w-44 rounded-pill"
              aria-busy="true"
              aria-label="Carico lo stato del collegamento"
            />
          ) : !configured ? (
            <p className="text-sm text-ink-muted max-w-prose">
              Serve un account per collegare Spotify, e su questo ambiente il login non è
              configurato.
            </p>
          ) : !user ? (
            <p className="text-sm text-ink-muted max-w-prose">
              Accedi qui sopra, poi potrai collegare Spotify.
            </p>
          ) : (
            <button
              onClick={connectSpotify}
              disabled={spotifyConnecting}
              aria-busy={spotifyConnecting}
              className={`tap rounded-pill text-[13px] font-semibold px-5 py-2.5 ${
                spotifyConnecting
                  ? "bg-paper-sunk text-ink-muted cursor-not-allowed"
                  : "bg-accent text-accent-ink hover:bg-accent-hover"
              }`}
            >
              {spotifyConnecting ? "Connessione…" : "Collega Spotify"}
            </button>
          )}
        </div>
      </section>
      )}

      <div className="mt-8">
        <SettingsPanel />
      </div>
    </div>
  );
}
