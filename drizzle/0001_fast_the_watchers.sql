-- Se puede aplicar también sobre una base de datos que ya creó lib/bd.ts: cada paso mira antes si hace falta.
CREATE TABLE IF NOT EXISTS "consumo_ia" (
	"id" text PRIMARY KEY NOT NULL,
	"lead_id" text,
	"proveedor" text NOT NULL,
	"modelo" text NOT NULL,
	"tokens_entrada" integer NOT NULL,
	"tokens_salida" integer NOT NULL,
	"costo_usd" text NOT NULL,
	"creado_en" bigint NOT NULL
);
--> statement-breakpoint
DO $$ BEGIN
	IF NOT EXISTS (
		SELECT 1 FROM pg_constraint c JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = ANY (c.conkey)
		WHERE c.contype = 'f' AND c.conrelid = '"consumo_ia"'::regclass AND c.confrelid = '"leads"'::regclass AND a.attname = 'lead_id'
	) THEN
		ALTER TABLE "consumo_ia" ADD CONSTRAINT "consumo_ia_lead_id_leads_id_fk" FOREIGN KEY ("lead_id") REFERENCES "public"."leads"("id") ON DELETE set null ON UPDATE no action;
	END IF;
END $$;