import path from "node:path";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { viteSingleFile } from "vite-plugin-singlefile";
import { defineConfig } from "vite";

const r = (p: string) => path.resolve(__dirname, p);
// Bản standalone: thay nguồn dữ liệu/Supabase/auth bằng stub dùng JSON đóng gói sẵn.
export default defineConfig({
  plugins: [react(), tailwindcss(), viteSingleFile()],
  resolve: {
    alias: [
      { find: "@/features/stemtown/lib/data-source", replacement: r("src/standalone/data-source.ts") },
      { find: "@/integrations/supabase/client", replacement: r("src/standalone/supabase.ts") },
      { find: "@/hooks/useAuth", replacement: r("src/standalone/useAuth.ts") },
      { find: "@", replacement: r("src") },
    ],
  },
  build: { assetsInlineLimit: 1000000, outDir: "dist-standalone", rollupOptions: { input: "standalone.html" } },
});
