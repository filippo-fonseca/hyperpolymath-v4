import { readFileSync, writeFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { buildMcpServer } from "./mcp";
import { guideMarkdown } from "./agent-guide";
import { setupPrompt } from "@/lib/setup-prompt";

// docs/AGENT-GUIDE.md, docs/TOOLS.md and docs/SETUP-PROMPT.md are written from the code, so the docs
// can't drift from the server. `pnpm docs:agent` rewrites them; this fails when
// they are out of date.

type Schema = { type?: string | string[]; enum?: unknown[]; anyOf?: Schema[]; oneOf?: Schema[]; items?: Schema; description?: string };

function typeOf(s: Schema): string {
  if (s.enum) return s.enum.map((v) => `\`${String(v)}\``).join(", ");
  const options = s.anyOf ?? s.oneOf;
  if (options) return options.some((o) => o.type === "object") ? `object${options.some((o) => o.type === "null") ? " or null" : ""}` : options.map(typeOf).join(" or ");
  if (s.type === "array") return `list of ${s.items ? typeOf(s.items) : "values"}`;
  return Array.isArray(s.type) ? s.type.join(" or ") : (s.type ?? "any");
}

const cell = (s: string) => s.replace(/\|/g, "\\|").replace(/\n/g, " ");

async function connect() {
  const server = buildMcpServer("00000000-0000-0000-0000-000000000000");
  const client = new Client({ name: "docs", version: "0" });
  const [a, b] = InMemoryTransport.createLinkedPair();
  await Promise.all([server.connect(a), client.connect(b)]);
  return client;
}

async function toolsDoc() {
  const client = await connect();
  const { tools } = await client.listTools();
  await client.close();
  const parts = tools.map((t) => {
    const props = Object.entries((t.inputSchema.properties ?? {}) as Record<string, Schema>).filter(([k]) => k !== "bot");
    const required = new Set(t.inputSchema.required ?? []);
    const badge = t.annotations?.readOnlyHint ? " *(read only)*" : t.annotations?.destructiveHint ? " *(deletes)*" : "";
    const table = props.length
      ? `\n\n| Input | Type | Notes |\n|---|---|---|\n${props
          .map(([k, s]) => `| \`${k}\`${required.has(k) ? " (required)" : ""} | ${cell(typeOf(s))} | ${cell(s.description ?? "")} |`)
          .join("\n")}`
      : "";
    return `### ${t.name}\n\n${t.description}${badge}${table}`;
  });
  return `# MCP tools\n\nWritten from the server by \`pnpm docs:agent\`. Do not edit by hand.\n\nEvery tool also takes an optional \`bot\`: your agent's name, which signs the change. Changes to what the owner has can be undone with \`revert_action\`.\n\n${parts.join("\n\n")}\n`;
}

const guideDoc = `# Agent guide\n\nWritten from \`src/server/agent-guide.ts\` by \`pnpm docs:agent\`. Do not edit by hand. Agents get the same text from the \`get_guide\` tool and from \`/llms.txt\` on a deployment. Every tool and its inputs are in [TOOLS.md](TOOLS.md).\n\n${guideMarkdown()}\n`;

const setupDoc = `# Setup prompt\n\nWritten from \`src/lib/setup-prompt.ts\` by \`pnpm docs:agent\`. Do not edit by hand.\n\nPaste this into your agent once. It learns what to save, suggests your areas, and keeps its own task list in step with the app if it has one. The **Connect** page has it with your address filled in.\n\n\`\`\`text\n${setupPrompt("https://<your-app>/api/mcp")}\n\`\`\`\n`;

describe("agent docs", () => {
  it("match the server", async () => {
    const files: [string, string][] = [
      ["docs/AGENT-GUIDE.md", guideDoc],
      ["docs/TOOLS.md", await toolsDoc()],
      ["docs/SETUP-PROMPT.md", setupDoc],
    ];
    for (const [path, text] of files) {
      if (process.env.UPDATE_DOCS) writeFileSync(path, text);
      expect(readFileSync(path, "utf8"), `${path} is out of date: run pnpm docs:agent`).toBe(text);
    }
  });

  it("only name tools that exist", async () => {
    const client = await connect();
    const names = new Set((await client.listTools()).tools.map((t) => t.name));
    await client.close();
    const mentioned = new Set(`${guideMarkdown()}\n${setupPrompt("")}`.match(/\b(?:create|list|get|update|delete|complete|reopen|set|snooze|cancel|log|convert|mark|add|read|reply|review|revert|register|start_routine|finish_routine)_[a-z_]+\b/g));
    expect([...mentioned].filter((m) => !names.has(m))).toEqual([]);
  });

  it("covers create, read, update and delete for everything the owner has", async () => {
    const client = await connect();
    const names = new Set((await client.listTools()).tools.map((t) => t.name));
    await client.close();
    const crud = {
      area: ["create_area", "get_area", "update_area", "delete_area"],
      project: ["create_project", "get_project", "update_project", "delete_project"],
      task: ["create_task", "list_tasks", "update_task", "delete_task"],
      thought: ["create_capture", "list_captures", "update_capture", "delete_capture"],
      habit: ["create_habit", "list_habits", "update_habit", "delete_habit"],
      reminder: ["set_reminder", "list_reminders", "update_reminder", "cancel_reminder"],
      event: ["create_event", "list_events", "update_event", "delete_event"],
    };
    for (const tools of Object.values(crud)) for (const t of tools) expect(names, t).toContain(t);
  });
});
