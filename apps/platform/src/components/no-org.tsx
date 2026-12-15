export function NoOrg() {
	return (
		<section className="border bg-muted px-6 py-10 md:px-8">
			<h2 className="text-3xl font-semibold tracking-[-0.04em]">
				You're not in an org
			</h2>
			<p className="mt-2 text-muted-foreground">
				Create one from the org menu or open an invite link.
			</p>
		</section>
	);
}
