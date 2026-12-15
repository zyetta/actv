import { authClient } from "@actv/api-client";

export const slugOf = (name: string) =>
	name
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, "-")
		.replace(/^-+|-+$/g, "")
		.slice(0, 40);

export async function createOrg(name: string): Promise<string | null> {
	const { data, error } = await authClient.organization.create({
		name,
		slug: slugOf(name),
	});
	if (error || !data) return error?.message ?? "Could not create the org.";
	await authClient.organization.setActive({ organizationId: data.id });
	return null;
}
