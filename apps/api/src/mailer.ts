import type { OutboundEmail } from "./email.ts";

export type Mailer = (email: OutboundEmail) => Promise<void>;

export function resendMailer(
	env: NodeJS.ProcessEnv = process.env,
): Mailer | undefined {
	const key = env.RESEND_API_KEY?.trim();
	if (!key) return undefined;
	const from = env.MAIL_FROM?.trim();
	if (!from)
		throw new Error("RESEND_API_KEY is set, so MAIL_FROM must be too.");
	return async (email) => {
		const response = await fetch("https://api.resend.com/emails", {
			method: "POST",
			headers: {
				authorization: `Bearer ${key}`,
				"content-type": "application/json",
			},
			body: JSON.stringify({ from, ...email }),
			signal: AbortSignal.timeout(15_000),
		});
		if (!response.ok)
			throw new Error(`Resend refused the email: ${response.status}`);
	};
}
