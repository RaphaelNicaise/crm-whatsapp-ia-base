import { beforeEach, describe, expect, it } from "vitest";
import { GET, PATCH, POST } from "../../app/api/ventas/route";
import { contarLeads, guardarMutaciones } from "../bd";
import { db, productos, ventas, type ProductoModel } from "../db";
import { crearProducto, listarProductos } from "../db/repositorios/productos.repo";
import { actualizarEstadoVenta, crearVenta, eliminarVenta, listarVentas, resumenVentas } from "../db/repositorios/ventas.repo";
import { crearLead } from "../negocio";

let tablon: ProductoModel;
let clavos: ProductoModel;

beforeEach(async () => {
  await contarLeads(); // crea las tablas
  await db.delete(ventas);
  await db.delete(productos);
  tablon = await crearProducto({ nombre: "Tablón", precio: 2000, stock: 10 });
  clavos = await crearProducto({ nombre: "Clavos", precio: 50, stock: 2 });
});

const stockDe = async (p: ProductoModel) => (await listarProductos()).find((x) => x.id === p.id)?.stock;

const peticion = (metodo: string, cuerpo: unknown) =>
  new Request("http://localhost:8000/api/ventas", { method: metodo, headers: { "Content-Type": "application/json" }, body: JSON.stringify(cuerpo) });

describe("crear una venta", () => {
  it("calcula el total con los precios de la base de datos y descuenta el stock", async () => {
    const v = await crearVenta({ clienteNombre: "Ana", estado: "pendiente_pago", items: [{ productoId: tablon.id, cantidad: 3 }, { productoId: clavos.id, cantidad: 2 }] });
    expect(v).toMatchObject({ total: 6100, estado: "pendiente_pago", pagadoEn: null });
    expect(await stockDe(tablon)).toBe(7);
    expect(await stockDe(clavos)).toBe(0);
    expect((await listarVentas())[0].items).toHaveLength(2);
  });

  it("el precio que mande el navegador no cuenta", async () => {
    const r = await POST(peticion("POST", { clienteNombre: "Ana", total: 1, items: [{ productoId: tablon.id, cantidad: 1, precio: 1, precioUnitario: 1 }] }));
    expect(r.status).toBe(201);
    expect((await r.json()).venta).toMatchObject({ total: 2000 });
  });

  it("sin stock de uno de los productos no se guarda nada", async () => {
    const items = [{ productoId: tablon.id, cantidad: 1 }, { productoId: clavos.id, cantidad: 3 }];
    const r = await POST(peticion("POST", { clienteNombre: "Ana", items }));
    expect(r.status).toBe(400);
    expect(await r.json()).toEqual({ ok: false, error: "No hay stock suficiente de Clavos: quedan 2" });
    expect(await stockDe(tablon)).toBe(10);
    expect(await listarVentas()).toEqual([]);
  });

  it("ni de un producto que no existe, ni inactivo, ni con una cantidad que no vale", async () => {
    const inactivo = await crearProducto({ nombre: "Viejo", precio: 1, stock: 5, activo: false });
    await expect(crearVenta({ clienteNombre: "Ana", items: [{ productoId: "nada", cantidad: 1 }] })).rejects.toThrow("no encontrado");
    await expect(crearVenta({ clienteNombre: "Ana", items: [{ productoId: inactivo.id, cantidad: 1 }] })).rejects.toThrow("no está activo");
    for (const cantidad of [0, -1, 1.5]) {
      await expect(crearVenta({ clienteNombre: "Ana", items: [{ productoId: tablon.id, cantidad }] })).rejects.toThrow("cantidad");
    }
    expect(await stockDe(tablon)).toBe(10);
  });

  it("varias ventas a la vez no venden más de lo que hay", async () => {
    const intentos = await Promise.allSettled(Array.from({ length: 5 }, () => crearVenta({ clienteNombre: "Ana", items: [{ productoId: clavos.id, cantidad: 1 }] })));
    expect(intentos.filter((i) => i.status === "fulfilled")).toHaveLength(2);
    expect(await stockDe(clavos)).toBe(0);
  });
});

describe("cambiar y borrar una venta", () => {
  const vender = (estado: "pendiente_pago" | "pagada" = "pendiente_pago") => crearVenta({ clienteNombre: "Ana", estado, items: [{ productoId: tablon.id, cantidad: 4 }] });

  it("marcarla pagada guarda la fecha y no vuelve a tocar el stock", async () => {
    const v = await vender();
    const pagada = await actualizarEstadoVenta(v.id, "pagada");
    expect(pagada?.pagadoEn).toBeGreaterThan(0);
    expect((await actualizarEstadoVenta(v.id, "pagada"))?.pagadoEn).toBe(pagada?.pagadoEn);
    expect(await stockDe(tablon)).toBe(6);
    expect(await resumenVentas()).toEqual({ totalVentas: 1, ingresosPagados: 8000, pendienteCobro: 0 });
  });

  it("cancelarla devuelve el stock una sola vez, y recuperarla lo descuenta si queda", async () => {
    const v = await vender();
    await Promise.all([actualizarEstadoVenta(v.id, "cancelada"), actualizarEstadoVenta(v.id, "cancelada")]);
    expect(await stockDe(tablon)).toBe(10);
    await crearVenta({ clienteNombre: "Luis", items: [{ productoId: tablon.id, cantidad: 8 }] });
    const r = await PATCH(peticion("PATCH", { id: v.id, estado: "pagada" }));
    expect(r.status).toBe(400);
    expect((await r.json()).error).toContain("quedan 2");
    expect((await listarVentas({ estado: "cancelada" })).map((x) => x.id)).toEqual([v.id]);
  });

  it("borrar una pendiente devuelve el stock; una pagada, no", async () => {
    expect(await eliminarVenta((await vender()).id)).toBe(true);
    expect(await stockDe(tablon)).toBe(10);
    expect(await eliminarVenta((await vender("pagada")).id)).toBe(true);
    expect(await stockDe(tablon)).toBe(6);
    expect(await eliminarVenta("nada")).toBe(false);
  });

  it("GET con leadId trae solo las de ese cliente", async () => {
    const lead = crearLead({ telefono: "34612345678", perfilId: "p", perfilNombre: "P", nombre: "Ana", origen: "manual" });
    await guardarMutaciones([{ t: "lead", lead }]);
    const suya = await crearVenta({ leadId: lead.id, clienteNombre: "Ana", items: [{ productoId: tablon.id, cantidad: 1 }] });
    await vender();
    const r = await GET(new Request(`http://localhost:8000/api/ventas?leadId=${encodeURIComponent(lead.id)}`));
    expect((await r.json()).ventas.map((v: { id: string }) => v.id)).toEqual([suya.id]);
  });
});
