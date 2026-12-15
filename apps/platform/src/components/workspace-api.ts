async function send(
	url: string,
	method: string,
	body?: unknown,
): Promise<string | undefined> {
	const response = await fetch(url, {
		method,
		...(body === undefined
			? {}
			: {
					headers: { "content-type": "application/json" },
					body: JSON.stringify(body),
				}),
	});
	if (response.ok) return undefined;
	const failure = (await response.json().catch(() => ({}))) as {
		error?: string;
	};
	return failure.error ?? "Something went wrong.";
}

export const workspaceUrl = (orgId: string, name: string) =>
	`/api/v1/orgs/${orgId}/workspaces/${name}`;

export const updateWorkspace = (base: string, description: string) =>
	send(base, "PATCH", { description });

export const deleteWorkspace = (base: string) => send(base, "DELETE");

export const saveFile = (
	base: string,
	file: { path: string; content: string; previous: string | null },
) => send(`${base}/file`, "PUT", file);

export const deleteFile = (base: string, path: string) =>
	send(`${base}/file?path=${encodeURIComponent(path)}`, "DELETE");
