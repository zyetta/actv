// With PGlite the worker runs inside the web process, because two processes must not share one PGlite folder.
if (process.env.DATABASE_URL) await import("./main.ts");
else console.info("worker: runs inside web while DATABASE_URL is unset");

export {};
