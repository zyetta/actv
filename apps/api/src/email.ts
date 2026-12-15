export interface OutboundEmail {
	to: string;
	subject: string;
	text: string;
	html: string;
}

export interface Message {
	subject: string;
	heading: string;
	body: string[];
	action: { label: string; url: string };
	note: string;
}

export const LINK_HOURS = { verify: 24, reset: 1, invite: 48 };

const INK = "#050b1f";
const BODY = "#3d4a68";
const MUTED = "#6b7590";
const PAPER = "#f3f5fa";
const BLUE = "#0b4dff";
const FONT =
	"-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";

const escapeHtml = (value: string) =>
	value
		.replaceAll("&", "&amp;")
		.replaceAll("<", "&lt;")
		.replaceAll(">", "&gt;")
		.replaceAll('"', "&quot;");

const square = (color: string) =>
	`<td width="9" height="9" style="width:9px;height:9px;background:${color};font-size:0;line-height:0">&nbsp;</td>`;

const wordmark = `<table role="presentation" cellpadding="0" cellspacing="0"><tr>
<td style="padding-right:10px"><table role="presentation" cellpadding="0" cellspacing="2"><tr>${square(INK)}${square("#9aa1b3")}</tr><tr>${square("#9aa1b3")}${square(BLUE)}</tr></table></td>
<td style="font-size:20px;line-height:24px;font-weight:650;letter-spacing:-0.02em;color:${INK}">actv</td>
</tr></table>`;

// Mail clients drop <style> and flexbox, so the layout is nested tables with inline styles.
function layout(to: string, message: Message): string {
	const address = escapeHtml(to);
	const rich = (line: string) =>
		escapeHtml(line).replaceAll(
			address,
			`<strong style="font-weight:600;color:${INK}">${address}</strong>`,
		);
	const body = message.body
		.map(
			(line) =>
				`<p style="margin:0 0 14px;font-size:15px;line-height:24px;color:${BODY}">${rich(line)}</p>`,
		)
		.join("");
	return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light">
<meta name="supported-color-schemes" content="light">
<title>${escapeHtml(message.subject)}</title>
</head>
<body style="margin:0;padding:0;background:${PAPER};font-family:${FONT};-webkit-font-smoothing:antialiased">
<div style="display:none;max-height:0;overflow:hidden;opacity:0">${escapeHtml(message.body[0] ?? "")}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${PAPER}">
<tr><td align="center" style="padding:48px 16px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px">
<tr><td style="padding-bottom:20px">${wordmark}</td></tr>
<tr><td style="background:#ffffff;border:1px solid ${INK};border-right:6px solid ${BLUE};border-bottom:6px solid ${BLUE};padding:36px 40px">
<h1 style="margin:0 0 16px;font-size:24px;line-height:30px;font-weight:650;color:${INK};letter-spacing:-0.03em">${escapeHtml(message.heading)}</h1>
${body}
<table role="presentation" cellpadding="0" cellspacing="0" style="margin:24px 0 28px"><tr>
<td style="background:${BLUE}">
<a href="${escapeHtml(message.action.url)}" style="display:inline-block;padding:13px 24px;font-size:15px;line-height:20px;font-weight:600;color:#ffffff;text-decoration:none">${escapeHtml(message.action.label)}</a>
</td>
</tr></table>
<p style="margin:0;padding-top:18px;border-top:1px solid #dde1ea;font-size:13px;line-height:20px;color:${MUTED}">${rich(message.note)}</p>
</td></tr>
<tr><td style="padding:20px 0 0;font-size:12px;line-height:18px;color:${MUTED}">actv: shared context for every agent in your team.</td></tr>
</table>
</td></tr>
</table>
</body>
</html>`;
}

export function composeEmail(to: string, message: Message): OutboundEmail {
	const text = [
		message.heading,
		"",
		...message.body,
		"",
		`${message.action.label}: ${message.action.url}`,
		"",
		message.note,
	].join("\n");
	return { to, subject: message.subject, text, html: layout(to, message) };
}

export const verifyEmail = (to: string, url: string) =>
	composeEmail(to, {
		subject: "Confirm your actv email",
		heading: "Confirm your email",
		body: [`Confirm ${to} to finish setting up your actv account.`],
		action: { label: "Confirm email", url },
		note: `This link expires in ${LINK_HOURS.verify} hours. If you didn't create an account, ignore this email.`,
	});

export const resetPasswordEmail = (to: string, url: string) =>
	composeEmail(to, {
		subject: "Reset your actv password",
		heading: "Reset your password",
		body: [
			`We got a request to reset the password for ${to}.`,
			"Choosing a new password signs you out on every device.",
		],
		action: { label: "Choose a new password", url },
		note: `This link works once and expires in ${LINK_HOURS.reset} hour. If you didn't ask for this, ignore this email and your password stays the same.`,
	});

export const inviteEmail = (
	to: string,
	url: string,
	invite: { inviter: string; org: string },
) =>
	composeEmail(to, {
		subject: `${invite.inviter} invited you to ${invite.org} on actv`,
		heading: `Join ${invite.org}`,
		body: [
			`${invite.inviter} invited ${to} to the ${invite.org} org on actv, where its agents share context and handovers.`,
		],
		action: { label: "Accept invite", url },
		note: `This invite expires in ${LINK_HOURS.invite} hours. If you weren't expecting it, ignore this email.`,
	});
