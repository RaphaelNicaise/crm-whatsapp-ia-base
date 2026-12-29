"use client";

import { CheckCircle, Minus, Plus, ShoppingBag, XCircle } from "lucide-react";
import { useCallback, useEffect, useState, type JSX } from "react";

interface Producto {
  id: string;
  nombre: string;
  precio: number;
  stock: number;
}

interface Venta {
  id: string;
  estado: "borrador" | "pendiente_pago" | "pagada" | "cancelada";
  total: number;
}

const ETIQUETA_ESTADO: Record<Venta["estado"], string> = {
  borrador: "Borrador",
  pendiente_pago: "Pendiente de pago",
  pagada: "Pagada",
  cancelada: "Cancelada",
};

const SIN_CONEXION = "No se ha podido conectar con el CRM";
const BOTON_CANTIDAD = "p-1 rounded bg-neutral-100 hover:bg-neutral-200 text-neutral-700 disabled:opacity-40";

/** El error que haya dado la API de ventas, o null si ha ido bien. */
async function enviarVenta(metodo: "POST" | "PATCH", cuerpo: object): Promise<string | null> {
  try {
    const r = await fetch("/api/ventas", { method: metodo, headers: { "Content-Type": "application/json" }, body: JSON.stringify(cuerpo) });
    if (r.ok) return null;
    const d = (await r.json().catch(() => null)) as { error?: string } | null;
    return d?.error ?? "No se ha podido guardar la venta";
  } catch {
    return SIN_CONEXION;
  }
}

export function WidgetVentaLead({ leadId, nombre }: { leadId: string; nombre: string }): JSX.Element {
  const [productos, setProductos] = useState<Producto[]>([]);
  const [ventas, setVentas] = useState<Venta[]>([]);
  const [seleccionados, setSeleccionados] = useState<Record<string, number>>({});
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const leer = useCallback(async () => {
    const [rP, rV] = await Promise.all([
      fetch("/api/productos?estado=activos", { cache: "no-store" }),
      fetch(`/api/ventas?leadId=${encodeURIComponent(leadId)}`, { cache: "no-store" }),
    ]);
    if (!rP.ok || !rV.ok) throw new Error("sin datos");
    const [dP, dV] = (await Promise.all([rP.json(), rV.json()])) as [{ productos?: Producto[] }, { ventas?: Venta[] }];
    return { productos: dP.productos ?? [], ventas: dV.ventas ?? [] };
  }, [leadId]);

  const cargar = useCallback(
    async (vigente: () => boolean = () => true) => {
      try {
        const d = await leer();
        if (!vigente()) return;
        setProductos(d.productos);
        setVentas(d.ventas);
      } catch {
        if (vigente()) setError(SIN_CONEXION);
      }
    },
    [leer],
  );

  useEffect(() => {
    // Al pasar a otro cliente, nada del anterior: ni lo elegido ni una respuesta que llegue tarde.
    let vivo = true;
    setSeleccionados({});
    setVentas([]);
    setError(null);
    void cargar(() => vivo);
    return () => {
      vivo = false;
    };
  }, [cargar]);

  const total = productos.reduce((suma, p) => suma + p.precio * (seleccionados[p.id] ?? 0), 0);
  const hayAlgo = productos.some((p) => (seleccionados[p.id] ?? 0) > 0);

  const ajustar = (p: Producto, delta: number) => {
    setSeleccionados((previo) => ({ ...previo, [p.id]: Math.max(0, Math.min(p.stock, (previo[p.id] ?? 0) + delta)) }));
  };

  const guardar = async (metodo: "POST" | "PATCH", cuerpo: object) => {
    setCargando(true);
    setError(null);
    const fallo = await enviarVenta(metodo, cuerpo);
    if (fallo) setError(fallo);
    else if (metodo === "POST") setSeleccionados({});
    // También si falla: puede ser que otra venta se haya llevado el stock.
    await cargar();
    setCargando(false);
  };

  const crearPresupuesto = () => {
    const items = productos.map((p) => ({ productoId: p.id, cantidad: seleccionados[p.id] ?? 0 })).filter((i) => i.cantidad > 0);
    return guardar("POST", { leadId, clienteNombre: nombre.trim() || "Cliente directo", estado: "pendiente_pago", items });
  };

  return (
    <div className="border border-linea rounded-xl p-3 bg-fondo/50 space-y-3 mt-3">
      <div className="flex items-center justify-between">
        <h4 className="text-xs font-semibold flex items-center gap-1.5 text-principal">
          <ShoppingBag className="w-3.5 h-3.5 text-emerald-600" />
          Cotización / Venta Rápida
        </h4>
        <span className="text-xs font-bold text-principal">Total: ${total.toLocaleString()}</span>
      </div>

      {productos.length > 0 ? (
        <div className="max-h-36 overflow-y-auto space-y-1">
          {productos.map((prod) => {
            const cantidad = seleccionados[prod.id] ?? 0;
            return (
              <div key={prod.id} className="flex items-center justify-between gap-2 bg-fondo p-2 rounded border border-linea text-xs">
                <span className="min-w-0 flex-1 truncate">
                  {prod.nombre} (${prod.precio.toLocaleString()} · stock {prod.stock})
                </span>
                <div className="flex shrink-0 items-center gap-1">
                  {cantidad > 0 && (
                    <>
                      <button type="button" onClick={() => ajustar(prod, -1)} aria-label={`Quitar ${prod.nombre}`} className={BOTON_CANTIDAD}>
                        <Minus className="w-3 h-3" />
                      </button>
                      <span className="w-5 text-center font-medium tabular-nums">{cantidad}</span>
                    </>
                  )}
                  <button
                    type="button"
                    disabled={cantidad >= prod.stock}
                    onClick={() => ajustar(prod, 1)}
                    aria-label={`Añadir ${prod.nombre}`}
                    className={BOTON_CANTIDAD}
                  >
                    <Plus className="w-3 h-3" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <p className="text-[11px] text-secundario">No hay productos cargados en catálogo.</p>
      )}

      {error && (
        <p role="alert" className="text-[11px] text-error-texto">
          {error}
        </p>
      )}

      {hayAlgo && (
        <button
          type="button"
          disabled={cargando}
          onClick={() => void crearPresupuesto()}
          className="w-full py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white font-medium rounded-lg text-xs flex items-center justify-center gap-1.5 transition-colors disabled:opacity-50"
        >
          <CheckCircle className="w-3.5 h-3.5" />
          {cargando ? "Guardando..." : "Confirmar Cotización"}
        </button>
      )}

      {ventas.length > 0 && (
        <div className="space-y-1.5 border-t border-linea pt-2">
          <p className="text-[11px] font-medium text-secundario">Ventas de este cliente</p>
          {ventas.map((v) => (
            <div key={v.id} className="flex items-center justify-between gap-2 bg-fondo px-2 py-1.5 rounded border border-linea text-xs">
              <span className="min-w-0 truncate">
                <span className="font-medium tabular-nums">${v.total.toLocaleString()}</span>
                <span className="ml-1.5 text-[11px] text-secundario">{ETIQUETA_ESTADO[v.estado] ?? v.estado}</span>
              </span>
              {v.estado === "pendiente_pago" && (
                <div className="flex shrink-0 items-center gap-1">
                  <button
                    type="button"
                    disabled={cargando}
                    onClick={() => void guardar("PATCH", { id: v.id, estado: "pagada" })}
                    title="Marcar como pagada"
                    aria-label="Marcar como pagada"
                    className="p-1 rounded text-ok-texto hover:bg-ok/10 disabled:opacity-40"
                  >
                    <CheckCircle className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    disabled={cargando}
                    onClick={() => void guardar("PATCH", { id: v.id, estado: "cancelada" })}
                    title="Cancelar la venta"
                    aria-label="Cancelar la venta"
                    className="p-1 rounded text-error-texto hover:bg-error/10 disabled:opacity-40"
                  >
                    <XCircle className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
