import { afterEach, describe, expect, it, vi } from "vitest";
import { POST } from "../../app/api/mcp/route";
import { guardarMutaciones, leerLead } from "../bd";
import { crearLead } from "../negocio";
import * as whatsapp from "../whatsapp";

function peticionMcp(cuerpo: unknown, cabeceras: Record<string, string> = {}): Request {
  return new Request("http://localhost:8000/api/mcp", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      accept: "application/json, text/event-stream",
      ...cabeceras,
    },
    body: JSON.stringify(cuerpo),
  });
}

describe("/api/mcp", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it("devuelve 401 si MCP_TOKEN está configurado y falta Authorization o es inválido", async () => {
    vi.stubEnv("MCP_TOKEN", "secreto-mcp");
    const sinHeader = await POST(peticionMcp({ jsonrpc: "2.0", id: 1, method: "initialize" }));
    expect(sinHeader.status).toBe(401);

    const malToken = await POST(
      peticionMcp({ jsonrpc: "2.0", id: 1, method: "initialize" }, { authorization: "Bearer incorrecto" }),
    );
    expect(malToken.status).toBe(401);
  });

  it("devuelve 401 en modo servidor (CRM_DOMINIO) si MCP_TOKEN no está configurado", async () => {
    vi.stubEnv("CRM_DOMINIO", "crm.prueba.test");
    vi.stubEnv("MCP_TOKEN", "");
    const res = await POST(peticionMcp({ jsonrpc: "2.0", id: 1, method: "initialize" }));
    expect(res.status).toBe(401);
  });

  it("responde initialize y tools/list con las 13 herramientas registradas cuando está autorizado", async () => {
    vi.stubEnv("MCP_TOKEN", "secreto-mcp");
    vi.stubEnv("CRM_DOMINIO", "crm.prueba.test");

    const init = await POST(
      peticionMcp(
        {
          jsonrpc: "2.0",
          id: 1,
          method: "initialize",
          params: {
            protocolVersion: "2025-03-26",
            capabilities: {},
            clientInfo: { name: "vitest", version: "1.0.0" },
          },
        },
        { authorization: "Bearer secreto-mcp" },
      ),
    );
    expect(init.status).toBe(200);

    const lista = await POST(
      peticionMcp(
        { jsonrpc: "2.0", id: 2, method: "tools/list", params: {} },
        { authorization: "Bearer secreto-mcp" },
      ),
    );
    expect(lista.status).toBe(200);
    const texto = await lista.text();
    for (const tool of [
      "listar_leads",
      "ver_conversacion",
      "asignar_lead",
      "ver_agenda",
      "enviar_whatsapp",
      "listar_productos",
      "crear_producto",
      "listar_ventas",
      "registrar_venta",
      "ver_consumo_ia",
      "leer_instrucciones",
      "actualizar_instrucciones",
      "listar_usuarios",
    ]) {
      expect(texto).toContain(tool);
    }
  });

  it("enviar_whatsapp lo deja en la conversación, y respeta el silencio aunque el teléfono venga con «+» y espacios", async () => {
    const lead = crearLead({ telefono: "34612345678", perfilId: "p", perfilNombre: "P", nombre: "Ana", origen: "whatsapp" });
    await guardarMutaciones([{ t: "lead", lead }]);
    const enviar = vi.spyOn(whatsapp, "enviarTexto").mockResolvedValue("wamid.mcp-1");
    const llamar = async () => {
      const r = await POST(
        peticionMcp({ jsonrpc: "2.0", id: 3, method: "tools/call", params: { name: "enviar_whatsapp", arguments: { telefono: "+34 612 345 678", mensaje: "Ya está listo" } } }),
      );
      return r.text();
    };
    expect(await llamar()).toContain("Mensaje enviado");
    expect(enviar).toHaveBeenCalledWith("34612345678", "Ya está listo");
    expect((await leerLead(lead.id))?.mensajes).toEqual([
      expect.objectContaining({ id: "wamid.mcp-1", de: "agente", texto: "Ya está listo", manual: true, entrega: "enviado" }),
    ]);

    await guardarMutaciones([{ t: "silencio", leadId: lead.id, ts: Date.now() }]);
    expect(await llamar()).toContain("no recibir más mensajes");
    expect(enviar).toHaveBeenCalledTimes(1);
  });
});
