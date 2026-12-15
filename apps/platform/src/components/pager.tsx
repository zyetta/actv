import { ChevronLeft, ChevronRight } from "lucide-react";

const cell =
	"grid h-8 min-w-8 place-items-center border-l border-foreground px-2 font-mono text-xs transition-colors hover:bg-accent disabled:pointer-events-none disabled:opacity-35";

function window5(page: number, pages: number): number[] {
	const start = Math.max(1, Math.min(page - 2, pages - 4));
	return Array.from(
		{ length: Math.min(5, pages) },
		(_, index) => start + index,
	);
}

export function Pager({
	page,
	pageSize,
	total,
	onPage,
}: {
	page: number;
	pageSize: number;
	total: number;
	onPage: (page: number) => void;
}) {
	const pages = Math.max(1, Math.ceil(total / pageSize));
	const from = total === 0 ? 0 : (page - 1) * pageSize + 1;
	const to = Math.min(total, page * pageSize);
	return (
		<div className="flex items-center justify-between gap-4 border-t border-foreground pl-5">
			<span className="font-mono text-xs text-muted-foreground">
				{from}-{to} of {total}
			</span>
			<nav aria-label="Pages" className="flex">
				<button
					type="button"
					className={cell}
					disabled={page <= 1}
					onClick={() => onPage(page - 1)}
					aria-label="Previous page"
				>
					<ChevronLeft className="size-3.5" />
				</button>
				{window5(page, pages).map((n) => (
					<button
						key={n}
						type="button"
						className={
							n === page
								? `${cell} bg-foreground text-background hover:bg-foreground`
								: cell
						}
						aria-current={n === page ? "page" : undefined}
						onClick={() => onPage(n)}
					>
						{n}
					</button>
				))}
				<button
					type="button"
					className={cell}
					disabled={page >= pages}
					onClick={() => onPage(page + 1)}
					aria-label="Next page"
				>
					<ChevronRight className="size-3.5" />
				</button>
			</nav>
		</div>
	);
}
