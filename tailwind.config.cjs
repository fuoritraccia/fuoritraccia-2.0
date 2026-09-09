/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ["./src/**/*.{astro,html,js,jsx,ts,tsx,md,mdx}"],
  theme: {
    extend: {
      colors: {
        // --- carta e inchiostro ---
        // La profondità viene dal contrasto fra queste tre superfici, non da
        // ombre o bordi: `paper` è il fondo, `surface` sta "sopra" (card, righe,
        // nav), `sunk` sta "sotto" (campo di ricerca, chip, input).
        paper: {
          DEFAULT: "#EFE4CF", // fondo pagina
          card: "#FBF7EC",    // superficie sopra il fondo — card, righe, sidebar, bottom nav
          surface: "#FBF7EC", // alias esplicito di paper.card
          sunk: "#E7DAC1",    // superficie incassata — barra di ricerca, chip, input
          deep: "#DCCDB2",    // fondo neutro copertina / skeleton
        },
        ink: {
          DEFAULT: "#241C15",   // testo primario
          body: "#3A3026",      // paragrafi lunghi
          secondary: "#4A3D30", // testo di supporto, nome artista
          muted: "#5C4F41",     // metadati, nav inattiva
        },
        // --- accento caldo (azione) — colore di marca ---
        accent: {
          DEFAULT: "#C1471E",
          ink: "#FFF7EA",   // testo sopra accent
          text: "#8A3413",  // accento come TESTO su carta (AA)
          hover: "#A63C18",
        },
        // --- blu: registro "note di copertina" (pannello IA, contesto) ---
        blue: {
          DEFAULT: "#17324F",
          ink: "#F3E8D5",
          "ink-muted": "#C8BCA6",
          body: "#E7DECC",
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
        // --- modalità immersiva di /scopri: unica eccezione al tema chiaro.
        //     Stesso principio di profondità del resto del sito (contrasto fra
        //     superfici, non ombre) ma su un fondo scuro e caldo — una stanza
        //     di ascolto, non la carta della vetrina. `accent` e `paper` (per
        //     la fascetta obi) restano gli stessi: qui cambia solo il fondo. ---
        scopri: {
          bg: "#2A1B12",      // fondo pagina della modalità immersiva
          surface: "#3B2A1B", // superficie "sopra" — header sticky, card risultato
          ink: "#F2E4CD",     // testo primario su questo fondo
          "ink-muted": "#C7A98A",
        },
        rule: {
          DEFAULT: "#241C15",
          soft: "rgba(36,28,21,.14)",
          "on-blue": "rgba(243,232,213,.24)",
        },
      },
      fontFamily: {
        // Inter 800 SOLO per il logotipo FUORITRACCIA
        logo: ["Inter", "system-ui", "sans-serif"],
        sans: ["Archivo", "system-ui", "sans-serif"], // titoli, UI, corpo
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
