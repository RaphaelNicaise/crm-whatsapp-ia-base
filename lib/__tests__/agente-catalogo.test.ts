import { MockLanguageModelV4, mockValues } from "ai/test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { POST as crearDesdeElPanel } from "../../app/api/productos/route";
import { ejecutarAgente, ejecutarConsultaCatalogo } from "../agente";
import { contarLeads } from "../bd";
import { db, productos } from "../db";
import * as repositorio from "../db/repositorios/productos.repo";
import { crearLead } from "../negocio";

/** El mismo camino que el botón «Guardar» de la vista Productos. */
async function guardarEnElPanel(producto: object): Promise<void> {
  const r = await crearDesdeElPanel(
    new Request("http://localhost:8000/api/productos", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(producto),
    }),
  );
  expect(r.status).toBe(201);
}

beforeEach(async () => {
  await contarLeads(); // crea las tablas
  await db.delete(productos);
  await guardarEnElPanel({ nombre: "Chapa Galvanizada C25", precio: 8500, stock: 12, descripcion: "Largo 3 metros", sku: "CHP-C25", categoria: "Techos" });
  await guardarEnElPanel({ nombre: "Tornillo autoperforante", precio: 45, stock: 0, categoria: "Fijaciones" });
  await guardarEnElPanel({ nombre: "Chapa descatalogada", precio: 100, stock: 3, categoria: "Techos", activo: false });
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("consultar_catalogo", () => {
  it("encuentra un producto creado desde el panel, con su precio y su stock", async () => {
    const r = await ejecutarConsultaCatalogo({ termino: "galvanizada" });
    expect(r.encontrados).toEqual([
      expect.objectContaining({ nombre: "Chapa Galvanizada C25", precio: 8500, stock: 12, descripcion: "Largo 3 metros", disponible: true }),
    ]);
  });

  it("busca también por categoría y nunca enseña los inactivos", async () => {
    const r = await ejecutarConsultaCatalogo({ termino: "techos" });
    expect(r.encontrados.map((p) => p.nombre)).toEqual(["Chapa Galvanizada C25"]);
  });

  it("sin stock sale como no disponible", async () => {
    const r = await ejecutarConsultaCatalogo({ termino: "tornillo" });
    expect(r.encontrados).toEqual([expect.objectContaining({ stock: 0, disponible: false })]);
  });

  it("si no hay coincidencias, lo dice; «%» es texto, no un comodín", async () => {
    for (const termino of ["InexistenteXYZ", "%"]) {
      const r = await ejecutarConsultaCatalogo({ termino });
      expect(r.encontrados).toEqual([]);
      expect(r.mensaje).toContain("No se encontraron productos");
    }
  });

  it("si la base de datos falla, no dice que no hay productos ni cuenta el error", async () => {
    vi.spyOn(console, "log").mockImplementation(() => {});
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(repositorio, "listarProductos").mockRejectedValue(new Error("connect ECONNREFUSED 10.0.0.1:5432"));
    const r = await ejecutarConsultaCatalogo({ termino: "chapa" });
    expect(r).toMatchObject({ encontrados: [], error: true });
    expect(r.mensaje).not.toContain("No se encontraron");
    expect(r.mensaje).toContain("No digas que no hay");
    expect(JSON.stringify(r)).not.toContain("ECONNREFUSED");
  });
});

// ---- La respuesta entera: la red de seguridad del guion no puede tirar un precio del catálogo ----

const USO = {
  inputTokens: { total: 1, noCache: 1, cacheRead: undefined, cacheWrite: undefined },
  outputTokens: { total: 1, text: 1, reasoning: undefined },
};
const texto = (t: string) => ({ content: [{ type: "text" as const, text: t }], finishReason: { unified: "stop" as const, raw: undefined }, usage: USO, warnings: [] });
const consulta = (termino: string) => ({
  content: [{ type: "tool-call" as const, toolCallId: "c1", toolName: "consultar_catalogo", input: JSON.stringify({ termino }) }],
  finishReason: { unified: "tool-calls" as const, raw: undefined },
  usage: USO,
  warnings: [],
});

function contestar(...respuestas: object[]) {
  const siguiente = mockValues(...respuestas) as () => never;
  return ejecutarAgente({
    instrucciones: "# Instrucciones",
    lead: crearLead({
      telefono: "34612345678",
      perfilId: "p",
      perfilNombre: "P",
      nombre: "Ana",
      origen: "whatsapp",
      mensajes: [{ id: "1", de: "cliente", texto: "¿Cuánto cuesta la chapa galvanizada?", ts: 1 }],
    }),
    reservas: [],
    ahora: new Date("2026-11-02T09:00:00Z"),
    senal: new AbortController().signal,
    modelo: new MockLanguageModelV4({ doGenerate: async () => siguiente() }),
  });
}

describe("el precio del catálogo en la respuesta", () => {
  it("se puede dar si lo ha devuelto la herramienta", async () => {
    const salida = await contestar(consulta("chapa"), texto("La chapa galvanizada cuesta 8500 €."));
    expect(salida.texto).toBe("La chapa galvanizada cuesta 8500 €.");
  });

  it("otra cifra se sigue descartando, aunque haya consultado el catálogo", async () => {
    await expect(contestar(consulta("chapa"), texto("Te la dejo en 7000 €."), consulta("chapa"), texto("Te la dejo en 7000 €."))).rejects.toThrow("7000");
  });

  it("nunca nombra la herramienta", async () => {
    await expect(contestar(texto("He usado consultar_catalogo."), texto("He usado consultar_catalogo."))).rejects.toThrow("descartada");
  });
});
