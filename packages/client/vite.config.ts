import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    host: true,
    // I udvikling kører spilserveren på port 2567; API-kald sendes videre dertil.
    proxy: { "/api": "http://localhost:2567" },
  },
  build: { target: "es2022", sourcemap: true },
});
