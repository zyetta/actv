import { Bash, type CustomCommand } from "just-bash";
import type { Caller } from "../caller.ts";
import type { Services } from "../context.ts";
import { scratchDays } from "../workspace/expiry.ts";
import { recordReads } from "../workspace/reads.ts";
import { visibleWorkspaces, type Workspace } from "../workspace/workspaces.ts";
import { applyStaged, type Label } from "./apply.ts";
import { shellCommands } from "./commands.ts";
import { StagingFs } from "./staging-fs.ts";

export const SHELL_TIME_MS = 30_000;
export const SHELL_OUTPUT_BYTES = 40 * 1024;
const REJECTED_PREVIEW_BYTES = 8 * 1024;

export type CommandFactory = (
	services: Pick<Services, "database" | "store">,
	caller: Caller,
	workspaces: Workspace[],
	labels: Map<string, Label>,
) => CustomCommand[];

export const PRIVATE_WARNING = (days: number) =>
	`[note] Private files are deleted after ${days} days without changes. Move anything worth keeping into a shared workspace.`;

function cap(text: string, bytes: number): string {
	return text.length > bytes ? `${text.slice(0, bytes)}\n[truncated]` : text;
}

export async function runBash(
	services: Pick<Services, "database" | "store">,
	caller: Caller,
	command: string,
	limits: { timeMs?: number } = {},
	commands: CommandFactory = shellCommands,
): Promise<{ text: string; isError: boolean }> {
	const workspaces = await visibleWorkspaces(
		services.database.db,
		caller.userId,
	);
	const fs = await StagingFs.open(services.store, workspaces);
	const labels = new Map<string, Label>();
	const bash = new Bash({
		fs,
		cwd: "/",
		executionLimits: {
			maxExecutionTimeMs: limits.timeMs ?? SHELL_TIME_MS,
			maxOutputSize: SHELL_OUTPUT_BYTES,
		},
		customCommands: commands(services, caller, workspaces, labels),
	});
	fs.startTracking();
	const result = await bash.exec(command);
	const lines = [cap(result.stdout, SHELL_OUTPUT_BYTES)];
	if (result.stderr) lines.push(`[stderr]\n${cap(result.stderr, 4096)}`);
	lines.push(`[exit ${result.exitCode}]`);

	if (result.exitCode === 124 && result.stderr.includes("execution deadline")) {
		await recordReads(
			services.database.db,
			[...fs.loaded.values()].map((f) => ({
				...f,
				readerKey: caller.readerKey,
			})),
		);
		lines.push(
			"[discarded] The command ran out of time, so none of its changes were saved.",
		);
		return { text: lines.join("\n"), isError: true };
	}

	const applied = await applyStaged(services, caller, fs, workspaces, labels);
	for (const root of applied.created) lines.push(`[created] ${root}`);
	for (const change of applied.applied)
		lines.push(
			`[${change.kind === "write" ? "saved" : "removed"}] ${change.virtual}`,
		);
	for (const path of applied.discarded)
		lines.push(`[discarded] ${path} is outside every workspace`);
	for (const rejection of applied.rejected) {
		lines.push(`[rejected] ${rejection.virtual}: ${rejection.reason}`);
		if (rejection.current !== undefined)
			lines.push(
				`[current] ${rejection.virtual}\n${cap(rejection.current, REJECTED_PREVIEW_BYTES)}`,
			);
	}
	if (applied.rejected.length > 0)
		lines.push(
			"[note] Nothing from this command was saved. Read the files again, merge, and retry.",
		);
	const privateChange = applied.applied.find(
		(a) => a.private && a.kind === "write",
	);
	if (privateChange)
		lines.push(
			PRIVATE_WARNING(
				await scratchDays(services.database.db, privateChange.orgId),
			),
		);
	return { text: lines.join("\n"), isError: applied.rejected.length > 0 };
}
