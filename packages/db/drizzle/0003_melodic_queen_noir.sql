CREATE TABLE "org_settings" (
	"orgId" text PRIMARY KEY NOT NULL,
	"scratchDays" integer DEFAULT 30 NOT NULL
);
--> statement-breakpoint
ALTER TABLE "org_settings" ADD CONSTRAINT "org_settings_orgId_organization_id_fk" FOREIGN KEY ("orgId") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;