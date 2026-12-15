import { createFileRoute } from "@tanstack/react-router";
import { requestOrigin } from "#/server/origin.ts";

export const Route = createFileRoute("/robots.txt")({
	server: {
		handlers: {
			GET: ({ request }) =>
				new Response(
					`User-agent: *\nAllow: /\nDisallow: /api/\nDisallow: /w/\nDisallow: /settings\nDisallow: /members\nDisallow: /connect\nDisallow: /invite/\n\nSitemap: ${requestOrigin(request)}/sitemap.xml\n`,
					{ headers: { "content-type": "text/plain; charset=utf-8" } },
				),
		},
	},
});
