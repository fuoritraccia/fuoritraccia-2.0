/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ["./src/**/*.{astro,html,js,jsx,ts,tsx,md,mdx}"],
  theme: {
    extend: {
      colors: {
        // --- carta e inchiostro ---
        paper: {
          DEFAULT: "#EFE4CF", // fondo pagina
          card: "#F7F0E1",    // superficie card / bustina / pannelli su carta
          deep: "#DCCDB2",    // ombra dura offset + fondo fuori pagina
        },
        ink: {
          DEFAULT: "#241C15",   // testo primario, bordi, filetti
          body: "#3A3026",      // paragrafi lunghi
          secondary: "#4A3D30", // testo di supporto, nome artista
          muted: "#5C4F41",     // metadati monospace, nav inattiva
        },
        // --- accento caldo (azione) ---
        accent: {
          DEFAULT: "#C1471E", // fondo azione primaria, marchio, cursore campo
          ink: "#FFF7EA",     // testo sopra accent
          text: "#8A3413",    // accento come TESTO su carta (AA)
          hover: "#A63C18",
        },
        // --- blu (dato, contesto) ---
        blue: {
          DEFAULT: "#17324F",   // riga OBI, pannello approfondimento, leve ↕
          ink: "#F3E8D5",       // testo sopra blue
          "ink-muted": "#C8BCA6",
          body: "#E7DECC",
        },
        // --- senape: SOLO collage ---
        mustard: {
          DEFAULT: "#D89A2B",
          ink: "#241C15",
        },
        // --- copertine placeholder ---
        cover: {
          rust: "#7A3B22",
          pine: "#2E4A46",
          plum: "#4A3E6B",
        },
        rule: {
          DEFAULT: "#241C15",
          soft: "rgba(36,28,21,.25)",
          "on-blue": "rgba(243,232,213,.28)",
        },
      },
      fontFamily: {
        // Inter 800 SOLO per il logotipo FUORITRACCIA
        logo: ["Inter", "system-ui", "sans-serif"],
        sans: ["Archivo", "system-ui", "sans-serif"], // titoli, UI, corpo
        mono: ['"Courier Prime"', "ui-monospace", "monospace"], // ogni dato/metadato
      },
      fontSize: {
        // [size, { lineHeight, letterSpacing, fontWeight }]
        display: ["82px", { lineHeight: "0.94", letterSpacing: "-0.022em", fontWeight: "900" }],
        "display-sm": ["44px", { lineHeight: "0.96", letterSpacing: "-0.022em", fontWeight: "900" }],
        album: ["44px", { lineHeight: "1", letterSpacing: "-0.025em", fontWeight: "900" }],
        "album-sm": ["24px", { lineHeight: "1.1", letterSpacing: "-0.02em", fontWeight: "900" }],
        section: ["29px", { lineHeight: "1.1", letterSpacing: "-0.012em", fontWeight: "800" }],
        "section-sm": ["20px", { lineHeight: "1.15", letterSpacing: "-0.02em", fontWeight: "900" }],
        mood: ["37px", { lineHeight: "1", letterSpacing: "-0.02em", fontWeight: "900" }],
      },
      letterSpacing: {
        logo: "0.05em",
        meta: "0.16em",
        obi: "0.18em",
        kicker: "0.22em",
      },
      boxShadow: {
        // solo ombre dure — vietati glow / blur / ombre sfumate
        card: "8px 8px 0 #DCCDB2",
        "card-sm": "5px 5px 0 #DCCDB2",
        mood: "7px 7px 0 #DCCDB2",
        obi: "10px 10px 0 #DCCDB2",
      },
      borderWidth: {
        DEFAULT: "1.5px", // bordo unico del sistema
        strong: "2.5px",  // filetto sotto il campo, cerchio del timbro
      },
      backgroundImage: {
        halftone: "radial-gradient(#241C15 1px, transparent 1px)",
        "cover-lines": "repeating-linear-gradient(135deg,rgba(0,0,0,.2) 0 6px,transparent 6px 14px)",
        "ink-stripes": "repeating-linear-gradient(90deg,#241C15 0 3px,transparent 3px 9px)",
      },
      backgroundSize: {
        halftone: "5px 5px",
      },
      maxWidth: {
        content: "1296px",
        prose: "56ch",
      },
    },
  },
  plugins: [require("@tailwindcss/typography")],
};
