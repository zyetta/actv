import { oauthClient, user } from "@actv/db";
import { eq } from "drizzle-orm";
import type { Services } from "./context.ts";

export interface Caller {
	userId: string;
	userName: string;
	clientId: string;
	source: string;
	readerKey: string;
}

export function sourceOf(clientId: string, clientName: string | null): string {
	const fromName = (clientName ?? "")
		.toLowerCase()
		.replace(/[^a-z0-9.]+/g, "-")
		.replace(/^-+|-+$/g, "");
	if (fromName) return fromName;
	try {
		const { host } = new URL(clientId);
		if (host) return host;
	} catch {}
	return clientId;
}

export async function callerOf(
	services: Pick<Services, "database">,
	claims: { sub?: string; azp?: unknown },
): Promise<Caller> {
	const userId = claims.sub;
	const clientId = typeof claims.azp === "string" ? claims.azp : undefined;
	if (!userId || !clientId) throw new Error("token has no user or client");
	const { db } = services.database;
	const [account] = await db
		.select({ name: user.name })
		.from(user)
		.where(eq(user.id, userId));
	if (!account) throw new Error("token user no longer exists");
	const [client] = await db
		.select({ name: oauthClient.name })
		.from(oauthClient)
		.where(eq(oauthClient.clientId, clientId));
	return {
		userId,
		userName: account.name,
		clientId,
		source: sourceOf(clientId, client?.name ?? null),
		readerKey: `${userId}#${clientId}`,
	};
}
