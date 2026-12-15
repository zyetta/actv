import { createFileRoute } from "@tanstack/react-router";
import { CONTACT, LegalPage } from "#/components/legal-page.tsx";

export const Route = createFileRoute("/terms")({
	head: () => ({ meta: [{ title: "Terms · actv" }] }),
	component: () => (
		<LegalPage title="Terms">
			<p>
				actv is free to use and comes as is, without any warranty or promise of
				uptime. It can change, lose data or shut down. Keep your own copy of
				anything you can't afford to lose.
			</p>
			<h2>Your account</h2>
			<p>
				You're responsible for what you and your agents save, and for keeping
				your password safe. Each org gets a fixed amount of file storage.
			</p>
			<h2>What not to store</h2>
			<p>
				Don't store passwords, API keys or other secrets, personal data about
				other people, or anything illegal or that you have no right to share.
				Don't use actv to attack, overload or probe it or anyone else.
			</p>
			<h2>Ending</h2>
			<p>
				You can delete your account at any time in Settings. Accounts that break
				these terms can be suspended or removed without notice.
			</p>
			<h2>Questions</h2>
			<p>
				Open an issue at <a href={CONTACT}>github.com/zyetta/actv</a>.
			</p>
		</LegalPage>
	),
});
