import { createFileRoute, Outlet, redirect } from "@tanstack/react-router";
import { AppShell } from "#/components/app-shell.tsx";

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
	return (
		<AppShell user={user}>
			<Outlet />
		</AppShell>
	);
}
