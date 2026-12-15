import { openDatabase } from "@actv/db";
import { createAuth } from "./auth.ts";
import { saveOwner } from "./owner.ts";

const email = process.argv[2]?.trim().toLowerCase();
if (!email) {
	console.error(
		"Usage: bun --filter @actv/api reset-password <email>\nThe password comes from ACTV_PASSWORD, or from a prompt or stdin.",
	);
	process.exit(2);
}

async function readPassword(): Promise<string> {
	const fromEnv = process.env.ACTV_PASSWORD;
	if (fromEnv) return fromEnv;
	if (!process.stdin.isTTY) return (await Bun.stdin.text()).trim();
	process.stdout.write("Password (not shown): ");
	process.stdin.setRawMode(true);
	let typed = "";
	try {
		for await (const chunk of process.stdin) {
			for (const char of String(chunk)) {
				if (char === "\r" || char === "\n") return typed;
				if (char === "\u0003") process.exit(130);
				typed = char === "\u007f" ? typed.slice(0, -1) : typed + char;
			}
		}
		return typed;
	} finally {
		process.stdin.setRawMode(false);
		process.stdout.write("\n");
	}
}

const database = await openDatabase();
try {
	const auth = createAuth(database);
	const ctx = await auth.$context;
	if (!(await ctx.internalAdapter.findUserByEmail(email))) {
		console.error(`No account for ${email}.`);
		process.exitCode = 1;
	} else {
		await saveOwner(auth, { email, password: await readPassword() });
		console.info(`Password reset for ${email}; their sessions are signed out.`);
	}
} finally {
	await database.close();
}
