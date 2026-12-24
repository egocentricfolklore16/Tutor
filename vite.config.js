import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
// https://vite.dev/config/
export default defineConfig({
  plugins: [tailwindcss(), react()],
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (!id.includes("/node_modules/")) return undefined;
          if (/\/(react|react-dom|react-router|react-router-dom|scheduler)\//.test(id)) {
            return "react-vendor";
          }
          if (id.includes("/@supabase/")) return "supabase-vendor";
          if (/\/(recharts|d3-[^/]+)\//.test(id)) return "charts-vendor";
          if (/\/(react-markdown|remark-[^/]+|rehype-[^/]+|katex)\//.test(id)) {
            return "markdown-vendor";
          }
          return undefined;
        },
      },
    },
  },
});
