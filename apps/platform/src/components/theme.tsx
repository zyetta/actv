import type { Theme } from "@actv/ui/theme";
import { createContext, useContext } from "react";

export const ThemeContext = createContext<{
	theme: Theme;
	setTheme: (theme: Theme) => void;
}>({ theme: "light", setTheme: () => {} });

export const useTheme = () => useContext(ThemeContext);
