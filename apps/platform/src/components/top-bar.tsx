import type { SessionUser } from "@actv/api-client";
import { Link, useRouterState } from "@tanstack/react-router";
import { Wordmark } from "#/components/auth-page.tsx";
import { NavUser } from "#/components/nav-user.tsx";
import { OrgSwitcher } from "#/components/org-switcher.tsx";

const NAV = [
	{
		title: "Workspaces",
		to: "/",
		owns: (p: string) => p === "/" || p.startsWith("/w/"),
	},
	{
		title: "Members",
		to: "/members",
		owns: (p: string) => p.startsWith("/members"),
	},
	{
		title: "Connect",
		to: "/connect",
		owns: (p: string) => p.startsWith("/connect"),
	},
] as const;

export function TopBar({ user }: { user: SessionUser }) {
	const pathname = useRouterState({ select: (s) => s.location.pathname });
	return (
		<header className="sticky top-0 z-20 bg-foreground text-background">
			<div className="flex h-14 items-stretch gap-2 px-4 md:gap-6 md:px-8">
				<div className="flex items-center">
					<Wordmark />
				</div>
				<div className="flex items-center border-x border-background/15 px-2">
					<OrgSwitcher />
				</div>
				<nav className="flex min-w-0 items-stretch overflow-x-auto [scrollbar-width:none]">
					{NAV.map((item) => (
						<Link
							key={item.to}
							to={item.to}
							aria-current={item.owns(pathname) ? "page" : undefined}
							className="flex items-center border-b-4 border-transparent px-3 pt-1 text-sm text-background/65 transition-colors hover:text-background aria-[current=page]:border-primary aria-[current=page]:text-background"
						>
							{item.title}
						</Link>
					))}
				</nav>
				<div className="ml-auto flex items-center">
					<NavUser user={user} />
				</div>
			</div>
		</header>
	);
}
