import { authClient } from "@actv/api-client";
import {
	AlertDialog,
	AlertDialogCancel,
	AlertDialogContent,
	AlertDialogDescription,
	AlertDialogFooter,
	AlertDialogHeader,
	AlertDialogTitle,
	AlertDialogTrigger,
} from "@actv/ui/components/alert-dialog";
import { Button } from "@actv/ui/components/button";
import { Card, CardContent } from "@actv/ui/components/card";
import { Field, FieldError, FieldLabel } from "@actv/ui/components/field";
import { Input } from "@actv/ui/components/input";
import { useRouter } from "@tanstack/react-router";
import { type FormEvent, useState } from "react";

export function DeleteAccount() {
	const router = useRouter();
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState<string | null>(null);

	async function remove(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();
		const password = String(new FormData(event.currentTarget).get("password"));
		setBusy(true);
		setError(null);
		const result = await authClient.deleteUser({ password });
		setBusy(false);
		if (result.error)
			return setError(result.error.message ?? "Could not delete the account.");
		await router.invalidate();
		await router.navigate({ to: "/login" });
	}

	return (
		<Card>
			<CardContent className="flex items-center justify-between gap-4">
				<span className="font-medium">Delete account</span>
				<AlertDialog onOpenChange={() => setError(null)}>
					<AlertDialogTrigger asChild>
						<Button variant="destructive">Delete account</Button>
					</AlertDialogTrigger>
					<AlertDialogContent>
						<form onSubmit={remove} className="flex flex-col gap-4">
							<AlertDialogHeader>
								<AlertDialogTitle>Delete your account?</AlertDialogTitle>
								<AlertDialogDescription>
									This deletes your account, your private workspaces and every
									org where you're the only member, with all their files. It
									can't be undone.
								</AlertDialogDescription>
							</AlertDialogHeader>
							<Field>
								<FieldLabel htmlFor="delete-password">Password</FieldLabel>
								<Input
									id="delete-password"
									name="password"
									type="password"
									autoComplete="current-password"
									required
								/>
							</Field>
							{error ? <FieldError>{error}</FieldError> : null}
							<AlertDialogFooter>
								<AlertDialogCancel type="button">Cancel</AlertDialogCancel>
								<Button type="submit" variant="destructive" disabled={busy}>
									Delete account
								</Button>
							</AlertDialogFooter>
						</form>
					</AlertDialogContent>
				</AlertDialog>
			</CardContent>
		</Card>
	);
}
