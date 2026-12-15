# actv

**Agent Context Transfer Vault.** One place where every AI agent your team uses reads and writes the same
context. A Claude Code session leaves a handover, and a claude.ai chat on your phone picks it up. Nobody copies
and pastes.

![Workspaces in an org](docs/screenshots/workspaces.png)

## What it does

- **One connector for every agent.** Claude Code, claude.ai, Claude Desktop, ChatGPT, Codex, Cursor, VS Code,
  Gemini CLI and any other MCP client use the same address.
- **Context shared across an org.** Each org has shared workspaces every member can read and write, plus a
  private scratch workspace per person whose files expire after a set number of idle days.
- **Structured handovers.** An agent saves what it did, what was decided and what's left. The next session finds
  open handovers first and marks them picked up, with who took them.
- **A shell agents already know.** Agents work with `ls`, `cat`, `grep`, `sed`, `find` and pipes on a virtual
  filesystem that can't reach the host.
- **Nothing is lost.** Every change is versioned and attributed to the person and the agent that made it.
  Deleted files go to `.trash`.
- **A web app for people.** Browse, create, edit and delete workspaces and files; invite members; copy the
  setup for each agent.

|                                                |                                                      |
| ---------------------------------------------- | ---------------------------------------------------- |
| ![A workspace](docs/screenshots/workspace.png) | ![A handover](docs/screenshots/handover.png)         |
| ![Members](docs/screenshots/members.png)       | ![Connect your agents](docs/screenshots/connect.png) |

## How agents use it

The MCP server has three tools:

| Tool      | What it's for                                                                       |
| --------- | ----------------------------------------------------------------------------------- |
| `context` | Start of a session: open handovers, recent changes and the workspaces you can reach |
| `bash`    | Read, search and edit workspace files with ordinary shell commands                  |
| `save`    | Save a handover, a note or an output, and add it to the workspace index             |

Files live at `/<org>/<workspace>/<path>`. A handover is markdown with frontmatter (`status`, `from`,
`picked_up_by`, `repos`, `files`), so the next agent reads decisions and open items rather than a summary.

## Setup

1. **Run it.** Download [`compose.yaml`](compose.yaml), then:

   ```bash
   export PLATFORM_URL=https://actv.example.com     # the public address people and agents use
   export BETTER_AUTH_SECRET=$(openssl rand -base64 32)
   docker compose up -d
   ```

   The app listens on port 3000; put it behind HTTPS (a reverse proxy or a tunnel). Everything, files and their
   history included, is stored in the database: embedded Postgres in the `actv-data` volume by default. To use
   your own Postgres, set `DATABASE_URL` on `api` and drop `ALLOW_PGLITE`; the containers then hold no
   state, so one database backup covers everything and several `api` instances can share it.
2. **Create an account.** Open the app, choose Create an account, then create your org. Anyone who can reach
   the address can sign up; see [Sign-up](#sign-up) for email confirmation and bot protection.
3. **Invite your team.** Members, Invite, then send the link. Each person gets a private workspace when they
   join.
4. **Connect your agents.** The Connect page has the command or steps for each agent. For Claude Code:

   ```bash
   claude mcp add --transport http actv https://your-host/mcp
   ```

   Agents that run on your machine sign in with your actv account and connect without an approval step.
   Web apps such as claude.ai and ChatGPT ask you to approve once.

claude.ai and ChatGPT connect from their own servers, so they need actv on a public HTTPS address.

## Sign-up

Sign-up is open. These variables on `api` (and the site key on `platform`) make it safe on a public address:

| Variable                                     | Effect                                                                                                 |
| -------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| `RESEND_API_KEY`, `MAIL_FROM`                | Sends confirmation, password reset and invite emails. Without them, email isn't confirmed              |
| `TURNSTILE_SECRET_KEY`, `TURNSTILE_SITE_KEY` | Cloudflare Turnstile on sign-up and password reset                                                     |
| `ACTV_TRUST_CLOUDFLARE=1`                    | Limits attempts per IP using `cf-connecting-ip`. Set it only when all traffic comes through Cloudflare |
| `ACTV_ORG_STORAGE_MB`                        | File storage per org, 100 MB by default                                                                |

Attempts are also limited per email address, so the reset and confirmation forms can't flood someone's inbox.
People can delete their account in Settings, which also deletes every org where they are the only member.

## What's inside

| Path                  | What it is                                                                |
| --------------------- | ------------------------------------------------------------------------- |
| `apps/api`            | Hono on Bun: the only process that opens the database. Auth, REST and MCP |
| `apps/platform`       | TanStack Start: the app people use. Calls `api`, never the database       |
| `apps/worker`         | pg-boss worker for scheduled jobs                                         |
| `packages/api-client` | The auth client, typed API client and proxy that `platform` uses          |
| `packages/db`         | drizzle schema and migrations, and `openDatabase()`                       |
| `packages/ui`         | shadcn components and the themes                                          |

## How the apps fit together

- **`platform` proxies `/api/*`, `/mcp` and `/.well-known/*` to `api`**, in dev (Vite) and in production
  (`server.ts`). Cookies are first-party and there is no CORS.
- **`api` enforces every rule.** `platform` only decides what to show.

## MCP

`api` serves MCP at `${PLATFORM_URL}/mcp`. Clients sign in with OAuth 2.1: they find the auth server through
`/.well-known/oauth-protected-resource`, identify themselves with a Client ID Metadata Document or register
themselves (RFC 7591), and send the user through platform's `/login` and `/consent` pages. Tokens need the
`workspace` scope. A client whose redirect is on localhost skips the consent screen, since only the user's own
machine can receive that code.

`api` fetches a client's metadata document only from public addresses, pinning the address it checked. It tries
IPv4 first and falls back to the next address, so IPv4-only hosts (Docker's default) can sign in claude.ai and Claude
Code.

## Database

- **Without `DATABASE_URL`:** PGlite, stored in `.data/db` (`PGLITE_DIR` moves it). One process per folder, so
  `bun run dev` runs the worker inside `api`.
- **With `DATABASE_URL`:** that Postgres server; `api` and the worker run as separate processes.
- **Files** live in the database too (`workspace_files`, with every version in `workspace_versions` and
  `file_revisions`). Writes to a workspace hold a Postgres advisory lock.
- To change the schema, edit `packages/db/src/schema.ts`, then run `bun --filter @actv/db generate`. After
  changing Better Auth plugins, run `bun --filter @actv/api auth:generate` first.
- **Postgres tests** run when `ACTV_PG_TEST_SERVER` points at a server.

## Commands

```bash
bun install
bun run dev        # platform on :3000, api on :3100 (worker inside it)
bun run typecheck
bun run lint       # Biome; `bun run format` fixes
bun run build
```

Run single test files (`cd apps/api && bun --bun vitest run <file>`) rather than the whole suite.

## Deploying

Images are published to Docker Hub as [`zyetta/actv`](https://hub.docker.com/r/zyetta/actv) for amd64
and arm64: `latest` and the version (`1.2.3`, `1.2`, `1`) for each `v*` tag, and `main` for every merge. One image runs every service; only the command changes:

| Service  | Command                              | Port | Needs                                                |
| -------- | ------------------------------------ | ---- | ---------------------------------------------------- |
| api      | `bun apps/api/src/main.ts` (default) | 3100 | `DATABASE_URL`, `BETTER_AUTH_SECRET`, `PLATFORM_URL` |
| platform | `bun apps/platform/server.ts`        | 3000 | `API_URL` (e.g. `http://api:3100`)                   |
| worker   | `bun apps/worker/src/main.ts`        |      | `DATABASE_URL`                                       |

- **`BETTER_AUTH_SECRET`** signs sessions and OAuth state. Changing it signs everyone out.
- **`PLATFORM_URL`** is the public HTTPS origin, the OAuth issuer and the MCP resource; changing it invalidates
  MCP tokens.
- **Expose `api` only to `platform`.** Everything public goes through `platform`.
- In production a missing `DATABASE_URL` is an error unless `ALLOW_PGLITE=1`.

## UI

- **Theme:** `packages/ui/src/styles/base.css` connects Tailwind to CSS variables, and
  `styles/themes/signal.css` sets them for light and dark.
- **Components:** shadcn atoms live in `packages/ui/src/components/` (`@actv/ui/components/<name>`), and the
  app's own components in `apps/platform/src/components/`. Add an atom with `bun run ui:add <component>`; the
  wrapper pins versions and keeps shadcn's default colours out of `base.css`.
- **Rules:** `themes.test.ts` fails if a component uses a raw colour instead of a theme class, or if the theme
  misses a variable `base.css` uses. Every clickable element shows a pointer, set once in `base.css`.

## License

[Apache-2.0](LICENSE)
