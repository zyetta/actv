import { afterEach, beforeEach, expect, test } from "vitest";
import { harness } from "../test/harness.ts";
import { StagingFs } from "./shell/staging-fs.ts";

let h: Awaited<ReturnType<typeof harness>>;
beforeEach(async () => {
	h = await harness();
});
afterEach(async () => {
	await h.close();
});

test.each(["zz/../acme", "Acme", "bin", "proc", "a b", "-x"])(
	"an org slug %s is refused",
	async (slug) => {
		const owner = await h.setupOwner();
		await expect(
			h.services.auth.api.createOrganization({
				body: { name: "Other", slug, userId: owner.id },
			}),
		).rejects.toThrow();
	},
);

test("renaming an org to an unsafe slug is refused", async () => {
	const owner = await h.setupOwner();
	await expect(
		h.services.auth.api.updateOrganization({
			body: { organizationId: owner.orgId, data: { slug: "x/../y" } },
			headers: { cookie: owner.cookie },
		}),
	).rejects.toThrow();
});

test("the shell skips a workspace whose root is not a clean path", async () => {
	const fs = await StagingFs.open(h.services.store, [
		{
			id: "w1",
			orgId: "o",
			orgSlug: "zz/../acme",
			name: "owner",
			description: "",
			private: true,
		},
	]);
	expect(await fs.exists("/acme/owner")).toBe(false);
	expect(await fs.exists("/zz")).toBe(false);
});
