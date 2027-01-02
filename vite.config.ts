import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react-swc";
import path from "path";
import { componentTagger } from "lovable-tagger";
import { launchHtml } from "./src/utils/launchHtml";

/** Writes launch.html beside index.html: the same page, with the launch page's own link preview. */
const launchPage = (): Plugin => ({
  name: "launch-page",
  apply: "build",
  generateBundle: {
    order: "post",
    handler(_, bundle) {
      const site = bundle["index.html"];
      if (site?.type !== "asset") this.error("index.html was not built, so launch.html can't be made from it");
      this.emitFile({ type: "asset", fileName: "launch.html", source: launchHtml(String(site.source)) });
    },
  },
});

// https://vitejs.dev/config/
export default defineConfig(({ mode }) => ({
  server: {
    host: "::",
    port: 8080,
    allowedHosts: ["launch-special-day.vercel.app"],
  },
  plugins: [react(), launchPage(), mode === "development" && componentTagger()].filter(Boolean),
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
}));
