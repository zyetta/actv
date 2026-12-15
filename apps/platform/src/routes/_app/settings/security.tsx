import { authClient } from "@actv/api-client";
import { Badge } from "@actv/ui/components/badge";
import { Button } from "@actv/ui/components/button";
import { Card, CardContent } from "@actv/ui/components/card";
import {
	Field,
	FieldDescription,
	FieldError,
	FieldGroup,
	FieldLabel,
	FieldLegend,
	FieldSet,
} from "@actv/ui/components/field";
import { Input } from "@actv/ui/components/input";
import { useValidForm } from "@actv/ui/hooks/use-valid-form";
import { createFileRoute, useRouter } from "@tanstack/react-router";
import { type FormEvent, useMemo, useState } from "react";
import { toast } from "sonner";
import { encode } from "uqr";

export const Route = createFileRoute("/_app/settings/security")({
	staticData: { title: "Security", narrow: true },
	component: Security,
});

function QrCode({ value }: { value: string }) {
	const { data, size } = useMemo(() => encode(value), [value]);
	// Fixed black on white, not themed: many scanners can't read a light-on-dark code.
	return (
		<svg
			viewBox={`-2 -2 ${size + 4} ${size + 4}`}
			className="size-48 rounded-md bg-white fill-black"
			role="img"
			aria-label="QR code for your authenticator app"
		>
			{data
				.flatMap((row, y) => row.map((dark, x) => ({ dark, x, y })))
				.filter((cell) => cell.dark)
				.map(({ x, y }) => (
					<rect key={`${x}-${y}`} x={x} y={y} width={1.02} height={1.02} />
				))}
		</svg>
	);
}

type Setup = { totpURI: string; backupCodes: string[] };

function Security() {
	const { user } = Route.useRouteContext();
	const router = useRouter();
	const [setup, setSetup] = useState<Setup | null>(null);
	const [error, setError] = useState<string | null>(null);
	const [busy, setBusy] = useState(false);
	const { valid, formProps } = useValidForm();

	async function run(
		event: FormEvent<HTMLFormElement>,
		action: (form: FormData) => Promise<string | null>,
	) {
		event.preventDefault();
		const form = new FormData(event.currentTarget);
		setBusy(true);
		setError(null);
		setError(await action(form));
		setBusy(false);
	}

	const start = (event: FormEvent<HTMLFormElement>) =>
		run(event, async (form) => {
			const { data, error } = await authClient.twoFactor.enable({
				password: String(form.get("password")),
			});
			if (error) return error.message ?? "Could not start two-factor setup.";
			if (data.method !== "totp")
				return "This account isn't set up for app codes.";
			setSetup({ totpURI: data.totpURI, backupCodes: data.backupCodes });
			return null;
		});

	const confirm = (event: FormEvent<HTMLFormElement>) =>
		run(event, async (form) => {
			const { error } = await authClient.twoFactor.verifyTotp({
				code: String(form.get("code")),
			});
			if (error) return error.message ?? "That code didn't work.";
			setSetup(null);
			toast.success("Two-factor authentication is on");
			await router.invalidate();
			return null;
		});

	const disable = (event: FormEvent<HTMLFormElement>) =>
		run(event, async (form) => {
			const { error } = await authClient.twoFactor.disable({
				password: String(form.get("password")),
			});
			if (error) return error.message ?? "Could not turn two-factor off.";
			toast.success("Two-factor authentication is off");
			await router.invalidate();
			return null;
		});

	return (
		<Card>
			<CardContent>
				<FieldSet>
					<FieldLegend>
						Two-factor authentication{" "}
						<Badge variant={user.twoFactorEnabled ? "default" : "outline"}>
							{user.twoFactorEnabled ? "On" : "Off"}
						</Badge>
					</FieldLegend>
					{setup ? (
						<form key="code" onSubmit={confirm} {...formProps}>
							<FieldGroup>
								<QrCode value={setup.totpURI} />
								<FieldDescription>
									Scan with your authenticator app, then enter the code. Save
									the backup codes: each works once.
								</FieldDescription>
								<pre className="rounded-md bg-muted p-3 font-mono text-sm">
									{setup.backupCodes.join("\n")}
								</pre>
								<Field>
									<FieldLabel htmlFor="code">Code</FieldLabel>
									<Input
										id="code"
										name="code"
										inputMode="numeric"
										autoComplete="one-time-code"
										pattern="[0-9]{6}"
										required
									/>
								</Field>
								{error ? <FieldError>{error}</FieldError> : null}
								<Button
									type="submit"
									disabled={busy || !valid}
									className="w-fit"
								>
									Turn on
								</Button>
							</FieldGroup>
						</form>
					) : (
						<form
							key="password"
							onSubmit={user.twoFactorEnabled ? disable : start}
							{...formProps}
						>
							<FieldGroup>
								<Field>
									<FieldLabel htmlFor="password">Current password</FieldLabel>
									<Input
										id="password"
										name="password"
										type="password"
										autoComplete="current-password"
										required
									/>
								</Field>
								{error ? <FieldError>{error}</FieldError> : null}
								<Button
									type="submit"
									disabled={busy || !valid}
									variant={user.twoFactorEnabled ? "outline" : "default"}
									className="w-fit"
								>
									{user.twoFactorEnabled ? "Turn off" : "Set up"}
								</Button>
							</FieldGroup>
						</form>
					)}
				</FieldSet>
			</CardContent>
		</Card>
	);
}
