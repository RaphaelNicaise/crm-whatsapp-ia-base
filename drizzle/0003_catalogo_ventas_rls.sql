-- Se puede aplicar también sobre una base de datos que ya creó lib/bd.ts: cada paso mira antes si hace falta.
CREATE TABLE IF NOT EXISTS "lineas_venta" (
	"id" text PRIMARY KEY NOT NULL,
	"venta_id" text NOT NULL,
	"producto_id" text NOT NULL,
	"cantidad" integer DEFAULT 1 NOT NULL,
	"precio_unitario" integer NOT NULL,
	"subtotal" integer NOT NULL
);
--> statement-breakpoint
ALTER TABLE "lineas_venta" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "productos" (
	"id" text PRIMARY KEY NOT NULL,
	"nombre" text NOT NULL,
	"sku" text,
	"descripcion" text,
	"categoria" text,
	"precio" integer NOT NULL,
	"stock" integer DEFAULT 0 NOT NULL,
	"activo" boolean DEFAULT true NOT NULL,
	"creado_en" bigint NOT NULL,
	"actualizado_en" bigint NOT NULL
);
--> statement-breakpoint
ALTER TABLE "productos" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "ventas" (
	"id" text PRIMARY KEY NOT NULL,
	"lead_id" text,
	"cliente_nombre" text DEFAULT 'Cliente directo' NOT NULL,
	"estado" text DEFAULT 'borrador' NOT NULL,
	"metodo_pago" text DEFAULT 'efectivo' NOT NULL,
	"total" integer DEFAULT 0 NOT NULL,
	"notas" text,
	"enlace_pago" text,
	"comprobante_url" text,
	"creado_en" bigint NOT NULL,
	"pagado_en" bigint
);
--> statement-breakpoint
-- Una versión de prueba creó «ventas» sin estas columnas, con el cliente obligatorio y borrándose con él.
ALTER TABLE "ventas" ADD COLUMN IF NOT EXISTS "cliente_nombre" text DEFAULT 'Cliente directo' NOT NULL;--> statement-breakpoint
ALTER TABLE "ventas" ADD COLUMN IF NOT EXISTS "metodo_pago" text DEFAULT 'efectivo' NOT NULL;--> statement-breakpoint
ALTER TABLE "ventas" ALTER COLUMN "lead_id" DROP NOT NULL;--> statement-breakpoint
DO $$ BEGIN
	IF EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'ventas_lead_id_fkey' AND conrelid = '"ventas"'::regclass AND confdeltype <> 'n') THEN
		ALTER TABLE "ventas" DROP CONSTRAINT "ventas_lead_id_fkey";
	END IF;
END $$;--> statement-breakpoint
ALTER TABLE "ventas" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "actividad" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "ajustes" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "consumo_ia" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "leads" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "mensajes" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "mensajes_procesados" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "notas" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "proyectos" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "tareas" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "usuarios" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "visitas" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
DO $$ BEGIN
	IF NOT EXISTS (
		SELECT 1 FROM pg_constraint c JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = ANY (c.conkey)
		WHERE c.contype = 'f' AND c.conrelid = '"lineas_venta"'::regclass AND c.confrelid = '"ventas"'::regclass AND a.attname = 'venta_id'
	) THEN
		ALTER TABLE "lineas_venta" ADD CONSTRAINT "lineas_venta_venta_id_ventas_id_fk" FOREIGN KEY ("venta_id") REFERENCES "public"."ventas"("id") ON DELETE cascade ON UPDATE no action;
	END IF;
END $$;--> statement-breakpoint
DO $$ BEGIN
	IF NOT EXISTS (
		SELECT 1 FROM pg_constraint c JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = ANY (c.conkey)
		WHERE c.contype = 'f' AND c.conrelid = '"lineas_venta"'::regclass AND c.confrelid = '"productos"'::regclass AND a.attname = 'producto_id'
	) THEN
		ALTER TABLE "lineas_venta" ADD CONSTRAINT "lineas_venta_producto_id_productos_id_fk" FOREIGN KEY ("producto_id") REFERENCES "public"."productos"("id") ON DELETE restrict ON UPDATE no action;
	END IF;
END $$;--> statement-breakpoint
DO $$ BEGIN
	IF NOT EXISTS (
		SELECT 1 FROM pg_constraint c JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = ANY (c.conkey)
		WHERE c.contype = 'f' AND c.conrelid = '"ventas"'::regclass AND c.confrelid = '"leads"'::regclass AND a.attname = 'lead_id'
	) THEN
		ALTER TABLE "ventas" ADD CONSTRAINT "ventas_lead_id_leads_id_fk" FOREIGN KEY ("lead_id") REFERENCES "public"."leads"("id") ON DELETE set null ON UPDATE no action;
	END IF;
END $$;