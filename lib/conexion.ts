import type postgres from "postgres";
import { crearClientePostgres, urlPostgres } from "./db";
import { abrirLocal, carpetaLocal, cerrarLocal } from "./db/local";

// La conexión de lib/bd.ts: el PostgreSQL de DATABASE_URL o SUPABASE_DB_URL y, solo en las pruebas
// (BD_LOCAL), un Postgres embebido con su propia carpeta o en memoria.

/** Lo que necesita bd.ts para leer y escribir, dentro o fuera de una transacción. */
export interface Consultas {
  filas<T>(sql: string, parametros?: unknown[]): Promise<T[]>;
  /** Devuelve cuántas filas ha cambiado. */
  ejecutar(sql: string, parametros?: unknown[]): Promise<number>;
}

export interface Conexion extends Consultas {
  /** Todo junto o nada: si algo falla, se deshace lo anterior. */
  transaccion<T>(trabajo: (c: Consultas) => Promise<T>): Promise<T>;
  cerrar(): Promise<void>;
}

export type MotorBd = { motor: "postgres"; url: string } | { motor: "pglite"; carpeta: string };

/** BD_LOCAL gana siempre: las pruebas vacían la base de datos y nunca deben llegar a la de verdad. */
export function queBaseDeDatos(env: Record<string, string | undefined> = process.env): MotorBd {
  const carpeta = carpetaLocal(env);
  return carpeta ? { motor: "pglite", carpeta } : { motor: "postgres", url: urlPostgres(env) };
}

export async function conectar(): Promise<Conexion> {
  const motor = queBaseDeDatos();
  return motor.motor === "pglite" ? conectarLocal(motor.carpeta) : conectarPostgres(motor.url);
}

async function conectarLocal(carpeta: string): Promise<Conexion> {
  const local = abrirLocal(carpeta);
  await local.waitReady;
  const consultas = (q: Pick<typeof local, "query">): Consultas => ({
    filas: async <T>(texto: string, parametros: unknown[] = []) => (await q.query<T>(texto, parametros)).rows,
    ejecutar: async (texto, parametros = []) => (await q.query(texto, parametros)).affectedRows ?? 0,
  });
  return {
    ...consultas(local),
    transaccion: (trabajo) => local.transaction((tx) => trabajo(consultas(tx))),
    cerrar: () => cerrarLocal(carpeta),
  };
}

function conectarPostgres(url: string): Conexion {
  const preparadas = !/:6543\//.test(url);
  const opciones = (parametros: unknown[]) => ({ prepare: preparadas && parametros.length > 0 });
  const sql = crearClientePostgres();

  const consultas = (s: postgres.Sql | postgres.TransactionSql): Consultas => ({
    filas: async <T>(texto: string, parametros: unknown[] = []) =>
      (await s.unsafe(texto, parametros as postgres.ParameterOrJSON<never>[], opciones(parametros))) as unknown as T[],
    ejecutar: async (texto, parametros = []) =>
      (await s.unsafe(texto, parametros as postgres.ParameterOrJSON<never>[], opciones(parametros))).count,
  });

  return {
    ...consultas(sql),
    transaccion: async (trabajo) => (await sql.begin((tx) => trabajo(consultas(tx)))) as Awaited<ReturnType<typeof trabajo>>,
    cerrar: () => sql.end({ timeout: 5 }),
  };
}

export function nombreDeTabla(sql: string): string {
  return sql.match(/CREATE TABLE IF NOT EXISTS\s+(\w+)/i)?.[1] ?? sql.slice(0, 40);
}
