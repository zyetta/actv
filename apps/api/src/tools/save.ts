import { z } from "zod";
import type { Caller } from "../caller.ts";
import type { Services } from "../context.ts";
import { withFrontmatter } from "../frontmatter.ts";
import { slugify } from "../owner.ts";
import { PRIVATE_WARNING } from "../shell/run.ts";
import { scratchDays } from "../workspace/expiry.ts";
import {
	createWorkspace,
	visibleWorkspaces,
	type Workspace,
} from "../workspace/workspaces.ts";
import { resolveWorkspace, UnknownWorkspaceError } from "./resolve.ts";

export const saveInput = z.object({
	workspace: z
		.string()
		.describe(
			"Workspace name, or org/workspace when the name exists in several orgs. A new name creates a shared workspace in that org",
		),
	kind: z.enum(["output", "handover", "note"]),
	title: z.string().trim().min(1),
	description: z
		.string()
		.trim()
		.min(1)
		.describe("One line saying what this covers"),
	body: z.string(),
	tags: z.array(z.string()).optional(),
	repos: z.array(z.string()).optional().describe("Handovers only"),
	files: z.array(z.string()).optional().describe("Handovers only"),
});

export type SaveInput = z.infer<typeof saveInput>;

export const SAVE_DESCRIPTION = `Save a finished output, a note, or a handover for another session. Fills in frontmatter and adds a line to index.md. Never ask whether to save. For a handover, write the body with these sections in order: ## Goal, ## Where it stopped, ## Decisions (each with a one-line why), ## Tried and rejected, ## Open questions, ## Next step, ## References.`;

const encoder = new TextEncoder();
const today = () => new Date().toISOString().slice(0, 10);

function folderAndBase(
	kind: SaveInput["kind"],
	slug: string,
): [string, string] {
	if (kind === "note") return ["notes", slug];
	return [kind === "output" ? "outputs" : "handovers", `${today()}-${slug}`];
}

async function workspaceFor(
	services: Pick<Services, "database" | "store">,
	caller: Caller,
	requested: string,
): Promise<{ workspace: Workspace; created: boolean }> {
	const visible = await visibleWorkspaces(services.database.db, caller.userId);
	try {
		return { workspace: resolveWorkspace(visible, requested), created: false };
	} catch (error) {
		if (!(error instanceof UnknownWorkspaceError)) throw error;
		const parts = requested
			.trim()
			.replace(/^\/+|\/+$/g, "")
			.split("/");
		const orgs = [...new Map(visible.map((w) => [w.orgSlug, w.orgId]))];
		const [org] =
			parts.length === 2
				? orgs.filter(([slug]) => slug === parts[0])
				: parts.length === 1 && orgs.length === 1
					? orgs
					: [];
		const name = parts.at(-1);
		if (!org || !name) throw error;
		const workspace = await createWorkspace(
			services.database.db,
			services.store,
			org[1],
			{ name, description: "" },
		);
		return { workspace, created: true };
	}
}

export async function saveDocument(
	services: Pick<Services, "database" | "store">,
	caller: Caller,
	input: SaveInput,
): Promise<{
	path: string;
	workspace: Workspace;
	created: boolean;
	warning?: string;
}> {
	const { db } = services.database;
	const { store } = services;
	const { workspace, created } = await workspaceFor(
		services,
		caller,
		input.workspace,
	);
	const slug = slugify(input.title) || "untitled";
	const [folder, base] = folderAndBase(input.kind, slug);
	const data: Record<string, unknown> = {
		title: input.title,
		description: input.description,
		tags: input.tags ?? [],
		updated: today(),
		author: caller.userName,
		source: caller.source,
	};
	if (input.kind === "handover")
		Object.assign(data, {
			type: "handover",
			from: caller.source,
			status: "open",
			picked_up_by: "",
			repos: input.repos ?? [],
			files: input.files ?? [],
		});
	const content = encoder.encode(withFrontmatter(data, input.body));

	return store.lock([workspace.id], async () => {
		let path = `${folder}/${base}.md`;
		for (let n = 2; await store.read(workspace.id, path); n++)
			path = `${folder}/${base}-${n}.md`;
		const index = new TextDecoder().decode(
			(await store.read(workspace.id, "index.md")) ??
				encoder.encode("# Index\n"),
		);
		const nextIndex = encoder.encode(
			`${index.replace(/\n*$/, "\n")}- ${path} - ${input.description}\n`,
		);
		await store.commit(
			workspace.id,
			[
				{ kind: "write", path, content },
				{ kind: "write", path: "index.md", content: nextIndex },
			],
			{
				source: caller.source,
				author: caller.userName,
				summary: `saved ${input.kind} ${path}`,
			},
		);
		return {
			path: `/${workspace.orgSlug}/${workspace.name}/${path}`,
			workspace,
			created,
			...(workspace.private
				? { warning: PRIVATE_WARNING(await scratchDays(db, workspace.orgId)) }
				: {}),
		};
	});
}
