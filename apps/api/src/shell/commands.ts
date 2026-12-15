import { defineCommand } from "just-bash";
import { parseFrontmatter, withFrontmatter } from "../frontmatter.ts";
import type { HistoryEntry } from "../workspace/store.ts";
import { updateWorkspace, type Workspace } from "../workspace/workspaces.ts";
import type { CommandFactory } from "./run.ts";
import { locate } from "./staging-fs.ts";

const ok = (stdout: string) => ({ stdout, stderr: "", exitCode: 0 });
const fail = (stderr: string, exitCode = 1) => ({
	stdout: "",
	stderr: `${stderr}\n`,
	exitCode,
});

const today = () => new Date().toISOString().slice(0, 10);

function line(entry: HistoryEntry, root: string): string {
	return `${entry.version.slice(0, 7)} ${entry.at.toISOString()} ${root} ${entry.author} via ${entry.source}: ${entry.summary}`;
}

export const shellCommands: CommandFactory = (
	services,
	caller,
	workspaces,
	labels,
) => [
	defineCommand("history", async (args, ctx) => {
		let limit = 20;
		const paths: string[] = [];
		for (let i = 0; i < args.length; i++) {
			const arg = args[i] ?? "";
			if (arg === "-n") limit = Number(args[++i] ?? "20") || 20;
			else paths.push(arg);
		}
		if (paths.length > 1) return fail("usage: history [path] [-n N]", 2);
		let targets: { ws: Workspace; path?: string }[];
		if (paths[0] === undefined) targets = workspaces.map((ws) => ({ ws }));
		else {
			const where = locate(ctx.fs.resolvePath(ctx.cwd, paths[0]), workspaces);
			if (!where) return fail(`history: ${paths[0]} is not inside a workspace`);
			targets = [{ ws: where.ws, ...(where.path ? { path: where.path } : {}) }];
		}
		const entries = (
			await Promise.all(
				targets.map(async (t) =>
					(
						await services.store.history(t.ws.id, {
							limit,
							...(t.path ? { path: t.path } : {}),
						})
					).map((entry) => ({
						entry,
						root: `/${t.ws.orgSlug}/${t.ws.name}`,
					})),
				),
			)
		)
			.flat()
			.sort((a, b) => b.entry.at.getTime() - a.entry.at.getTime())
			.slice(0, limit);
		return ok(entries.map((e) => `${line(e.entry, e.root)}\n`).join(""));
	}),

	defineCommand("restore", async (args, ctx) => {
		const [target, version] = args;
		if (!target || !version) return fail("usage: restore <path> <version>", 2);
		const virtual = ctx.fs.resolvePath(ctx.cwd, target);
		const where = locate(virtual, workspaces);
		if (!where?.path)
			return fail(`restore: ${target} is not a file in a workspace`);
		const old = await services.store
			.readAt(where.ws.id, where.path, version)
			.catch(() => undefined);
		if (!old) return fail(`no such version of ${virtual}`);
		if (await ctx.fs.exists(virtual)) await ctx.fs.readFile(virtual);
		await ctx.fs.writeFile(virtual, old);
		labels.set(virtual, {
			verb: "restored",
			suffix: ` to ${version.slice(0, 7)}`,
		});
		return ok(`restored ${virtual} to ${version}\n`);
	}),

	defineCommand("handover", async (args, ctx) => {
		const [action, target] = args;
		if ((action !== "pickup" && action !== "done") || !target)
			return fail("usage: handover pickup|done <path>", 2);
		const virtual = ctx.fs.resolvePath(ctx.cwd, target);
		if (!(await ctx.fs.exists(virtual)))
			return fail(`handover: no such file ${virtual}`);
		const parsed = parseFrontmatter(await ctx.fs.readFile(virtual));
		if (parsed?.data.type !== "handover")
			return fail(`${virtual} is not a handover`);
		const data = {
			...parsed.data,
			status: action === "pickup" ? "picked-up" : "done",
			...(action === "pickup" ? { picked_up_by: caller.source } : {}),
			updated: today(),
		};
		await ctx.fs.writeFile(virtual, withFrontmatter(data, parsed.body));
		labels.set(virtual, {
			verb: action === "pickup" ? "picked up handover" : "closed handover",
		});
		return ok(`${virtual} is now ${data.status}\n`);
	}),

	defineCommand("describe", async (args, ctx) => {
		const [target, ...words] = args;
		const description = words.join(" ").trim();
		if (!target || !description)
			return fail('usage: describe /<org>/<workspace> "what it is for"', 2);
		const where = locate(ctx.fs.resolvePath(ctx.cwd, target), workspaces);
		if (!where || where.path)
			return fail(`describe: ${target} is not a workspace`);
		if (description.length > 500)
			return fail("describe: a description is up to 500 characters");
		await updateWorkspace(services.database.db, where.ws.id, { description });
		return ok(`described /${where.ws.orgSlug}/${where.ws.name}\n`);
	}),
];
