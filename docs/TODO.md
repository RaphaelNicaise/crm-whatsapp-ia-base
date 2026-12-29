# Roadmap y Features Pendientes (`TODO`)

> **Completado recientemente:** Módulo de Catálogo de Productos, Control de Stock, Cotizaciones, Gestión de Ventas (migrado a `docs/FEATURES.md`).



&nbsp;

Lista de funcionalidades, integraciones y mejoras técnicas planificadas para evolucionar el CRM hacia un producto de agencia / SaaS completo.

---

## 1. Servidor MCP (Model Context Protocol) — *Implementado en Base*
Permitir gestionar el CRM, consultar leads, responder mensajes y ajustar el comportamiento del bot directamente desde **Claude Desktop, Cursor, Antigravity o cualquier agente compatible con MCP**.

- [x] Instalar `@modelcontextprotocol/sdk` y crear el servidor MCP (`lib/mcp/server.ts` y endpoint `/api/mcp` con autenticación Bearer Token `MCP_TOKEN` y acceso habilitado en `lib/acceso.ts`).
- [x] **Tools de Lectura (CRM & Analítica):**
  - [x] `listar_leads`: Filtrar clientes por estado (`nuevo`, `conversacion`, `visita`, `persona`, `spam`) o usuario asignado.
  - [x] `ver_conversacion`: Leer ficha, cita y el historial completo de chat de un cliente.
  - [x] `ver_agenda`: Consultar turnos reservados y huecos disponibles.
  - [x] `ver_consumo_ia`: Consultar tokens gastados y costo acumulado en USD desde la tabla `consumo_ia` de Drizzle.
  - [x] `listar_productos` / `listar_ventas` / `listar_usuarios`.
- [x] **Tools de Acción (Operación):**
  - [x] `enviar_whatsapp`: Enviar un mensaje manual desde Claude al WhatsApp de un cliente (verificando `silenciadoEn`).
  - [x] `asignar_lead`: Asignar un lead a un operador o dejarlo sin asignar.
  - [x] `crear_producto` / `registrar_venta` (con descuento de stock).
  - [ ] `cambiar_etapa_lead`: Pasar un lead a humano, cerrarlo o devolverlo al asistente.
  - [ ] `agendar_o_anular_cita`: Crear, modificar o cancelar turnos en la agenda.
- [x] **Tools de Configuración del Bot:**
  - [x] `leer_instrucciones` / `actualizar_instrucciones`: Consultar y modificar `agente.md` en vivo mediante escritura atómica (`escribirAgente`).

---

## 2. Interfaz Multimodelo y Dashboard de Consumo IA
Ya tenemos el backend con OpenAI, Gemini, Claude y la tabla `consumo_ia` en Drizzle; falta exponerlo visualmente en el panel.

- [x] Agregar en **Ajustes → Tu asistente** el selector visual para elegir entre `GPT-4o Mini`, `Gemini 2.0 Flash`, `Claude Haiku` y `Claude Sonnet` mostrando el costo por millón de tokens y recomendación de uso.
- [x] Permitir pegar y validar `OPENAI_API_KEY` y `GEMINI_API_KEY` directamente desde **Ajustes → Conexiones**.
- [ ] Crear widget en **Hoy / Ajustes** mostrando el consumo mensual (conversaciones atendidas, tokens usados y costo en USD) + link directo a la recarga/Auto-topup del proveedor.
- [ ] Agregar modo "Gestionado por Agencia" (variable de entorno) que oculte las API Keys cuando el servicio sea *Todo Incluido*.

---

## 3. Automatizaciones y Canales de Notificación
- [ ] **Comprobantes de pago por WhatsApp:** Leer con IA la imagen del cliente y proponer el cobro en la ficha. Una captura se falsifica con facilidad: que lo confirme una persona antes de marcar la venta como pagada.
- [ ] **Alertas por Telegram Bot:** Enviar aviso gratuito al celular del comercial/dueño cuando un cliente pasa a *"Te toca a ti"* (alternativa sin costo a la plantilla paga de WhatsApp).
- [ ] **Recordatorios automáticos pre-cita:** Job programado (24h o 2h antes del turno) enviando plantilla de confirmación por WhatsApp para reducir ausencias.
- [ ] **Sincronización con Google Calendar:** Reflejar automáticamente los turnos agendados por la IA en el calendario de Google del cliente y bloquear horarios ocupados manualmente.

---

## 4. Arquitectura, Clean Code y Escalabilidad (Fase Agencia / SaaS)
- [ ] **Reorganizar subcarpetas por dominio:**
  - `lib/` ➔ `lib/ai/`, `lib/whatsapp/`, `lib/crm/`, `lib/auth/`, `lib/db/`.
  - `cliente/` ➔ `cliente/vistas/`, `cliente/componentes/`, `cliente/ui/`.
- [ ] **Migración total a Drizzle ORM:** Reemplazar progresivamente las consultas SQL crudas de `lib/bd.ts` hacia repositorios tipados con Drizzle.
- [ ] **Limpieza de imagen de producción:** Retirar `PGlite`, `ngrok` y `Baileys (modo prueba)` cuando se opere 100% sobre Docker + PostgreSQL + Caddy.
- [ ] **Desacoplar vocabulario regional:** Adaptar los textos y presets base al español neutro / Latinoamérica (limpiando referencias heredadas a "piso/reformas/España").
- [ ] **Multi-usuario y Roles:** Permitir múltiples asesores/vendedores con login individual y asignación automática de leads por zona o especialidad.
