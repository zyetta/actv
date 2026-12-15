import { expect, test } from "vitest";
import { fetchFromFirstReachable } from "./metadata-fetch.ts";

const unreachable = Object.assign(new Error("connect ENETUNREACH"), {
	code: "ENETUNREACH",
});

test("dials IPv4 first and falls back past an address it cannot reach", async () => {
	const dialled: string[] = [];
	const response = await fetchFromFirstReachable(
		[
			{ address: "2607:6bc0::10", family: 6 },
			{ address: "160.79.104.10", family: 4 },
			{ address: "160.79.104.11", family: 4 },
		],
		async ({ address }) => {
			dialled.push(address);
			if (address === "160.79.104.10") throw unreachable;
			return new Response("ok");
		},
	);
	expect(await response.text()).toBe("ok");
	expect(dialled).toEqual(["160.79.104.10", "160.79.104.11"]);
});

test("refuses a host with any private address before dialling", async () => {
	let dialled = false;
	await expect(
		fetchFromFirstReachable(
			[
				{ address: "160.79.104.10", family: 4 },
				{ address: "10.0.0.5", family: 4 },
			],
			async () => {
				dialled = true;
				return new Response("ok");
			},
		),
	).rejects.toThrow(/public-routable/);
	expect(dialled).toBe(false);
});

test("an error other than an unreachable address is not retried", async () => {
	let calls = 0;
	await expect(
		fetchFromFirstReachable(
			[
				{ address: "160.79.104.10", family: 4 },
				{ address: "160.79.104.11", family: 4 },
			],
			async () => {
				calls++;
				throw new Error("certificate has expired");
			},
		),
	).rejects.toThrow(/certificate/);
	expect(calls).toBe(1);
});
