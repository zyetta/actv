import type { Workspace } from "../workspace/workspaces.ts";

export class UnknownWorkspaceError extends Error {}

export function resolveWorkspace(
	workspaces: Workspace[],
	input: string,
): Workspace {
	const wanted = input.trim().replace(/^\/+|\/+$/g, "");
	const matches = wanted.includes("/")
		? workspaces.filter((w) => `${w.orgSlug}/${w.name}` === wanted)
		: workspaces.filter((w) => w.name === wanted);
	const [only] = matches;
	if (!only) throw new UnknownWorkspaceError(`no workspace named ${input}`);
	if (matches.length > 1)
		throw new UnknownWorkspaceError(
			`${input} exists in several orgs; use one of ${matches.map((w) => `${w.orgSlug}/${w.name}`).join(", ")}`,
		);
	return only;
}
