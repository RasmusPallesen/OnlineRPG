import { defineConfig } from "vitest/config";

// Databasetestene tømmer og bruger samme Postgres, så filerne må ikke køre samtidig.
export default defineConfig({ test: { fileParallelism: false } });
