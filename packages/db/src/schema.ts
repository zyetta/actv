import {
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
