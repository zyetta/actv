import type { LookupAddress } from "node:dns";
import { lookup } from "node:dns/promises";
import { request } from "node:https";
import { isIP } from "node:net";
import { Readable } from "node:stream";
import { isPublicRoutableHost } from "@better-auth/core/utils/host";
import type { ClientMetadataResourceFetch } from "@better-auth/oauth-provider";

const CONNECT_TIMEOUT_MS = 5000;
const UNREACHABLE = new Set([
	"ENETUNREACH",
	"EHOSTUNREACH",
	"ECONNREFUSED",
	"ETIMEDOUT",
	"EADDRNOTAVAIL",
]);
const NO_BODY = new Set([204, 205, 304]);

type Dial = (address: LookupAddress) => Promise<Response>;

export async function fetchFromFirstReachable(
	addresses: LookupAddress[],
	dial: Dial,
): Promise<Response> {
	if (addresses.length === 0)
		throw new TypeError("metadata hostname returned no DNS addresses");
	if (!addresses.every((a) => isPublicRoutableHost(a.address)))
		throw new TypeError(
			"metadata hostname must resolve only to public-routable addresses",
		);
	const ordered = [...addresses].sort((a, b) => a.family - b.family);
	let lastError: unknown;
	for (const address of ordered) {
		try {
			return await dial(address);
		} catch (error) {
			if (!UNREACHABLE.has((error as { code?: string }).code ?? ""))
				throw error;
			lastError = error;
		}
	}
	throw lastError;
}

function headersOf(raw: NodeJS.Dict<string | string[]>): Headers {
	const headers = new Headers();
	for (const [name, value] of Object.entries(raw))
		for (const item of Array.isArray(value) ? value : [value])
			if (item !== undefined) headers.append(name, item);
	return headers;
}

// Same checks as @better-auth/cimd/node, which pins only the first DNS answer: under Bun that is IPv6, unreachable on IPv4-only hosts.
export const fetchClientMetadata: ClientMetadataResourceFetch = async (
	input,
	init,
) => {
	const webRequest = new Request(input, init);
	const url = new URL(webRequest.url);
	if (url.protocol !== "https:")
		throw new TypeError("client metadata must be fetched over HTTPS");
	if (webRequest.method !== "GET" && webRequest.method !== "HEAD")
		throw new TypeError("client metadata supports only GET and HEAD");
	const headers = Object.fromEntries(webRequest.headers.entries());
	headers.host = url.host;
	const addresses = await lookup(url.hostname, { all: true, verbatim: true });

	return fetchFromFirstReachable(
		addresses,
		(pinned) =>
			new Promise((resolve, reject) => {
				const outgoing = request(
					url,
					{
						agent: false,
						headers,
						method: webRequest.method,
						...(isIP(url.hostname.replace(/^\[|\]$/g, "")) === 0
							? { servername: url.hostname }
							: {}),
						signal: webRequest.signal,
						timeout: CONNECT_TIMEOUT_MS,
						lookup: (_hostname, options, callback) => {
							if (options.all) callback(null, [pinned]);
							else callback(null, pinned.address, pinned.family);
						},
					},
					(response) => {
						const status = response.statusCode ?? 500;
						const body =
							webRequest.method === "HEAD" || NO_BODY.has(status)
								? null
								: (Readable.toWeb(response) as unknown as ReadableStream);
						resolve(
							new Response(body, {
								headers: headersOf(response.headers),
								status,
								statusText: response.statusMessage ?? "",
							}),
						);
					},
				);
				outgoing.once("timeout", () =>
					outgoing.destroy(
						Object.assign(new Error("connect timed out"), {
							code: "ETIMEDOUT",
						}),
					),
				);
				outgoing.once("error", reject);
				outgoing.end();
			}),
	);
};
