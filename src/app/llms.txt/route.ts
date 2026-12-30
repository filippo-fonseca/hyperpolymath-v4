import { guideMarkdown } from "@/server/agent-guide";
import { requestOrigin } from "@/server/oauth-http";

// What an agent (or a person setting one up) needs, at a well-known address.
// Public: it describes the tools and holds no one's data.

export function GET(req: Request) {
  const text = `# Hyperpolymath

> A personal life organizer: Areas > Projects > Tasks, plus habits, loose thoughts, reminders and calendar. A person uses the web app; you use the MCP server.

## Connect

- MCP server (Streamable HTTP): ${requestOrigin(req)}/api/mcp
- Sign in with OAuth 2.1. Clients that support it find the sign-in screen from that address alone.
- No OAuth? Send \`Authorization: Bearer hpm_...\` with a personal token from Settings in the app.
- After connecting, call \`get_overview\`. \`get_guide\` returns the text below.

${guideMarkdown()}
`;
  return new Response(text, { headers: { "content-type": "text/plain; charset=utf-8" } });
}
