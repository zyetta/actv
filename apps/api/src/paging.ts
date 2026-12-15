export interface Page<T> {
	items: T[];
	total: number;
	page: number;
	pageSize: number;
}

const whole = (value: string | undefined, fallback: number) => {
	const n = Number.parseInt(value ?? "", 10);
	return Number.isFinite(n) && n > 0 ? n : fallback;
};

export function paginate<T>(
	items: T[],
	query: { page?: string; pageSize?: string },
): Page<T> {
	const pageSize = Math.min(whole(query.pageSize, 20), 100);
	const lastPage = Math.max(1, Math.ceil(items.length / pageSize));
	const page = Math.min(whole(query.page, 1), lastPage);
	const start = (page - 1) * pageSize;
	return {
		items: items.slice(start, start + pageSize),
		total: items.length,
		page,
		pageSize,
	};
}
