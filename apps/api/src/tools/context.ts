import type { Caller } from "../caller.ts";
import type { Services } from "../context.ts";
import { parseFrontmatter } from "../frontmatter.ts";
import { expiringSoon } from "../workspace/expiry.ts";
import type { HistoryEntry } from "../workspace/store.ts";
import { visibleWorkspaces, type Workspace } from "../workspace/workspaces.ts";
import { resolveWorkspace } from "./resolve.ts";

type Deps = Pick<Services, "database" | "store">;
const decoder = new TextDecoder();
const root = (ws: Workspace) => `/${ws.orgSlug}/${ws.name}`;

async function openHandovers(
	deps: Deps,
	workspaces: Workspace[],
): Promise<string[]> {
	const lines: { updated: string; line: string }[] = [];
	for (const ws of workspaces) {
		for (const file of await deps.store.list(ws.id)) {
			if (!file.path.startsWith("handovers/") || !file.path.endsWith(".md"))
				continue;
			const bytes = await deps.store.read(ws.id, file.path);
			const doc = bytes ? parseFrontmatter(decoder.decode(bytes)) : undefined;
			if (doc?.data.type !== "handover" || doc.data.status !== "open") continue;
			const updated = String(doc.data.updated ?? "");
			lines.push({
				updated,
				line: `${root(ws)}/${file.path} - ${String(doc.data.title ?? file.path)} (from ${String(doc.data.from ?? "?")}, ${updated})`,
			});
		}
	}
	return lines
		.sort((a, b) => b.updated.localeCompare(a.updated))
		.map((l) => l.line);
}

async function recentChanges(
	deps: Deps,
	workspaces: Workspace[],
	limit = 10,
): Promise<string[]> {
	const entries: { ws: Workspace; entry: HistoryEntry }[] = [];
	for (const ws of workspaces)
		for (const entry of await deps.store.history(ws.id, { limit }))
			entries.push({ ws, entry });
	return entries
		.sort((a, b) => b.entry.at.getTime() - a.entry.at.getTime())
		.slice(0, limit)
		.map(
			({ ws, entry }) =>
				`${entry.at.toISOString()} ${root(ws)} ${entry.author} via ${entry.source}: ${entry.summary}`,
		);
}

async function expiringSection(deps: Deps, caller: Caller): Promise<string[]> {
	const soon = await expiringSoon(deps, caller);
	if (soon.length === 0) return [];
	return [
		section(
			"Expiring soon",
			soon.map((f) => `${f.path} - ${f.expiresAt.toISOString().slice(0, 10)}`),
		),
	];
}

const section = (title: string, lines: string[]) =>
	`## ${title}\n${lines.length ? lines.join("\n") : "(none)"}`;

export async function buildContext(
	deps: Deps,
	caller: Caller,
	input: { workspace?: string },
): Promise<string> {
	const visible = await visibleWorkspaces(deps.database.db, caller.userId);
	if (!input.workspace) {
		return [
			section(
				"Workspaces",
				visible.map(
					(ws) =>
						`${root(ws)} - ${ws.description || "(no description; set one with describe)"}${ws.private ? " (private)" : ""}`,
				),
			),
			section("Open handovers", await openHandovers(deps, visible)),
			section("Recent changes", await recentChanges(deps, visible)),
			...(await expiringSection(deps, caller)),
		].join("\n\n");
	}
	const ws = resolveWorkspace(visible, input.workspace);
	const read = async (path: string) => {
		const bytes = await deps.store.read(ws.id, path);
		return bytes ? decoder.decode(bytes).trimEnd() : "(missing)";
	};
	return [
		`# ${root(ws)}${ws.private ? " (private)" : ""}`,
		`## AGENTS.md\n${await read("AGENTS.md")}`,
		`## Index\n${await read("index.md")}`,
		section("Open handovers", await openHandovers(deps, [ws])),
		section("Recent changes", await recentChanges(deps, [ws])),
	].join("\n\n");
}
