import path from "node:path";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: { alias: { "@": path.resolve(__dirname) } },
  test: {
    // Cada archivo de pruebas tiene su propio Postgres en memoria. DATABASE_URL apunta a un puerto donde
    // no hay nada: si una prueba quita BD_LOCAL, falla en vez de llegar a la base de datos de verdad.
    env: { BD_LOCAL: "memoria", DATABASE_URL: "postgresql://pruebas:pruebas@127.0.0.1:1/pruebas" },
    include: ["lib/**/*.test.ts"],
    // El Postgres en memoria arranca en el primer beforeEach de cada archivo: con todos a la vez tarda.
    testTimeout: 15_000,
    hookTimeout: 30_000,
  },
});
