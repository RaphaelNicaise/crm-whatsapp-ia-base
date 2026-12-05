import { afterEach, describe, expect, it, vi } from "vitest";
import { POST } from "../../app/api/mcp/route";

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
});
