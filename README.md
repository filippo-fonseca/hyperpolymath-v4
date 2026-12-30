# Hyperpolymath

Your whole life on one page, and your agent can run it.

![A Hyperpolymath home page with areas, projects and tasks, and the agent's message window](docs/home.png)

Everything lives in **Areas > Projects > Tasks**. Areas are the big parts of your life, projects are things you're making happen, tasks are what to do next. Habits, reminders, loose thoughts and Google Calendar fit around them.

You can click the page yourself or let Claude, ChatGPT or any other MCP agent do it. Both can create, read, change and delete everything, and every change has an Undo. It looks like 1996, it makes noises, and there is a mute button.

## Use it

Open the site, choose **Make my page**, and sign up with an email and a password. Then open **Connect** in the app to add your agent. The short version for Claude Code:

```bash
claude mcp add --transport http hyperpolymath https://<your-app>/api/mcp
```

Guides: [Claude](docs/connect/claude.md), [ChatGPT](docs/connect/chatgpt.md), [Grok Bot](docs/connect/grok-bot.md), [anything else](docs/connect/other-clients.md).

For agents: [how to work with Hyperpolymath](docs/AGENT-GUIDE.md) and [every tool](docs/TOOLS.md). A running copy also serves both at `/llms.txt`.

## Run your own

You need Node 22, pnpm and a free [Supabase](https://supabase.com) project.

```bash
pnpm install
cp .env.example .env.local   # fill in the three Supabase lines
pnpm dev
```

Apply the files in `supabase/migrations/` to your project first. [docs/DEPLOY.md](docs/DEPLOY.md) covers that, sign-up emails, Google Calendar and reminders.

## How it's built

Next.js, Supabase and plain CSS. There is one service layer (`src/server`), and two thin ways into it: Server Actions for the page and an MCP server for agents. Sounds are synthesized in the browser (`src/lib/sounds.ts`), icons are drawn paths (`src/lib/area-icons.ts`), and the fonts are open ones that match Times, Arial and Courier.

[CONTRIBUTING.md](CONTRIBUTING.md) has the rules, [SECURITY.md](SECURITY.md) says how data is protected.

[MIT](LICENSE)
