<p align="center">
  <a href="https://v4.hyperpolymath.com"><img src="docs/banner.png" alt="Hyperpolymath. Productivity made so simple it's ____" width="100%"></a>
</p>

<p align="center">
  <a href="https://github.com/filippo-fonseca/hyperpolymath-v4/actions/workflows/ci.yml"><img src="https://github.com/filippo-fonseca/hyperpolymath-v4/actions/workflows/ci.yml/badge.svg" alt="CI"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-0000ee" alt="MIT license"></a>
  <a href="docs/TOOLS.md"><img src="https://img.shields.io/badge/agents-MCP-ffee00" alt="Works with MCP agents"></a>
  <a href="CONTRIBUTING.md"><img src="https://img.shields.io/badge/pull_requests-welcome-5bd15b" alt="Pull requests welcome"></a>
</p>

<p align="center">
  <b><a href="https://v4.hyperpolymath.com">Use it</a></b> |
  <b><a href="https://v4.hyperpolymath.com/download">Download it</a></b> |
  <b><a href="docs/connect/README.md">Connect your agent</a></b> |
  <b><a href="docs/README.md">Docs</a></b> |
  <b><a href="#run-your-own">Run your own</a></b>
</p>

In 1996 a web page was a page. Nothing pinged, nothing followed you around, and when you were done you hung up. Hyperpolymath is a place for your whole life that feels like that, with one thing that's new: **an agent runs it.** Tell Claude, ChatGPT or any other MCP agent what's on your mind and it files, plans and checks things off. When you want to see everything or move something yourself, the page is right there and every button works.

![A home page with areas, projects and tasks, and the agent's message window beside it](docs/home.png)

## What's in it

Everything lives in **Areas > Projects > Tasks**. Areas are the big parts of your life, projects are things you're making happen, tasks are what to do next. Around them:

| | |
|---|---|
| **@ anything** | Type `@` in any field to link a person, project, task, Drive file or email. `@Name` adds someone new to your people. |
| **People** | A page for each person with everything that mentions them, and a nudge when it's been a while. |
| **Command+K** | One box to find anything, start anything, or tell your agent something. The search is indexed in Postgres and forgives typos in names. |
| **The map** | Your whole life as dots and lines. |
| **A page for each day** | What was on, what got done, what you thought, and a note. |
| **While you were away** | What your agent did since your last visit, each with an Undo. |
| **Habits, reminders, thoughts, Google Calendar** | They fit around the rest. |
| **The noises** | It dials up when it starts. There is a mute button. |

You and your agent can both create, read, change and delete everything. Every change is logged and has an Undo.

| Find or do anything | The map |
|---|---|
| ![The Command+K window with results for "mar"](docs/find.png) | ![A graph of areas, projects, tasks and people](docs/map.png) |

## Connect your agent

Sign up, then open **Connect** in the app. For Claude Code it's one line:

```bash
claude mcp add --transport http hyperpolymath https://v4.hyperpolymath.com/api/mcp
```

Guides: [Claude](docs/connect/claude.md), [ChatGPT](docs/connect/chatgpt.md), [Grok Bot](docs/connect/grok-bot.md), [anything else](docs/connect/other-clients.md). Agents read [their own guide](docs/AGENT-GUIDE.md) and [every tool](docs/TOOLS.md), also served at `/llms.txt`.

## Get the app

It works in any browser. There are also small [Mac, Windows and Linux apps](https://v4.hyperpolymath.com/download), and phones can add it to the home screen. The desktop app lives in [`desktop/`](desktop/README.md).

## Run your own

You need Node 22, pnpm and a free [Supabase](https://supabase.com) project.

```bash
git clone https://github.com/filippo-fonseca/hyperpolymath-v4 && cd hyperpolymath-v4
pnpm install
cp .env.example .env.local   # fill in the three Supabase lines
pnpm dev
```

Apply the files in `supabase/migrations/` to your project first. [docs/DEPLOY.md](docs/DEPLOY.md) covers that, putting it online, sign-up emails, Google and reminders.

## How it's built

```mermaid
flowchart LR
  you([You]) --> page[The page<br/>Next.js and plain CSS]
  agent([Your agent]) --> mcp[MCP server<br/>OAuth or a token]
  page -- Server Actions --> services
  mcp --> services[One service layer<br/>src/server]
  services -- every write is logged --> db[(Supabase Postgres)]
  services <--> google[Google Calendar,<br/>Drive and Gmail]
  db -- live updates --> page
  db -- reminders, every minute --> hook[Your agent's webhook]
```

There is one service layer and two thin ways into it, so the page and the agent can never disagree about what's allowed. Sounds are synthesized in the browser (`src/lib/sounds.ts`), icons are drawn paths (`src/lib/area-icons.ts`), and the fonts are open ones that match Times, Arial and Courier. There are no samples, icon packs or UI kits.

## Help out

[CONTRIBUTING.md](CONTRIBUTING.md) has the setup and the few rules that matter. [SECURITY.md](SECURITY.md) says how data is protected and how to report a problem. Be nice: [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md).

Made by [Filippo Fonseca](https://github.com/filippo-fonseca) ([LinkedIn](https://linkedin.com/in/filippo-fonseca)). [MIT](LICENSE) licensed.
