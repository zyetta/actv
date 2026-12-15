import { type Database, member, openDatabase, organization } from "@actv/db";
import { registerJobs } from "@actv/worker";
import { count, eq, inArray } from "drizzle-orm";
import { type Auth, createAuth } from "./auth.ts";
import type { CaptchaVerifier } from "./auth-guard.ts";
import type { OutboundEmail } from "./email.ts";
import { resendMailer } from "./mailer.ts";
import { urls as readUrls, type Urls } from "./urls.ts";
import { EXPIRE_JOB, expireScratch } from "./workspace/expiry.ts";
import { PostgresStore } from "./workspace/postgres-store.ts";
import type { WorkspaceStore } from "./workspace/store.ts";
import {
	deletePrivateWorkspaces,
	ensurePrivateWorkspace,
} from "./workspace/workspaces.ts";

export interface Services {
	database: Database;
	auth: Auth;
	urls: Urls;
	store: WorkspaceStore;
}

const AUTH_EMAIL = "auth.email";

export interface ServiceOverrides {
	sendEmail?: (email: OutboundEmail) => Promise<void>;
	verifyCaptcha?: CaptchaVerifier;
}

async function deleteSoleOrgs(db: Database["db"], userId: string) {
	const mine = db
		.select({ id: member.organizationId })
		.from(member)
		.where(eq(member.userId, userId));
	const sole = await db
		.select({ id: member.organizationId })
		.from(member)
		.where(inArray(member.organizationId, mine))
		.groupBy(member.organizationId)
		.having(eq(count(), 1));
	if (sole.length === 0) return;
	await db.delete(organization).where(
		inArray(
			organization.id,
			sole.map((org) => org.id),
		),
	);
}

export async function startServices(
	database?: Database | Promise<Database>,
	urls: Urls = readUrls(),
	overrides: ServiceOverrides = {},
): Promise<Services> {
	const opened = database ? await database : await openDatabase();
	const store = new PostgresStore(opened, {
		orgLimitBytes: Number(process.env.ACTV_ORG_STORAGE_MB ?? 100) * 1_000_000,
	});
	if (!database) {
		console.info(`api: database ${opened.mode}`);
		// Two processes must not share one PGlite folder, so locally the worker runs inside api.
		if (opened.mode === "pglite") {
			await registerJobs(opened).catch(async (error) => {
				await opened.close();
				throw error;
			});
		}
	}
	if (!database) {
		await opened.boss.createQueue(EXPIRE_JOB);
		await opened.boss.schedule(EXPIRE_JOB, "0 3 * * *", null, {
			tz: process.env.TZ ?? "UTC",
		});
		await opened.boss.work(EXPIRE_JOB, async () => {
			const expired = await expireScratch({ database: opened, store });
			const count = expired.reduce((n, e) => n + e.removed.length, 0);
			if (count) console.info(`${EXPIRE_JOB}: removed ${count} scratch files`);
		});
	}
	const mailer = resendMailer();
	if (!database && mailer) {
		await opened.boss.createQueue(AUTH_EMAIL);
		await opened.boss.work<OutboundEmail>(AUTH_EMAIL, async ([job]) => {
			if (job) await mailer(job.data);
		});
	}
	const sendEmail =
		overrides.sendEmail ??
		(mailer
			? async (email: OutboundEmail) => {
					// The job holds a sign-in link, so it is kept no longer than any link lives.
					await opened.boss.send(AUTH_EMAIL, email, {
						retryLimit: 3,
						retryDelay: 30,
						deleteAfterSeconds: 86_400,
					});
				}
			: undefined);
	return {
		database: opened,
		auth: createAuth(opened, urls, {
			onJoin: async ({ orgId, user }) => {
				await ensurePrivateWorkspace(opened.db, store, orgId, user);
			},
			onLeave: async ({ orgId, userId }) => {
				await deletePrivateWorkspaces(opened.db, store, orgId, userId);
			},
			onDeleteUser: (userId) => deleteSoleOrgs(opened.db, userId),
			...(sendEmail ? { sendEmail } : {}),
			...(overrides.verifyCaptcha
				? { verifyCaptcha: overrides.verifyCaptcha }
				: {}),
		}),
		urls,
		store,
	};
}

export function lazyServices(
	start: () => Promise<Services> = () => startServices(),
): () => Promise<Services> {
	let pending: Promise<Services> | undefined;
	return () => {
		pending ??= start().catch((error) => {
			pending = undefined;
			throw error;
		});
		return pending;
	};
}
