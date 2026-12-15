import { defineConfig } from "vitest/config";

export default defineConfig({
	test: {
		setupFiles: ["./test/setup.ts"],
		// PGlite's first open in a file loads WASM and runs migrations, which takes over 5s on CI runners.
		testTimeout: 30_000,
	},
});
