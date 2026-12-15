import {
	createFileRoute,
	Outlet,
	redirect,
	useMatches,
} from "@tanstack/react-router";
import { TopBar } from "#/components/top-bar.tsx";

export const Route = createFileRoute("/_app")({
	beforeLoad: ({ context, location }) => {
		if (!context.shell.user)
			throw redirect({ to: "/login", search: { redirect: location.href } });
		return { user: context.shell.user };
	},
	component: AppLayout,
});

function AppLayout() {
	const { user } = Route.useRouteContext();
	const { title, narrow } = useMatches({
		select: (matches) => {
			const data = matches.findLast(
				(match) => match.staticData.title,
			)?.staticData;
			return { title: data?.title, narrow: data?.narrow ?? false };
		},
	});
	return (
		<div className="signal-grid min-h-svh bg-background">
			<TopBar user={user} />
			<main
				className={`mx-auto flex w-full ${narrow ? "max-w-2xl" : "max-w-6xl"} flex-col gap-8 px-4 py-8 md:px-8 md:py-12`}
			>
				{title ? (
					<div className="flex flex-wrap items-end gap-x-8 gap-y-3 border-b border-foreground pb-4">
						<h1 className="text-5xl font-semibold tracking-[-0.05em] md:text-6xl">
							{title}
						</h1>
					</div>
				) : null}
				<Outlet />
			</main>
		</div>
	);
}
