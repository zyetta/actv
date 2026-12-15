CREATE TABLE "file_revisions" (
	"versionId" text NOT NULL,
	"workspaceId" text NOT NULL,
	"path" text NOT NULL,
	"content" "bytea",
	CONSTRAINT "file_revisions_versionId_path_pk" PRIMARY KEY("versionId","path")
);
--> statement-breakpoint
CREATE TABLE "workspace_files" (
	"workspaceId" text NOT NULL,
	"path" text NOT NULL,
	"content" "bytea" NOT NULL,
	"size" integer NOT NULL,
	"hash" text NOT NULL,
	CONSTRAINT "workspace_files_workspaceId_path_pk" PRIMARY KEY("workspaceId","path")
);
--> statement-breakpoint
CREATE TABLE "workspace_versions" (
	"id" text PRIMARY KEY NOT NULL,
	"seq" bigint GENERATED ALWAYS AS IDENTITY (sequence name "workspace_versions_seq_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"workspaceId" text NOT NULL,
	"at" timestamp with time zone DEFAULT now() NOT NULL,
	"author" text NOT NULL,
	"source" text NOT NULL,
	"summary" text NOT NULL
);
--> statement-breakpoint
ALTER TABLE "file_revisions" ADD CONSTRAINT "file_revisions_versionId_workspace_versions_id_fk" FOREIGN KEY ("versionId") REFERENCES "public"."workspace_versions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "file_revisions" ADD CONSTRAINT "file_revisions_workspaceId_workspaces_id_fk" FOREIGN KEY ("workspaceId") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "workspace_files" ADD CONSTRAINT "workspace_files_workspaceId_workspaces_id_fk" FOREIGN KEY ("workspaceId") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "workspace_versions" ADD CONSTRAINT "workspace_versions_workspaceId_workspaces_id_fk" FOREIGN KEY ("workspaceId") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "file_revisions_ws_path_idx" ON "file_revisions" USING btree ("workspaceId","path");--> statement-breakpoint
CREATE INDEX "workspace_versions_ws_seq_idx" ON "workspace_versions" USING btree ("workspaceId","seq");