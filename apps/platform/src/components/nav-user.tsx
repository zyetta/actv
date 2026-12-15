import { authClient, type SessionUser } from "@actv/api-client";
import { Avatar, AvatarFallback } from "@actv/ui/components/avatar";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuGroup,
	DropdownMenuItem,
	DropdownMenuLabel,
	DropdownMenuSeparator,
	DropdownMenuTrigger,
} from "@actv/ui/components/dropdown-menu";
import { Link, useRouter } from "@tanstack/react-router";
import { BadgeCheck, ChevronsUpDown, LogOut, ShieldCheck } from "lucide-react";

const initials = (name: string) =>
	name
		.split(/[\s._@-]+/)
		.filter(Boolean)
		.slice(0, 2)
		.map((part) => part[0]?.toUpperCase())
		.join("");

export function NavUser({ user }: { user: SessionUser }) {
	const router = useRouter();

	const identity = (
		<>
			<Avatar className="size-8">
				<AvatarFallback>{initials(user.name || user.email)}</AvatarFallback>
			</Avatar>
			<div className="grid flex-1 text-left text-sm leading-tight">
				<span className="truncate font-medium">{user.name}</span>
				<span className="truncate text-xs text-muted-foreground">
					{user.email}
				</span>
			</div>
		</>
	);

	async function signOut() {
		await authClient.signOut();
		await router.invalidate();
		await router.navigate({ to: "/login" });
	}

	return (
		<DropdownMenu>
			<DropdownMenuTrigger className="flex h-9 items-center gap-2 px-2 text-sm outline-none hover:bg-background/10 focus-visible:ring-2 focus-visible:ring-primary">
				<span className="grid size-7 place-items-center bg-primary text-xs font-semibold text-primary-foreground">
					{initials(user.name || user.email)}
				</span>
				<span className="hidden sm:inline">{user.name}</span>
				<ChevronsUpDown className="size-3.5 opacity-60" />
			</DropdownMenuTrigger>
			<DropdownMenuContent className="min-w-64" align="end" sideOffset={10}>
				<DropdownMenuLabel className="p-0 font-normal">
					<div className="flex items-center gap-2 px-1 py-1.5 text-left text-sm">
						{identity}
					</div>
				</DropdownMenuLabel>
				<DropdownMenuSeparator />
				<DropdownMenuGroup>
					<DropdownMenuItem asChild>
						<Link to="/settings">
							<BadgeCheck />
							Account
						</Link>
					</DropdownMenuItem>
					<DropdownMenuItem asChild>
						<Link to="/settings/security">
							<ShieldCheck />
							Security
						</Link>
					</DropdownMenuItem>
				</DropdownMenuGroup>
				<DropdownMenuSeparator />
				<DropdownMenuItem onSelect={() => void signOut()}>
					<LogOut />
					Log out
				</DropdownMenuItem>
			</DropdownMenuContent>
		</DropdownMenu>
	);
}
