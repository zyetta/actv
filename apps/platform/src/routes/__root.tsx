/// <reference types="vite/client" />

import { Button } from "@actv/ui/components/button";
import {
	Empty,
	EmptyContent,
	EmptyDescription,
	EmptyHeader,
	EmptyMedia,
	EmptyTitle,
} from "@actv/ui/components/empty";
import { Toaster } from "@actv/ui/components/sonner";
import monoFont from "@fontsource-variable/jetbrains-mono/files/jetbrains-mono-latin-wght-normal.woff2?url";
import sansFont from "@fontsource-variable/sora/files/sora-latin-wght-normal.woff2?url";
import { type QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
	createRootRouteWithContext,
	HeadContent,
	Link,
	Outlet,
	Scripts,
} from "@tanstack/react-router";
import { CompassIcon, TriangleAlertIcon } from "lucide-react";
import { useMemo, useState } from "react";
import { ThemeContext } from "#/components/theme.tsx";
import { getShell } from "#/server/functions.ts";
import styles from "#/styles.css?url";

declare module "@tanstack/react-router" {
	interface StaticDataRouteOption {
		title?: string;
		narrow?: boolean;
	}
}

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()(
	{
		head: () => ({
			meta: [
				{ charSet: "utf-8" },
				{ name: "viewport", content: "width=device-width, initial-scale=1" },
				{ title: "actv" },
			],
			links: [
				...[sansFont, monoFont].map((href) => ({
					rel: "preload",
					href,
					as: "font",
					type: "font/woff2",
					crossOrigin: "anonymous" as const,
				})),
				{ rel: "stylesheet", href: styles },
				{ rel: "icon", href: "/favicon.svg", type: "image/svg+xml" },
			],
		}),
		beforeLoad: async () => ({ shell: await getShell() }),
		loader: ({ context }) => context.shell,
		component: Root,
		notFoundComponent: NotFound,
		errorComponent: ({ error, reset }) => (
			<StatusPage
				icon={<TriangleAlertIcon />}
				title="Something went wrong"
				description={error instanceof Error ? error.message : String(error)}
				action={<Button onClick={reset}>Try again</Button>}
			/>
		),
	},
);

function Root() {
	const { queryClient } = Route.useRouteContext();
	const shell = Route.useLoaderData();
	const [theme, setTheme] = useState(shell.theme);
	const themeValue = useMemo(() => ({ theme, setTheme }), [theme]);
	return (
		<html lang="en" className="light">
			<head>
				<HeadContent />
			</head>
			<body>
				<QueryClientProvider client={queryClient}>
					<ThemeContext.Provider value={themeValue}>
						<Outlet />
					</ThemeContext.Provider>
					<Toaster theme="light" />
				</QueryClientProvider>
				<Scripts />
			</body>
		</html>
	);
}

function NotFound() {
	return (
		<StatusPage
			icon={<CompassIcon />}
			title="Page not found"
			description="The page you're looking for doesn't exist or has moved."
			action={
				<Button asChild>
					<Link to="/">Go home</Link>
				</Button>
			}
		/>
	);
}

function StatusPage(props: {
	icon: React.ReactNode;
	title: string;
	description: string;
	action: React.ReactNode;
}) {
	return (
		<div className="flex min-h-svh items-center justify-center p-6">
			<Empty>
				<EmptyHeader>
					<EmptyMedia variant="icon">{props.icon}</EmptyMedia>
					<EmptyTitle>{props.title}</EmptyTitle>
					<EmptyDescription>{props.description}</EmptyDescription>
				</EmptyHeader>
				<EmptyContent>{props.action}</EmptyContent>
			</Empty>
		</div>
	);
}
