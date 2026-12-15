import { member } from "@actv/db";
import { and, eq } from "drizzle-orm";
import { Hono } from "hono";
import { createMiddleware } from "hono/factory";
import { z } from "zod";
import type { Services } from "./context.ts";
import { paginate } from "./paging.ts";
import { lastScratchExpiry, scratchDays } from "./workspace/expiry.ts";
import { withLocks } from "./workspace/lock.ts";
import { InvalidPathError, normalizePath } from "./workspace/paths.ts";
import { hashOf } from "./workspace/store.ts";
import {
	createWorkspace,
	deleteWorkspace,
	updateWorkspace,
	visibleWorkspaces,
	WorkspaceNameError,
} from "./workspace/workspaces.ts";

type Env = {
	Variables: {
		services: Services;
		userId: string;
		userName: string;
		role: string;
	};
};

const PREVIEW_LIMIT = 512 * 1024;
const WRITE_LIMIT = 1024 * 1024;
const decoder = new TextDecoder();

async function findWorkspace(
	services: Services,
	userId: string,
	orgId: string,
	name: string,
) {
	return (await visibleWorkspaces(services.database.db, userId)).find(
		(w) => w.orgId === orgId && w.name === name,
	);
}

function pathOf(raw: string): string | undefined {
	try {
		return normalizePath(raw);
	} catch (error) {
		if (error instanceof InvalidPathError) return undefined;
		throw error;
	}
}

const savedFile = z.object({
	path: z.string(),
	content: z.string().max(WRITE_LIMIT),
	previous: z.string().nullable(),
});

const newWorkspace = z.object({
	name: z.string().trim(),
	description: z.string().trim().default(""),
	private: z.boolean().default(false),
});

const requireMember = createMiddleware<Env>(async (c, next) => {
	const session = await c.var.services.auth.api.getSession({
		headers: c.req.raw.headers,
	});
	if (!session) return c.json({ error: "Sign in first." }, 401);
	const [membership] = await c.var.services.database.db
		.select({ role: member.role })
		.from(member)
		.where(
			and(
				eq(member.organizationId, c.req.param("orgId") ?? ""),
				eq(member.userId, session.user.id),
			),
		);
	if (!membership) return c.json({ error: "You are not in this org." }, 403);
	c.set("userId", session.user.id);
	c.set("userName", session.user.name);
	c.set("role", membership.role);
	await next();
});

export const workspaceRoutes = new Hono<Env>()
	.use("/:orgId/*", requireMember)
	.get("/:orgId/workspaces", async (c) => {
		const orgId = c.req.param("orgId");
		const { db } = c.var.services.database;
		const days = await scratchDays(db, orgId);
		const all = await Promise.all(
			(await visibleWorkspaces(db, c.var.userId))
				.filter((w) => w.orgId === orgId)
				.map(async (w) =>
					w.private
						? {
								...w,
								expiresAfterDays: days,
								deletesAt:
									(
										await lastScratchExpiry(c.var.services, w.id, days)
									)?.toISOString() ?? null,
							}
						: w,
				),
		);
		const { items, ...page } = paginate(all, c.req.query());
		return c.json({ workspaces: items, scratchDays: days, ...page });
	})
	.get("/:orgId/workspaces/:name/files", async (c) => {
		const { services } = c.var;
		const ws = await findWorkspace(
			services,
			c.var.userId,
			c.req.param("orgId"),
			c.req.param("name"),
		);
		if (!ws) return c.json({ error: "No such workspace." }, 404);
		const changed = await services.store.lastChanged(ws.id);
		const files = (await services.store.list(ws.id))
			.filter((f) => !f.path.startsWith(".trash/"))
			.map((f) => ({
				path: f.path,
				size: f.size,
				changedAt: changed.get(f.path)?.toISOString() ?? null,
			}));
		const { items, ...page } = paginate(files, c.req.query());
		const canDelete = ws.private || ["owner", "admin"].includes(c.var.role);
		const deletesAt = ws.private
			? ((
					await lastScratchExpiry(
						services,
						ws.id,
						await scratchDays(services.database.db, ws.orgId),
					)
				)?.toISOString() ?? null)
			: null;
		return c.json({
			workspace: { ...ws, deletesAt },
			canDelete,
			files: items,
			...page,
		});
	})
	.get("/:orgId/workspaces/:name/file", async (c) => {
		const { services } = c.var;
		const ws = await findWorkspace(
			services,
			c.var.userId,
			c.req.param("orgId"),
			c.req.param("name"),
		);
		if (!ws) return c.json({ error: "No such workspace." }, 404);
		const path = pathOf(c.req.query("path") ?? "");
		if (!path) return c.json({ error: "That is not a valid path." }, 400);
		const content = await services.store.read(ws.id, path);
		if (!content) return c.json({ error: "No such file." }, 404);
		const binary = content.subarray(0, 8000).includes(0);
		return c.json({
			path,
			size: content.byteLength,
			hash: hashOf(content),
			binary,
			content: binary ? "" : decoder.decode(content.subarray(0, PREVIEW_LIMIT)),
		});
	})
	.post("/:orgId/workspaces", async (c) => {
		const parsed = newWorkspace.safeParse(await c.req.json().catch(() => null));
		if (!parsed.success)
			return c.json(
				{ error: parsed.error.issues[0]?.message ?? "Invalid workspace" },
				400,
			);
		const { database, store } = c.var.services;
		try {
			const workspace = await createWorkspace(
				database.db,
				store,
				c.req.param("orgId"),
				{
					name: parsed.data.name,
					description: parsed.data.description,
					...(parsed.data.private ? { ownerUserId: c.var.userId } : {}),
				},
			);
			return c.json(workspace, 201);
		} catch (error) {
			if (error instanceof WorkspaceNameError) {
				const taken = error.message === "That name is taken in this org.";
				return c.json({ error: error.message }, taken ? 409 : 400);
			}
			throw error;
		}
	})
	.patch("/:orgId/workspaces/:name", async (c) => {
		const { services } = c.var;
		const ws = await findWorkspace(
			services,
			c.var.userId,
			c.req.param("orgId"),
			c.req.param("name"),
		);
		if (!ws) return c.json({ error: "No such workspace." }, 404);
		const parsed = z
			.object({ description: z.string().trim().max(500) })
			.safeParse(await c.req.json().catch(() => null));
		if (!parsed.success)
			return c.json({ error: "A description is up to 500 characters." }, 400);
		return c.json(
			await updateWorkspace(services.database.db, ws.id, parsed.data),
		);
	})
	.delete("/:orgId/workspaces/:name", async (c) => {
		const { services } = c.var;
		const ws = await findWorkspace(
			services,
			c.var.userId,
			c.req.param("orgId"),
			c.req.param("name"),
		);
		if (!ws) return c.json({ error: "No such workspace." }, 404);
		if (!ws.private && !["owner", "admin"].includes(c.var.role))
			return c.json(
				{ error: "Only an owner or admin can delete a shared workspace." },
				403,
			);
		await withLocks([ws.id], () =>
			deleteWorkspace(services.database.db, services.store, ws.id),
		);
		return c.body(null, 204);
	})
	.put("/:orgId/workspaces/:name/file", async (c) => {
		const { services } = c.var;
		const ws = await findWorkspace(
			services,
			c.var.userId,
			c.req.param("orgId"),
			c.req.param("name"),
		);
		if (!ws) return c.json({ error: "No such workspace." }, 404);
		const parsed = savedFile.safeParse(await c.req.json().catch(() => null));
		if (!parsed.success)
			return c.json({ error: "A file is text up to 1 MB." }, 400);
		const path = pathOf(parsed.data.path);
		if (!path) return c.json({ error: "That is not a valid path." }, 400);
		const content = new TextEncoder().encode(parsed.data.content);
		return withLocks([ws.id], async () => {
			const current = await services.store.read(ws.id, path);
			const currentHash = current ? hashOf(current) : null;
			if (currentHash !== parsed.data.previous)
				return c.json(
					{
						error: current
							? "This file changed since you opened it."
							: "This file no longer exists.",
					},
					409,
				);
			await services.store.commit(ws.id, [{ kind: "write", path, content }], {
				source: "web",
				author: c.var.userName,
				summary: `${current ? "edit" : "create"} ${path}`,
			});
			return c.json({ path, hash: hashOf(content) }, current ? 200 : 201);
		});
	})
	.delete("/:orgId/workspaces/:name/file", async (c) => {
		const { services } = c.var;
		const ws = await findWorkspace(
			services,
			c.var.userId,
			c.req.param("orgId"),
			c.req.param("name"),
		);
		if (!ws) return c.json({ error: "No such workspace." }, 404);
		const path = pathOf(c.req.query("path") ?? "");
		if (!path) return c.json({ error: "That is not a valid path." }, 400);
		return withLocks([ws.id], async () => {
			const current = await services.store.read(ws.id, path);
			if (!current) return c.json({ error: "No such file." }, 404);
			await services.store.commit(
				ws.id,
				[
					...(path.startsWith(".trash/")
						? []
						: [
								{
									kind: "write" as const,
									path: `.trash/${path}`,
									content: current,
								},
							]),
					{ kind: "remove", path },
				],
				{ source: "web", author: c.var.userName, summary: `delete ${path}` },
			);
			return c.body(null, 204);
		});
	});
