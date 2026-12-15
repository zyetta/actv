import { type Db, member, organization, workspaces } from "@actv/db";
import { and, asc, eq, isNull, or } from "drizzle-orm";
import { slugify } from "../owner.ts";
import { defaultFiles } from "./defaults.ts";
import type { WorkspaceStore } from "./store.ts";

export const WORKSPACE_NAME = /^[a-z0-9][a-z0-9-]{0,39}$/;
// just-bash serves these top-level folders itself, so an org slug must not collide with them.
const RESERVED_SLUGS = new Set([
	"bin",
	"dev",
	"proc",
	"usr",
	"tmp",
	"home",
	"etc",
	"sys",
	"var",
]);

export const isSafeOrgSlug = (slug: string) =>
	WORKSPACE_NAME.test(slug) && !RESERVED_SLUGS.has(slug);

export interface Workspace {
	id: string;
	orgId: string;
	orgSlug: string;
	name: string;
	description: string;
	private: boolean;
}

export class WorkspaceNameError extends Error {}

const columns = {
	id: workspaces.id,
	orgId: workspaces.orgId,
	orgSlug: organization.slug,
	name: workspaces.name,
	description: workspaces.description,
	ownerUserId: workspaces.ownerUserId,
};

type Row = { ownerUserId: string | null } & Omit<Workspace, "private">;
const toWorkspace = ({ ownerUserId, ...row }: Row): Workspace => ({
	...row,
	private: ownerUserId !== null,
});

async function byId(db: Db, id: string): Promise<Workspace> {
	const [row] = await db
		.select(columns)
		.from(workspaces)
		.innerJoin(organization, eq(organization.id, workspaces.orgId))
		.where(eq(workspaces.id, id));
	if (!row) throw new Error(`no workspace ${id}`);
	return toWorkspace(row);
}

export async function createWorkspace(
	db: Db,
	store: WorkspaceStore,
	orgId: string,
	input: { name: string; description: string; ownerUserId?: string },
): Promise<Workspace> {
	if (!WORKSPACE_NAME.test(input.name))
		throw new WorkspaceNameError(
			"A workspace name is 1 to 40 lowercase letters, digits or dashes, starting with a letter or digit.",
		);
	const id = crypto.randomUUID();
	const inserted = await db
		.insert(workspaces)
		.values({
			id,
			orgId,
			name: input.name,
			description: input.description,
			ownerUserId: input.ownerUserId ?? null,
		})
		.onConflictDoNothing()
		.returning({ id: workspaces.id });
	if (inserted.length === 0)
		throw new WorkspaceNameError("That name is taken in this org.");
	await store.init(id);
	const encoder = new TextEncoder();
	await store.commit(
		id,
		Object.entries(defaultFiles(input.name)).map(([path, text]) => ({
			kind: "write" as const,
			path,
			content: encoder.encode(text),
		})),
		{ source: "actv", author: "actv", summary: "create workspace" },
	);
	return byId(db, id);
}

export async function visibleWorkspaces(
	db: Db,
	userId: string,
): Promise<Workspace[]> {
	const rows = await db
		.select(columns)
		.from(workspaces)
		.innerJoin(organization, eq(organization.id, workspaces.orgId))
		.innerJoin(
			member,
			and(
				eq(member.organizationId, workspaces.orgId),
				eq(member.userId, userId),
			),
		)
		.where(
			or(isNull(workspaces.ownerUserId), eq(workspaces.ownerUserId, userId)),
		)
		.orderBy(asc(organization.slug), asc(workspaces.name));
	return rows.map(toWorkspace);
}

export async function ensurePrivateWorkspace(
	db: Db,
	store: WorkspaceStore,
	orgId: string,
	user: { id: string; name: string },
): Promise<Workspace> {
	const [existing] = await db
		.select({ id: workspaces.id })
		.from(workspaces)
		.where(
			and(eq(workspaces.orgId, orgId), eq(workspaces.ownerUserId, user.id)),
		)
		.limit(1);
	if (existing) return byId(db, existing.id);
	const base = slugify(user.name, 36) || "me";
	for (let n = 1; ; n++) {
		const name = n === 1 ? base : `${base}-${n}`;
		try {
			return await createWorkspace(db, store, orgId, {
				name,
				description: `${user.name}'s scratchpad`,
				ownerUserId: user.id,
			});
		} catch (error) {
			if (!(error instanceof WorkspaceNameError) || n > 50) throw error;
		}
	}
}

export async function updateWorkspace(
	db: Db,
	id: string,
	input: { description: string },
): Promise<Workspace> {
	await db
		.update(workspaces)
		.set({ description: input.description })
		.where(eq(workspaces.id, id));
	return byId(db, id);
}

export async function deleteWorkspace(
	db: Db,
	store: WorkspaceStore,
	id: string,
): Promise<void> {
	await db.delete(workspaces).where(eq(workspaces.id, id));
	await store.destroy(id);
}

export async function deletePrivateWorkspaces(
	db: Db,
	store: WorkspaceStore,
	orgId: string,
	userId: string,
): Promise<void> {
	const rows = await db
		.select({ id: workspaces.id })
		.from(workspaces)
		.where(
			and(eq(workspaces.orgId, orgId), eq(workspaces.ownerUserId, userId)),
		);
	for (const row of rows) await deleteWorkspace(db, store, row.id);
}
