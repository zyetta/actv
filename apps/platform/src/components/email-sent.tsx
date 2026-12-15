import { Button } from "@actv/ui/components/button";
import {
	Card,
	CardContent,
	CardDescription,
	CardHeader,
	CardTitle,
} from "@actv/ui/components/card";
import { useState } from "react";

export function EmailSent({
	email,
	what,
	resend,
}: {
	email: string;
	what: string;
	resend?: () => Promise<string | null>;
}) {
	const [note, setNote] = useState<string | null>(null);
	const [busy, setBusy] = useState(false);
	return (
		<Card>
			<CardHeader className="text-center">
				<CardTitle className="text-xl">Check your email</CardTitle>
				<CardDescription>
					We sent a link to <strong className="text-foreground">{email}</strong>{" "}
					{what}.
				</CardDescription>
			</CardHeader>
			{resend ? (
				<CardContent className="flex flex-col gap-2">
					<Button
						variant="outline"
						disabled={busy}
						onClick={async () => {
							setBusy(true);
							setNote((await resend()) ?? "Sent again.");
							setBusy(false);
						}}
					>
						Send the link again
					</Button>
					{note ? (
						<p className="text-center text-muted-foreground text-sm">{note}</p>
					) : null}
				</CardContent>
			) : null}
		</Card>
	);
}
