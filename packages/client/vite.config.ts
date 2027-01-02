import react from "@vitejs/plugin-react";
import { fileURLToPath } from "node:url";
import { defineConfig, type Plugin } from "vite";
import { latestCommit } from "./scripts/commit";

const root = fileURLToPath(new URL("../..", import.meta.url));

/** Skriver den seneste commit i index.html. Under udvikling sker det, hver gang siden hentes, så den passer efter et `git pull`. */
const commitInfo: Plugin = {
  name: "commit-info",
  async transformIndexHtml() {
    const commit = await latestCommit(root);
    if (!commit) return [];
    return [
      { tag: "meta", attrs: { name: "commit-hash", content: commit.hash } },
      { tag: "meta", attrs: { name: "commit-subject", content: commit.subject } },
    ];
  },
};

export default defineConfig({
  plugins: [react(), commitInfo],
  server: {
    port: 5173,
    host: true,
    // I udvikling kører spilserveren på port 2567; API-kald sendes videre dertil.
    proxy: { "/api": "http://localhost:2567" },
  },
  build: { target: "es2022", sourcemap: true },
});
