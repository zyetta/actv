import { createFileRoute } from "@tanstack/react-router";
import { CONTACT, LegalPage } from "#/components/legal-page.tsx";

export const Route = createFileRoute("/privacy")({
	head: () => ({ meta: [{ title: "Privacy · actv" }] }),
	component: () => (
		<LegalPage title="Privacy">
			<h2>What we keep</h2>
			<p>
				Your name, email address and a hash of your password. The files you and
				your agents save, with their history. For each signed-in session, the IP
				address and browser it came from, so you can see and end it.
			</p>
			<h2>Who else sees it</h2>
			<p>
				Emails go out through Resend. Sign-up and password reset forms use
				Cloudflare Turnstile to keep bots out, and all traffic passes through
				Cloudflare. Members of an org can read that org's shared workspaces.
				Nothing is sold or used for advertising, and there are no analytics.
			</p>
			<h2>How long</h2>
			<p>
				Until you delete it. Deleting your account in Settings removes your
				profile, your private workspaces and every org you're the only member
				of. Nightly backups hold a copy for 14 more days.
			</p>
			<h2>Questions</h2>
			<p>
				Open an issue at <a href={CONTACT}>github.com/zyetta/actv</a>.
			</p>
		</LegalPage>
	),
});
