import { asc, desc, eq, and } from "drizzle-orm";
import { db, leads, mensajes, visitas } from "../index";

export async function asignarLeadUsuario(leadId: string, usuarioId: string | null): Promise<boolean> {
  const res = await db
    .update(leads)
    .set({ asignadoA: usuarioId, actualizadoEn: Date.now() })
    .where(eq(leads.id, leadId))
    .returning({ id: leads.id });
  return res.length > 0;
}

export async function buscarLeadPorTelefono(telefono: string) {
  const [lead] = await db
    .select()
    .from(leads)
    .where(eq(leads.telefono, telefono))
    .orderBy(desc(leads.actualizadoEn))
    .limit(1);
  return lead ?? null;
}

export async function obtenerConversacionLead(leadId: string, limiteMensajes = 100) {
  const [lead] = await db.select().from(leads).where(eq(leads.id, leadId)).limit(1);
  if (!lead) return null;

  const [visita] = await db.select().from(visitas).where(eq(visitas.leadId, leadId)).limit(1);
  const historial = await db
    .select()
    .from(mensajes)
    .where(eq(mensajes.leadId, leadId))
    .orderBy(asc(mensajes.orden))
    .limit(limiteMensajes);

  return {
    lead,
    visita: visita ?? null,
    mensajes: historial,
  };
}

export async function listarLeadsDrizzle(filtros?: {
  estado?: string;
  asignadoA?: string;
  limite?: number;
}) {
  const condiciones = [];
  if (filtros?.estado) condiciones.push(eq(leads.estado, filtros.estado));
  if (filtros?.asignadoA) condiciones.push(eq(leads.asignadoA, filtros.asignadoA));

  return db
    .select()
    .from(leads)
    .where(condiciones.length > 0 ? and(...condiciones) : undefined)
    .orderBy(desc(leads.actualizadoEn))
    .limit(filtros?.limite ?? 50);
}
