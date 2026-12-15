CREATE TABLE "auth_limits" (
	"key" text PRIMARY KEY NOT NULL,
	"windowStart" timestamp with time zone NOT NULL,
	"count" integer NOT NULL
);
