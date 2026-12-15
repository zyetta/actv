# Agent notes

- Commands: `bun install`, `bun run dev`, `bun run typecheck`, `bun run lint`. Run single test files, never the whole suite.
- Apps: `api` (:3100) owns the database and all auth; `platform` (:3000) never touches the database and proxies `/api`, `/mcp` and `/.well-known` to `api`. Put every access rule in `api`.
- Database: without `DATABASE_URL` the app uses PGlite in `.data/db`, and `bun run dev` runs the worker inside `api`. With it set, the app uses Postgres and `api` and worker run separately.
- Auth is Better Auth (`apps/api/src/auth.ts`). Don't hand-roll auth; reach for a Better Auth plugin first.
- The design is `docs/superpowers/specs/2026-12-15-actv-design.md`; it is the authority on behaviour.
