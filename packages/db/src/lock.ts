import { readFileSync, rmSync, writeFileSync } from "node:fs";
import { uptime } from "node:os";

export class DatabaseLockedError extends Error {
	readonly lockFile: string;
	readonly pid: number;

	constructor(lockFile: string, pid: number) {
		super(
			`${lockFile} is held by process ${pid}. Stop it, or run web and worker together with bun run dev. If process ${pid} is not this app, delete ${lockFile}.`,
		);
		this.name = "DatabaseLockedError";
		this.lockFile = lockFile;
		this.pid = pid;
	}
}

// After a reboot the old PID can belong to an unrelated process, so the lock also records when the machine booted.
function bootMinute(): number {
	return Math.round((Date.now() / 1000 - uptime()) / 60);
}

function isRunning(pid: number): boolean {
	try {
		process.kill(pid, 0);
		return true;
	} catch (error) {
		return (error as NodeJS.ErrnoException).code === "EPERM";
	}
}

function liveHolder(content: string): number | undefined {
	const [pidText, bootText] = content.trim().split(" ");
	const pid = Number(pidText);
	const boot = Number(bootText);
	if (!Number.isInteger(pid) || pid <= 0) return undefined;
	if (Math.abs(boot - bootMinute()) > 1) return undefined;
	return isRunning(pid) ? pid : undefined;
}

// PGlite takes no lock of its own, and two processes writing to one folder corrupt it.
export function acquireLock(lockFile: string): () => void {
	const content = `${process.pid} ${bootMinute()}`;
	try {
		writeFileSync(lockFile, content, { flag: "wx" });
	} catch (error) {
		if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
		const holder = liveHolder(readFileSync(lockFile, "utf8"));
		if (holder !== undefined) throw new DatabaseLockedError(lockFile, holder);
		writeFileSync(lockFile, content);
	}
	const onSignal = (signal: NodeJS.Signals) => {
		release();
		// Ctrl-C skips the "exit" event; exit here only when nothing else (e.g. the worker's shutdown) handles the signal.
		if (process.listenerCount(signal) === 0)
			process.exit(signal === "SIGINT" ? 130 : 143);
	};
	const release = () => {
		process.off("exit", release);
		process.off("SIGINT", onSignal);
		process.off("SIGTERM", onSignal);
		try {
			if (readFileSync(lockFile, "utf8") === content)
				rmSync(lockFile, { force: true });
		} catch {}
	};
	process.once("exit", release);
	process.once("SIGINT", onSignal);
	process.once("SIGTERM", onSignal);
	return release;
}
