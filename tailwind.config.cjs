/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ["./src/**/*.{astro,html,js,jsx,ts,tsx,md,mdx}"],
  theme: {
    extend: {
      colors: {
        // --- carta e inchiostro ---
        // I RUOLI, non i colori: ogni voce è `rgb(var(--ft-…) / <alpha-value>)`,
        // e i valori veri stanno in `:root` dentro src/styles/global.css come
        // TERNE DI CANALI ("239 228 207", non "#efe4cf" — la sintassi `rgb()`
        // le vuole così, e senza canali `<alpha-value>` non funzionerebbe).
        //
        // È questo che rende possibile il tema scuro: ridefinire quattro
        // variabili ricolora l'intero sito, utility comprese. Finché qui
        // c'erano esadecimali fissi, `bg-paper` compilava in un colore
        // letterale e nessuna variabile poteva cambiarlo — il tema scuro era
        // una lista di override classe per classe, sostenibile su una
        // schermata sola e su nient'altro.
        //
        // `<alpha-value>` è il segnaposto di Tailwind: è ciò che fa funzionare
        // `bg-paper/95` e `border-ink/10`. Non toglierlo.
        //
        // ATTENZIONE alle classi di opacità sull'inchiostro: `bg-ink/45` sul
        // tema scuro è un velo CHIARO, perché l'inchiostro è chiaro. Dove
        // serve una tenda scura in entrambi i temi c'è `scrim`.
        paper: {
          DEFAULT: "rgb(var(--ft-paper) / <alpha-value>)", // fondo pagina
          card: "rgb(var(--ft-surface) / <alpha-value>)",  // superficie sopra il fondo
          surface: "rgb(var(--ft-surface) / <alpha-value>)", // alias di paper.card
          sunk: "rgb(var(--ft-sunk) / <alpha-value>)",     // superficie incassata
          deep: "rgb(var(--ft-paper-deep) / <alpha-value>)", // placeholder / skeleton
        },
        ink: {
          DEFAULT: "rgb(var(--ft-ink) / <alpha-value>)",
          body: "rgb(var(--ft-ink-body) / <alpha-value>)",
          secondary: "rgb(var(--ft-ink-secondary) / <alpha-value>)",
          muted: "rgb(var(--ft-ink-muted) / <alpha-value>)",
        },
        // Tenda dietro i pannelli flottanti: scura sempre, in tutti e due i
        // temi. Non è `ink` con un'opacità, per la ragione detta sopra.
        scrim: "rgb(var(--ft-scrim) / <alpha-value>)",
        // --- accento caldo (azione) — colore di marca ---
        accent: {
          DEFAULT: "rgb(var(--ft-accent) / <alpha-value>)",
          ink: "rgb(var(--ft-accent-ink) / <alpha-value>)",   // testo sopra accent
          text: "rgb(var(--ft-accent-text) / <alpha-value>)", // accento come TESTO
          hover: "rgb(var(--ft-accent-hover) / <alpha-value>)",
        },
        // --- blu: registro "note di copertina" (pannello IA, contesto) ---
        blue: {
          DEFAULT: "rgb(var(--ft-blue) / <alpha-value>)",
          ink: "rgb(var(--ft-blue-ink) / <alpha-value>)",
          "ink-muted": "rgb(var(--ft-blue-ink-muted) / <alpha-value>)",
          body: "rgb(var(--ft-blue-body) / <alpha-value>)",
        },
        // --- senape: solo striscia "Sorprendimi" ---
        mustard: {
          DEFAULT: "#D89A2B",
          ink: "#241C15",
        },
        // --- tile cromatiche dei generi (Scopri) — tono 70s smorzato, scuro
        //     abbastanza da reggere testo chiaro (accent-ink) sopra ---
        genre: {
          rust: "#9C4A28",
          ochre: "#8F6A1C",
          avocado: "#566043",
          teal: "#2C5350",
          plum: "#524058",
          brick: "#7E3828",
        },
        // --- 8 atmosfere (Scopri) — colori "invecchiati" dedicati, in ordine
        //     di progressione energia/mood. Testo sopra: accent-ink. ---
        atmo: {
          carica: "#A34A26",       // arancio bruciato / ruggine
          rilassante: "#5E6B4A",   // verde salvia / oliva
          buonumore: "#91701C",    // giallo senape invecchiato
          romantico: "#9E5A4E",    // terracotta / rosa antico
          malinconico: "#4C5A70",  // blu polvere / indaco spento
          introspettivo: "#4E4560",// grigio-viola scuro
          notturno: "#263349",     // blu notte profondo
          concentrato: "#294842",  // verde bosco scuro / petrolio
        },
        // --- copertine placeholder ---
        cover: {
          rust: "#7A3B22",
          pine: "#2E4A46",
          plum: "#4A3E6B",
        },
        rule: {
          // segue l'inchiostro del tema: su fondo scuro un filetto scuro non
          // si vedrebbe. Alpha fissa, quindi niente `<alpha-value>`.
          DEFAULT: "rgb(var(--ft-ink))",
          soft: "rgb(var(--ft-ink) / 0.14)",
          "on-blue": "rgba(243,232,213,.24)",
        },
      },
      fontFamily: {
        // Inter 800 SOLO per il logotipo FUORITRACCIA
        logo: ["Inter", "system-ui", "sans-serif"],
        // 2026-09-21: era Archivo. Variable font con asse opsz (non solo wght):
        // `font-optical-sizing: auto` su `body` (vedi global.css) fa scegliere al
        // browser il taglio ottico giusto per la dimensione resa, senza bisogno
        // di regole manuali per titolo/corpo/etichette.
        sans: ['"Bricolage Grotesque"', "system-ui", "sans-serif"], // titoli, UI, corpo
        mono: ['"Courier Prime"', "ui-monospace", "monospace"], // solo dati catalogo reali
      },
      fontSize: {
        // Scala calma: niente display da poster.
        // [size, { lineHeight, letterSpacing, fontWeight }]
        "screen-title": ["30px", { lineHeight: "1.05", letterSpacing: "-0.02em", fontWeight: "800" }],
        "screen-title-lg": ["40px", { lineHeight: "1.03", letterSpacing: "-0.022em", fontWeight: "800" }],
        "row-title": ["20px", { lineHeight: "1.15", letterSpacing: "-0.01em", fontWeight: "700" }],
        "card-title": ["15px", { lineHeight: "1.25", letterSpacing: "-0.005em", fontWeight: "600" }],
      },
      letterSpacing: {
        logo: "0.05em",
        meta: "0.08em",
      },
      borderRadius: {
        DEFAULT: "14px", // token unico: card, immagini, bottoni, input, tile, modali
        pill: "999px",   // sola eccezione: barra di ricerca compatta, chip filtro
      },
      boxShadow: {
        // Nessuna ombra persistente nel sistema. Questi token servono solo al
        // feedback di hover/tap delle card (sanzionato dal brief).
        hover: "0 10px 28px rgba(36,28,21,.12)",
        card: "0 8px 24px rgba(36,28,21,.10)",
        "card-sm": "0 4px 14px rgba(36,28,21,.08)",
        pop: "0 16px 44px rgba(36,28,21,.18)",
      },
      borderWidth: {
        DEFAULT: "1px",
        strong: "2px",
      },
      backgroundImage: {
        "cover-lines": "repeating-linear-gradient(135deg,rgba(0,0,0,.18) 0 6px,transparent 6px 14px)",
        // usato solo dalla striscia "Sorprendimi"
        "surprise-tape": "repeating-linear-gradient(45deg,#D89A2B 0 14px,#C1471E 14px 28px)",
      },
      maxWidth: {
        content: "1180px",
        prose: "60ch",
      },
      transitionTimingFunction: {
        fluid: "cubic-bezier(.16,1,.3,1)",
        out: "cubic-bezier(.22,.61,.36,1)",
      },
    },
  },
  plugins: [require("@tailwindcss/typography")],
};
