# Hyperpolymath v4

Areas > Projects > Tasks on one page, run by the owner in the UI and by their agent over MCP. Both must be able to create, read, update and delete everything. Read `README.md` first, then `AGENTS.md` (Next.js 16 has breaking changes; check `node_modules/next/dist/docs/` before writing Next code).

## Architecture rules
- **One service layer, two front doors.** All reads and writes go through `src/server/*` services. Server Actions (`src/app/actions/*`, via `userCtx()`) and the MCP server (`src/server/mcp.ts`) are thin wrappers. Never write to Supabase from the browser.
- **The DB is the source of truth.** The browser only reads through RLS for Realtime, then `router.refresh()`.
- **Every write is logged.** Services call `logAction` with before/after snapshots so the activity view can revert. New entity types must be handled by `revertAction` in `src/server/log.ts`.
- **Scope every query by `user_id`.** Services use the secret key, which bypasses RLS.
- **Text can point at things.** `@Name` in any text becomes a row in `links` when it is saved (`src/server/links.ts`, called from `logAction`). Use `MentionField` to write text and `Linked` to show it.
- **The agent docs are generated.** Edit `src/server/agent-guide.ts`, `src/lib/setup-prompt.ts` or a tool description in `src/server/mcp.ts`, then run `pnpm docs:agent`. A test fails when they drift.
- **Your own changes show at once.** Pass an `op` (`src/lib/changes.ts`) to `act()` so the page changes before the server answers. Changes made elsewhere arrive through `realtime.tsx`.
- **Undo and redo are read from the log.** `src/lib/undo.ts` works out what is next from your own lines, and a redo is the undo of an undo. An undo puts back only the fields that action changed, so an action's `before` and `after` must be whole rows.
- **Everything can be dragged.** Spread `drag()` on what can be picked up and `drop()` on what takes it (`src/components/app/drag.tsx`). What a drop does is decided in `src/lib/drag.ts`, which has the tests.
- **Everything has a menu.** Put a `More` from `src/components/app/more.tsx` on each thing and `data-menu` on its row, which also opens it on right-click. Menus and dropdowns come from `src/components/ui/menu.tsx`, and days, times, places and repeats from `src/components/app/pickers.tsx`. Never a native `<select>` or date box.
- **Edit where it stands.** Names, notes and details are an `EditText` or a `Prop` (`src/components/app/inline.tsx`) that saves on its own, not a form with OK and Cancel.
- **Steps are notes.** A task's steps are `- [ ]` lines of its notes (`src/lib/steps.ts`). What a day could take on and how a week went come from `src/lib/plan.ts`, for the page and for agents alike.
- **One page, many views.** Views come from the address (`src/components/app/nav.tsx`) and never wait on the server.
- **The look is a 1996 web page in a desktop window.** Plain CSS in `src/app/globals.css`, drawn icons, open fonts, a synthesized sound for each kind of change. Things you can point at (events, dates, projects, people) are solid pills from `src/components/app/pill.tsx`, never bare text. Long lists scroll inside their box.
- **Stay small.** No background AI on writes, no UI kits, one migration tree in `supabase/migrations/`. Regenerate `src/lib/database.types.ts` after schema changes.

## Workflow
- Work on a branch and open a pull request. Never push to `main` without asking.
- Commit often and atomically: one logical unit per commit, explicit pathspecs, conventional messages.
- **This repo is public.** No secrets, no personal data, no real-account seed data or bot transcripts. Config comes from env vars (see `docs/DEPLOY.md`).
- Gates: `pnpm typecheck`, `pnpm lint`, `pnpm test`, `pnpm build`. Integration tests in `src/server/integration.test.ts` run when `.env.local` has the secret key.
- Use Node 22+.
- UI copy and docs: avoid em dashes.
