import { defineConfig } from "astro/config";
import react from "@astrojs/react";
import tailwind from "@astrojs/tailwind";
import sitemap from "@astrojs/sitemap";

export default defineConfig({
  // Il dominio da cui il sitemap genera le URL canoniche. Deve essere quello
  // su cui il sito è davvero raggiungibile: era `https://fuoritraccia.com`,
  // che non esiste ancora, quindi il sitemap dichiarava indirizzi morti.
  // Quando il dominio custom ci sarà, si cambia qui e basta.
  site: "https://fuoritracciastudio.vercel.app",
  // Redirect delle rotte storiche: public/_redirects (301 veri, edge Netlify).
  prefetch: {
    prefetchAll: true,
    defaultStrategy: "viewport",
  },
  integrations: [
    react(),
    tailwind({ applyBaseStyles: false }),
    sitemap(),
  ],
});
