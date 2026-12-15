export function requestOrigin(request: Request): string {
	const host =
		request.headers.get("x-forwarded-host") ??
		request.headers.get("host") ??
		new URL(request.url).host;
	const proto =
		request.headers.get("x-forwarded-proto") ??
		(/^(localhost|127\.)/.test(host) ? "http" : "https");
	return `${proto}://${host}`;
}
