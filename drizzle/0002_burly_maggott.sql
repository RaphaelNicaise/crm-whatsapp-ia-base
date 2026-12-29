-- Se puede aplicar también sobre una base de datos que ya creó lib/bd.ts: cada paso mira antes si hace falta.
CREATE TABLE IF NOT EXISTS "usuarios" (
	"id" text PRIMARY KEY NOT NULL,
	"email" text NOT NULL,
	"nombre" text NOT NULL,
	"password_hash" text NOT NULL,
	"rol" text DEFAULT 'operador' NOT NULL,
	"activo" boolean DEFAULT true NOT NULL,
	"creado_en" bigint NOT NULL,
	CONSTRAINT "usuarios_email_unique" UNIQUE("email")
);
--> statement-breakpoint
ALTER TABLE "leads" ADD COLUMN IF NOT EXISTS "asignado_a" text;--> statement-breakpoint
DO $$ BEGIN
	IF NOT EXISTS (
		SELECT 1 FROM pg_constraint c JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = ANY (c.conkey)
		WHERE c.contype = 'f' AND c.conrelid = '"leads"'::regclass AND c.confrelid = '"usuarios"'::regclass AND a.attname = 'asignado_a'
	) THEN
		ALTER TABLE "leads" ADD CONSTRAINT "leads_asignado_a_usuarios_id_fk" FOREIGN KEY ("asignado_a") REFERENCES "public"."usuarios"("id") ON DELETE set null ON UPDATE no action;
	END IF;
END $$;