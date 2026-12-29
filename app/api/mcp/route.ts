import { createHash, timingSafeEqual } from "node:crypto";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { crearServidorMcp } from "@/lib/mcp/server";

export const dynamic = "force-dynamic";

const huella = (texto: string) => createHash("sha256").update(texto).digest();

function autorizado(request: Request): boolean {
  const tokenEsperado = process.env.MCP_TOKEN?.trim();
  const enServidor = Boolean(process.env.CRM_DOMINIO?.trim());
  if (!tokenEsperado) return !enServidor; // En modo servidor exige MCP_TOKEN; en local sin token permite acceso directo
  // Las huellas miden siempre lo mismo: el tiempo de la comparación no dice nada del token.
  return timingSafeEqual(huella(request.headers.get("authorization") ?? ""), huella(`Bearer ${tokenEsperado}`));
}

async function manejarMcp(request: Request): Promise<Response> {
  if (!autorizado(request)) {
    return Response.json({ error: "No autorizado: falta MCP_TOKEN válido" }, { status: 401 });
  }

  const transport = new WebStandardStreamableHTTPServerTransport({
    sessionIdGenerator: undefined, // Stateless para compatibilidad serverless/Next.js
  });
  const server = crearServidorMcp();
  await server.connect(transport);
  return transport.handleRequest(request);
}

export async function GET(request: Request) {
  return manejarMcp(request);
}

export async function POST(request: Request) {
  return manejarMcp(request);
}

export async function DELETE(request: Request) {
  return manejarMcp(request);
}
