export type Theme = "light" | "dark";

export const THEME_COOKIE = "theme";

export function themeFromCookie(header: string | null | undefined): Theme {
	const value = header
		?.split(";")
		.map((part) => part.trim())
		.find((part) => part.startsWith(`${THEME_COOKIE}=`))
		?.slice(THEME_COOKIE.length + 1);
	return value === "dark" ? "dark" : "light";
}
