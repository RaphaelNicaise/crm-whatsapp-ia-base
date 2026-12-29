import { beforeEach, describe, expect, it } from "vitest";
import { contarLeads } from "../bd";
import { db, productos } from "../db";
import { actualizarProducto, crearProducto, eliminarProducto, listarProductos } from "../db/repositorios/productos.repo";

beforeEach(async () => {
  await contarLeads(); // crea las tablas
  await db.delete(productos);
});

describe("repositorio de productos", () => {
  it("crea un producto y lo devuelve igual al leerlo, con las fechas como número", async () => {
    const p = await crearProducto({ nombre: " Tirante Pino 2x4 ", precio: 1500.4, stock: 20, sku: "PINO-24", descripcion: "De primera calidad" });
    expect(p).toMatchObject({ nombre: "Tirante Pino 2x4", precio: 1500, stock: 20, categoria: "General", activo: true });
    expect(await listarProductos()).toEqual([p]);
    expect(typeof p.creadoEn).toBe("number");
  });

  it("busca en nombre, sku, descripción y categoría, sin mirar mayúsculas", async () => {
    await crearProducto({ nombre: "Tirante", precio: 1, sku: "PINO-24", descripcion: "Seco", categoria: "Madera" });
    await crearProducto({ nombre: "Chapa", precio: 1, categoria: "Techos" });
    for (const buscar of ["tirante", "pino-2", "SECO", "madera"]) {
      expect((await listarProductos({ buscar })).map((p) => p.nombre), buscar).toEqual(["Tirante"]);
    }
    expect(await listarProductos({ buscar: "_" })).toEqual([]);
  });

  it("edita, redondea el precio, filtra los inactivos y borra", async () => {
    const p = await crearProducto({ nombre: "Tirante", precio: 100 });
    expect(await actualizarProducto(p.id, { precio: 99.6, activo: false })).toMatchObject({ precio: 100, activo: false });
    expect(await listarProductos({ soloActivos: true })).toEqual([]);
    expect(await actualizarProducto("no-existe", { precio: 1 })).toBeNull();
    expect(await eliminarProducto(p.id)).toBe(true);
    expect(await eliminarProducto(p.id)).toBe(false);
  });
});
