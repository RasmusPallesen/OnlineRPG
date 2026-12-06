import { defineConfig } from "tsup";

export default defineConfig({
  entry: ["src/index.ts"],
  format: ["esm"],
  platform: "node",
  target: "node22",
  sourcemap: true,
  clean: true,
  // Den delte workspace-pakke er rå TypeScript og skal bundles ind.
  noExternal: ["@onlinerpg/shared"],
});
