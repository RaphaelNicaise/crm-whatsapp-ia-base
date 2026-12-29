import { drizzle, type PostgresJsDatabase } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { abrirLocal, cargarDrizzleLocal, carpetaLocal } from "./local";
import * as schema from "./schema";

/**
 * Obtiene la URL de la base de datos PostgreSQL.
 */
export function urlPostgres(env: Record<string, string | undefined> = process.env): string {
  return (
    env.DATABASE_URL ||
    env.SUPABASE_DB_URL ||
    "postgresql://crm:crm_password_segura@localhost:5432/crm_db"
  );
}

const BIGINT = 20;

/** El cliente de postgres.js, con las mismas opciones para lib/bd.ts y para Drizzle. No conecta hasta la primera consulta. */
export function crearClientePostgres() {
  const url = urlPostgres();
  const ssl =
    /sslmode=disable/i.test(url) ||
    /@(localhost|127\.0\.0\.1|postgres|db|host\.docker\.internal)[:/]/.test(url)
      ? false
      : "require";

  return postgres(url, {
    // El pooler de Supabase en modo transacción (puerto 6543) no admite consultas preparadas.
    prepare: !/:6543\//.test(url),
    max: 5,
    idle_timeout: 0,
    connect_timeout: 10,
    ssl,
    // Los BIGINT son milisegundos: como número, no como texto.
    types: {
      milisegundos: {
        to: BIGINT,
        from: [BIGINT],
        serialize: (x: number) => String(x),
        parse: (x: string) => Number(x),
      },
    },
    onnotice: () => {},
  });
}

type BaseDeDatos = PostgresJsDatabase<typeof schema>;

function crearDb(): BaseDeDatos {
  const carpeta = carpetaLocal();
  // Las consultas de Drizzle son las mismas con los dos motores; solo cambia el tipo del resultado crudo.
  if (carpeta) return cargarDrizzleLocal().drizzle(abrirLocal(carpeta), { schema }) as unknown as BaseDeDatos;
  return drizzle(crearClientePostgres(), { schema });
}

const global_ = globalThis as unknown as { __drizzleDb?: BaseDeDatos };

// En globalThis: Next carga este módulo una vez por ruta y en cada recarga, y cada carga abriría otras cinco conexiones.
export const db: BaseDeDatos = (global_.__drizzleDb ??= crearDb());

export * from "./schema";
