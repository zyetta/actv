import {
	bigint,
	customType,
	index,
	integer,
	pgTable,
	primaryKey,
	text,
	timestamp,
	unique,
} from "drizzle-orm/pg-core";
import { organization, user } from "./auth-schema.ts";

export * from "./auth-schema.ts";

const bytea = customType<{ data: Uint8Array; driverData: Uint8Array }>({
	dataType: () => "bytea",
});

export const workspaces = pgTable(
	"workspaces",
	{
		id: text().primaryKey(),
		orgId: text()
			.notNull()
			.references(() => organization.id, { onDelete: "cascade" }),
		ownerUserId: text().references(() => user.id, { onDelete: "cascade" }),
		name: text().notNull(),
		description: text().notNull().default(""),
		createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
	},
	(table) => [
		unique("workspaces_org_name").on(table.orgId, table.name),
		index("workspaces_owner_idx").on(table.ownerUserId),
	],
);

export const fileReads = pgTable(
	"file_reads",
	{
		workspaceId: text()
			.notNull()
			.references(() => workspaces.id, { onDelete: "cascade" }),
		path: text().notNull(),
		readerKey: text().notNull(),
		hash: text().notNull(),
		readAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
	},
	(table) => [
		primaryKey({ columns: [table.workspaceId, table.path, table.readerKey] }),
	],
);

export const orgSettings = pgTable("org_settings", {
	orgId: text()
		.primaryKey()
		.references(() => organization.id, { onDelete: "cascade" }),
	scratchDays: integer().notNull().default(30),
});

export const workspaceFiles = pgTable(
	"workspace_files",
	{
		workspaceId: text()
			.notNull()
			.references(() => workspaces.id, { onDelete: "cascade" }),
		path: text().notNull(),
		content: bytea().notNull(),
		size: integer().notNull(),
		hash: text().notNull(),
	},
	(table) => [primaryKey({ columns: [table.workspaceId, table.path] })],
);

export const workspaceVersions = pgTable(
	"workspace_versions",
	{
		id: text().primaryKey(),
		seq: bigint({ mode: "number" }).generatedAlwaysAsIdentity().notNull(),
		workspaceId: text()
			.notNull()
			.references(() => workspaces.id, { onDelete: "cascade" }),
		at: timestamp({ withTimezone: true }).notNull().defaultNow(),
		author: text().notNull(),
		source: text().notNull(),
		summary: text().notNull(),
	},
	(table) => [
		index("workspace_versions_ws_seq_idx").on(table.workspaceId, table.seq),
	],
);

export const fileRevisions = pgTable(
	"file_revisions",
	{
		versionId: text()
			.notNull()
			.references(() => workspaceVersions.id, { onDelete: "cascade" }),
		workspaceId: text()
			.notNull()
			.references(() => workspaces.id, { onDelete: "cascade" }),
		path: text().notNull(),
		content: bytea(),
	},
	(table) => [
		primaryKey({ columns: [table.versionId, table.path] }),
		index("file_revisions_ws_path_idx").on(table.workspaceId, table.path),
	],
);

export const authLimits = pgTable("auth_limits", {
	key: text().primaryKey(),
	windowStart: timestamp({ withTimezone: true }).notNull(),
	count: integer().notNull(),
});
