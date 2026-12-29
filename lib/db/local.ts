import { mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import type { PGlite } from "@electric-sql/pglite";
import type * as ModuloPglite from "@electric-sql/pglite";
import type * as ModuloDrizzle from "drizzle-orm/pglite";

// El Postgres embebido (PGlite) de las pruebas: solo con BD_LOCAL, que nunca va en `.env`. Las pruebas
// vacían la base de datos a la que se conectan, así que con BD_LOCAL no se llega nunca a la de verdad,
// aunque DATABASE_URL o SUPABASE_DB_URL estén puestas. Es una dependencia de desarrollo: se carga al
// usarla, y el CRM de verdad no la necesita.

const EN_MEMORIA = "memoria";

const global_ = globalThis as unknown as { __pgliteLocal?: Map<string, PGlite> };

/** La carpeta de BD_LOCAL («memoria» = sin carpeta), o null si se usa el PostgreSQL de verdad. */
export function carpetaLocal(env: Record<string, string | undefined> = process.env): string | null {
  return env.BD_LOCAL || null;
}

/** Sin que el empaquetador de Next lo siga: PGlite es WebAssembly y no se puede empaquetar. */
function cargar<T>(modulo: string): T {
  return createRequire(path.join(/*turbopackIgnore: true*/ process.cwd(), "package.json"))(/*turbopackIgnore: true*/ modulo) as T;
}

export const cargarDrizzleLocal = () => cargar<typeof ModuloDrizzle>("drizzle-orm/pglite");

/** Una sola instancia por carpeta y proceso: lib/bd.ts y Drizzle tienen que ver los mismos datos. */
export function abrirLocal(carpeta: string): PGlite {
  const abiertas = (global_.__pgliteLocal ??= new Map());
  const abierta = abiertas.get(carpeta);
  if (abierta) return abierta;
  const { PGlite, types } = cargar<typeof ModuloPglite>("@electric-sql/pglite");
  // PGlite crea la última carpeta, pero no las de encima.
  if (carpeta !== EN_MEMORIA) mkdirSync(carpeta, { recursive: true });
  // Los BIGINT son milisegundos: como número, igual que con PostgreSQL.
  const nueva = new PGlite(carpeta === EN_MEMORIA ? undefined : carpeta, { parsers: { [types.INT8]: (x: string) => Number(x) } });
  abiertas.set(carpeta, nueva);
  return nueva;
}

/** La de memoria no se cierra: se perderían los datos y Drizzle se quedaría sin conexión. */
export async function cerrarLocal(carpeta: string): Promise<void> {
  const abierta = global_.__pgliteLocal?.get(carpeta);
  if (!abierta || carpeta === EN_MEMORIA) return;
  global_.__pgliteLocal?.delete(carpeta);
  await abierta.close();
}
