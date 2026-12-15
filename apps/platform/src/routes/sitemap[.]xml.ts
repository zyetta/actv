import { createFileRoute } from "@tanstack/react-router";
import { requestOrigin } from "#/server/origin.ts";

const PAGES = ["/", "/signup", "/login", "/terms", "/privacy"];

export const Route = createFileRoute("/sitemap.xml")({
	server: {
		handlers: {
			GET: ({ request }) => {
				const origin = requestOrigin(request);
				const urls = PAGES.map(
					(path) => `  <url><loc>${origin}${path}</loc></url>`,
				).join("\n");
				return new Response(
					`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`,
					{ headers: { "content-type": "application/xml; charset=utf-8" } },
				);
			},
		},
	},
});
