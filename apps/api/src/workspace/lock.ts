const tails = new Map<string, Promise<void>>();

async function acquire(id: string): Promise<() => void> {
	const previous = tails.get(id) ?? Promise.resolve();
	let release!: () => void;
	const current = new Promise<void>((resolve) => {
		release = resolve;
	});
	const tail = previous.then(() => current);
	tails.set(id, tail);
	await previous;
	return () => {
		release();
		if (tails.get(id) === tail) tails.delete(id);
	};
}

export async function withLocks<T>(
	workspaceIds: string[],
	fn: () => Promise<T>,
): Promise<T> {
	const releases: Array<() => void> = [];
	try {
		for (const id of [...new Set(workspaceIds)].sort())
			releases.push(await acquire(id));
		return await fn();
	} finally {
		for (const release of releases.reverse()) release();
	}
}
