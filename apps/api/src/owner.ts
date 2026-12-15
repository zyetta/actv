import type { Auth } from "./auth.ts";

export interface OwnerInput {
	email: string;
	password: string;
	name?: string;
}

export function slugify(text: string, max = 60): string {
	return text
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, "-")
		.replace(/^-+|-+$/g, "")
		.slice(0, max)
		.replace(/-+$/, "");
}

export async function saveOwner(
	auth: Auth,
	{ email, password, name }: OwnerInput,
): Promise<{ id: string; status: "created" | "updated" }> {
	const ctx = await auth.$context;
	const { minPasswordLength, maxPasswordLength } = ctx.password.config;
	if (
		password.length < minPasswordLength ||
		password.length > maxPasswordLength
	)
		throw new Error(
			`The password needs ${minPasswordLength} to ${maxPasswordLength} characters.`,
		);
	const normalised = email.trim().toLowerCase();
	const hash = await ctx.password.hash(password);
	const existing = await ctx.internalAdapter.findUserByEmail(normalised, {
		includeAccounts: true,
	});
	if (existing) {
		const credential = existing.accounts.find(
			(account) => account.providerId === "credential",
		);
		if (credential)
			await ctx.internalAdapter.updatePassword(existing.user.id, hash);
		else
			await ctx.internalAdapter.linkAccount({
				userId: existing.user.id,
				providerId: "credential",
				accountId: existing.user.id,
				password: hash,
			});
		await ctx.internalAdapter.deleteUserSessions(existing.user.id);
		return { id: existing.user.id, status: "updated" };
	}
	const created = await ctx.internalAdapter.createUser(
		{
			email: normalised,
			name: name?.trim() || normalised,
			emailVerified: true,
		},
		{ method: "setup" },
	);
	await ctx.internalAdapter.linkAccount({
		userId: created.id,
		providerId: "credential",
		accountId: created.id,
		password: hash,
	});
	return { id: created.id, status: "created" };
}
