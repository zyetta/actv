import type { ReactNode } from "react";
import { Wordmark } from "#/components/auth-page.tsx";

export const CONTACT = "https://github.com/zyetta/actv/issues";

export function LegalPage({
	title,
	children,
}: {
	title: string;
	children: ReactNode;
}) {
	return (
		<div className="min-h-svh bg-background">
			<div className="mx-auto max-w-2xl px-6 py-8 md:px-10">
				<Wordmark />
				<article className="mt-12 flex flex-col gap-4 pb-16 leading-7 text-muted-foreground [&_h2]:mt-6 [&_h2]:text-lg [&_h2]:font-semibold [&_h2]:text-foreground [&_a]:text-primary [&_a]:underline">
					<h1 className="text-4xl font-semibold tracking-[-0.04em] text-foreground">
						{title}
					</h1>
					{children}
				</article>
			</div>
		</div>
	);
}
