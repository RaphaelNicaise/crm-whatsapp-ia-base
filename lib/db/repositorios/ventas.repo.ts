import { randomUUID } from "node:crypto";
import { and, desc, eq, gte, ilike, inArray, or, sql } from "drizzle-orm";
import { db, lineasVenta, productos, ventas, type VentaModel } from "../index";

export type EstadoVenta = "borrador" | "pendiente_pago" | "pagada" | "cancelada";

/** Lo que impide una venta y se le puede contar a quien la hace. Cualquier otro error es del sistema. */
export class ErrorVenta extends Error {}

// Una venta que no está cancelada tiene su stock descontado. Todo lo que cambia el stock va en la misma
// transacción que la venta, y lo comprueba el propio UPDATE: dos ventas a la vez no venden lo mismo.
type Transaccion = Parameters<Parameters<typeof db.transaction>[0]>[0];
type Unidades = { productoId: string; cantidad: number };

/** Siempre en el mismo orden: dos ventas con los mismos productos no se bloquean la una a la otra. */
const enOrden = <T extends Unidades>(lineas: T[]): T[] => [...lineas].sort((a, b) => (a.productoId < b.productoId ? -1 : a.productoId > b.productoId ? 1 : 0));

async function descontarStock(tx: Transaccion, { productoId, cantidad }: Unidades, ahora: number) {
  const [producto] = await tx
    .update(productos)
    .set({ stock: sql`${productos.stock} - ${cantidad}`, actualizadoEn: ahora })
    .where(and(eq(productos.id, productoId), gte(productos.stock, cantidad)))
    .returning();
  if (producto) return producto;
  const [actual] = await tx.select().from(productos).where(eq(productos.id, productoId));
  if (!actual) throw new ErrorVenta(`Producto no encontrado: ${productoId}`);
  throw new ErrorVenta(`No hay stock suficiente de ${actual.nombre}: quedan ${actual.stock}`);
}

async function devolverStock(tx: Transaccion, { productoId, cantidad }: Unidades, ahora: number): Promise<void> {
  await tx
    .update(productos)
    .set({ stock: sql`${productos.stock} + ${cantidad}`, actualizadoEn: ahora })
    .where(eq(productos.id, productoId));
}

async function lineasDe(tx: Transaccion, ventaId: string): Promise<Unidades[]> {
  const lineas = await tx
    .select({ productoId: lineasVenta.productoId, cantidad: lineasVenta.cantidad })
    .from(lineasVenta)
    .where(eq(lineasVenta.ventaId, ventaId));
  return enOrden(lineas);
}

export interface VentaConLineas extends VentaModel {
  items: {
    id: string;
    productoId: string;
    productoNombre: string;
    cantidad: number;
    precioUnitario: number;
    subtotal: number;
  }[];
}

export async function listarVentas(filtros?: {
  leadId?: string;
  buscar?: string;
  estado?: string;
  metodoPago?: string;
}): Promise<VentaConLineas[]> {
  const condiciones = [];
  if (filtros?.leadId) condiciones.push(eq(ventas.leadId, filtros.leadId));
  if (filtros?.estado && filtros.estado !== "todos") {
    condiciones.push(eq(ventas.estado, filtros.estado));
  }
  if (filtros?.metodoPago && filtros.metodoPago !== "todos") {
    condiciones.push(eq(ventas.metodoPago, filtros.metodoPago));
  }
  if (filtros?.buscar?.trim()) {
    const q = `%${filtros.buscar.trim()}%`;
    condiciones.push(or(ilike(ventas.clienteNombre, q), ilike(ventas.notas, q), ilike(ventas.id, q)));
  }

  const lista = await db
    .select()
    .from(ventas)
    .where(condiciones.length > 0 ? and(...condiciones) : undefined)
    .orderBy(desc(ventas.creadoEn))
    .limit(100);

  if (lista.length === 0) return [];

  const ids = lista.map((v) => v.id);
  const filasLineas = await db
    .select({
      id: lineasVenta.id,
      ventaId: lineasVenta.ventaId,
      productoId: lineasVenta.productoId,
      productoNombre: productos.nombre,
      cantidad: lineasVenta.cantidad,
      precioUnitario: lineasVenta.precioUnitario,
      subtotal: lineasVenta.subtotal,
    })
    .from(lineasVenta)
    .innerJoin(productos, eq(lineasVenta.productoId, productos.id))
    .where(inArray(lineasVenta.ventaId, ids));

  const porVenta = new Map<string, VentaConLineas["items"]>();
  for (const l of filasLineas) {
    const arr = porVenta.get(l.ventaId) ?? [];
    arr.push({
      id: l.id,
      productoId: l.productoId,
      productoNombre: l.productoNombre,
      cantidad: l.cantidad,
      precioUnitario: l.precioUnitario,
      subtotal: l.subtotal,
    });
    porVenta.set(l.ventaId, arr);
  }

  return lista.map((v) => ({ ...v, items: porVenta.get(v.id) ?? [] }));
}

/** El precio sale siempre de la base de datos, nunca de quien llama. */
export async function crearVenta(datos: {
  leadId?: string | null;
  clienteNombre: string;
  estado?: EstadoVenta;
  metodoPago?: string;
  notas?: string;
  items: { productoId: string; cantidad: number }[];
}): Promise<VentaConLineas> {
  if (datos.items.length === 0) throw new ErrorVenta("La venta necesita al menos un producto");
  for (const { cantidad } of datos.items) {
    if (!Number.isInteger(cantidad) || cantidad < 1) throw new ErrorVenta("La cantidad tiene que ser un número entero mayor que cero");
  }
  const ahora = Date.now();
  const ventaId = randomUUID();
  const estado = datos.estado ?? "pagada";

  return db.transaction(async (tx) => {
    const items: VentaConLineas["items"] = [];
    for (const item of enOrden(datos.items)) {
      const [previo] = await tx.select().from(productos).where(eq(productos.id, item.productoId));
      if (!previo) throw new ErrorVenta(`Producto no encontrado: ${item.productoId}`);
      if (!previo.activo) throw new ErrorVenta(`${previo.nombre} no está activo`);
      const producto = estado === "cancelada" ? previo : await descontarStock(tx, item, ahora);
      items.push({
        id: randomUUID(),
        productoId: producto.id,
        productoNombre: producto.nombre,
        cantidad: item.cantidad,
        precioUnitario: producto.precio,
        subtotal: producto.precio * item.cantidad,
      });
    }

    const nuevaVenta: VentaModel = {
      id: ventaId,
      leadId: datos.leadId ?? null,
      clienteNombre: datos.clienteNombre.trim() || "Cliente directo",
      estado,
      metodoPago: datos.metodoPago ?? "efectivo",
      total: items.reduce((suma, i) => suma + i.subtotal, 0),
      notas: datos.notas?.trim() || null,
      enlacePago: null,
      comprobanteUrl: null,
      creadoEn: ahora,
      pagadoEn: estado === "pagada" ? ahora : null,
    };
    await tx.insert(ventas).values(nuevaVenta);
    await tx.insert(lineasVenta).values(items.map(({ productoNombre: _, ...linea }) => ({ ...linea, ventaId })));
    return { ...nuevaVenta, items };
  });
}

/** Cancelar devuelve el stock; recuperar una cancelada lo vuelve a descontar, si queda. */
export async function actualizarEstadoVenta(id: string, estado: EstadoVenta): Promise<VentaModel | null> {
  return db.transaction(async (tx) => {
    // Bloqueada hasta el final: cancelarla dos veces a la vez no devuelve el stock dos veces.
    const [actual] = await tx.select().from(ventas).where(eq(ventas.id, id)).for("update");
    if (!actual) return null;
    if (actual.estado === estado) return actual;

    const ahora = Date.now();
    if (estado === "cancelada") {
      for (const linea of await lineasDe(tx, id)) await devolverStock(tx, linea, ahora);
    } else if (actual.estado === "cancelada") {
      for (const linea of await lineasDe(tx, id)) await descontarStock(tx, linea, ahora);
    }
    const [actualizada] = await tx
      .update(ventas)
      .set({ estado, pagadoEn: estado === "pagada" ? ahora : null })
      .where(eq(ventas.id, id))
      .returning();
    return actualizada;
  });
}

/** Borrar una venta sin cobrar devuelve su stock. Una pagada ya se entregó: solo se borra el registro. */
export async function eliminarVenta(id: string): Promise<boolean> {
  return db.transaction(async (tx) => {
    const [actual] = await tx.select().from(ventas).where(eq(ventas.id, id)).for("update");
    if (!actual) return false;
    if (actual.estado === "borrador" || actual.estado === "pendiente_pago") {
      const ahora = Date.now();
      for (const linea of await lineasDe(tx, id)) await devolverStock(tx, linea, ahora);
    }
    await tx.delete(ventas).where(eq(ventas.id, id));
    return true;
  });
}

export async function resumenVentas(): Promise<{
  totalVentas: number;
  ingresosPagados: number;
  pendienteCobro: number;
}> {
  const [row] = await db
    .select({
      totalVentas: sql<number>`count(*)::int`,
      ingresosPagados: sql<number>`coalesce(sum(case when ${ventas.estado} = 'pagada' then ${ventas.total} else 0 end), 0)::int`,
      pendienteCobro: sql<number>`coalesce(sum(case when ${ventas.estado} = 'pendiente_pago' then ${ventas.total} else 0 end), 0)::int`,
    })
    .from(ventas);

  return {
    totalVentas: row?.totalVentas ?? 0,
    ingresosPagados: row?.ingresosPagados ?? 0,
    pendienteCobro: row?.pendienteCobro ?? 0,
  };
}
