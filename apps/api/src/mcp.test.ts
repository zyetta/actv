import {
	InMemoryTransport,
	LATEST_PROTOCOL_VERSION,
} from "@modelcontextprotocol/server";
import { afterEach, beforeEach, expect, test } from "vitest";
import { harness } from "../test/harness.ts";
import type { Caller } from "./caller.ts";
import { actvServer, SERVER_INSTRUCTIONS } from "./mcp.ts";

let h: Awaited<ReturnType<typeof harness>>;
let caller: Caller;

beforeEach(async () => {
	h = await harness();
	const owner = await h.setupOwner();
	caller = {
		userId: owner.id,
		userName: "Owner",
		clientId: "c",
		source: "claude-code",
		readerKey: `${owner.id}#c#-`,
	};
});
afterEach(async () => {
	await h.close();
});

async function connect() {
	const [client, server] = InMemoryTransport.createLinkedPair();
	await actvServer(h.services, caller).connect(server);
	const pending = new Map<number, (value: never) => void>();
	client.onmessage = (message) => {
		const m = message as { id?: number; result?: unknown; error?: unknown };
		if (m.id !== undefined) pending.get(m.id)?.((m.result ?? m.error) as never);
	};
	await client.start();
	let id = 0;
	type Reply = {
		instructions?: string;
		tools: { name: string }[];
		content: { text: string }[];
	};
	const request = (method: string, params: unknown = {}) =>
		new Promise<Reply>((resolve) => {
			const n = ++id;
			pending.set(n, resolve);
			void client.send({ jsonrpc: "2.0", id: n, method, params } as never);
		});
	const init = await request("initialize", {
		protocolVersion: LATEST_PROTOCOL_VERSION,
		capabilities: {},
		clientInfo: { name: "test", version: "1" },
	});
	await client.send({
		jsonrpc: "2.0",
		method: "notifications/initialized",
	} as never);
	return { request, init };
}

test("the server lists exactly context, bash and save, with instructions", async () => {
	const { request, init } = await connect();
	expect(init.instructions).toBe(SERVER_INSTRUCTIONS);
	const { tools } = await request("tools/list");
	expect(tools.map((t: { name: string }) => t.name).sort()).toEqual([
		"bash",
		"context",
		"save",
	]);
});

test("bash runs against the caller's workspaces", async () => {
	const { request } = await connect();
	const result = await request("tools/call", {
		name: "bash",
		arguments: { command: "ls /" },
	});
	expect(result.content[0]?.text).toContain("acme");
});

test("save then context shows the handover", async () => {
	const { request } = await connect();
	await request("tools/call", {
		name: "save",
		arguments: {
			workspace: "owner",
			kind: "handover",
			title: "Next step",
			description: "Where I stopped",
			body: "## Goal\n",
		},
	});
	const result = await request("tools/call", {
		name: "context",
		arguments: {},
	});
	expect(result.content[0]?.text).toContain("Next step (from claude-code");
});
