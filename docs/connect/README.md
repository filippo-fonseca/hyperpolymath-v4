# Connect an agent

Any agent that supports remote [MCP](https://modelcontextprotocol.io) servers can run your page: areas, projects, tasks, habits, thoughts, reminders and calendar. The address is always:

```
https://<your-app>/api/mcp
```

It's ready to copy under **Connect** in the app.

| Agent | Guide |
|---|---|
| Claude (web, desktop, phone, Claude Code) | [claude.md](claude.md) |
| ChatGPT | [chatgpt.md](chatgpt.md) |
| Grok Bot | [grok-bot.md](grok-bot.md) |
| Anything else (Cursor, VS Code, scripts) | [other-clients.md](other-clients.md) |
| Waking an agent for reminders and messages | [webhook.md](webhook.md) |

Once it's connected, say:

> Use Hyperpolymath. Call get_guide, then get_overview, and tell me what's on my plate today.

The agent reads [its own guide](../AGENT-GUIDE.md), so there is nothing else to explain.

To have it use the app every day and keep its own task list in step, send it the [setup prompt](../SETUP-PROMPT.md) once. You can pause any scheduled job it makes under **Connect > Scheduled jobs**. If you want it to have a name or a habit of its own, see [STANDING-PROMPT.md](../STANDING-PROMPT.md).

## Two ways in

**Sign in (recommended).** The agent finds the sign-in page from the address, you say yes once, and it refreshes its own access. No secret to copy. End it any time under **Connect > Connected > Disconnect**.

**A token.** For clients that can only send a header. Make one under **Connect > Tokens** (shown once, starts with `hpm_`) and send `Authorization: Bearer hpm_...` or `x-api-key: hpm_...`.

The approval page shows who is asking, where you'll be sent back to, and what the agent can do. If you didn't start the connection yourself, choose **No**.

## If something goes wrong

- **"This app couldn't be identified" or "This sign-in link doesn't look right."** Remove the connector in the agent and add it again.
- **The agent says it's disconnected.** Someone pressed Disconnect, or an old key was replayed and the connection was ended to be safe. Connect again.
- **It can't reach the server.** Claude, ChatGPT and Grok Bot connect from their own clouds, so `localhost` won't work. Use a public https address.

## How sign-in works

Hyperpolymath is its own OAuth 2.1 server, following the [MCP authorization spec](https://modelcontextprotocol.io/specification/2025-11-25/basic/authorization).

| Piece | Where |
|---|---|
| Protected resource metadata (RFC 9728) | `/.well-known/oauth-protected-resource` |
| Authorization server metadata (RFC 8414) | `/.well-known/oauth-authorization-server` |
| Client registration (RFC 7591) | `POST /api/oauth/register`, or a `client_id` that is an https URL to the client's metadata |
| Approval page | `/oauth/authorize` |
| Tokens | `POST /api/oauth/token` (authorization code with PKCE S256, refresh token) |
| Revocation (RFC 7009) | `POST /api/oauth/revoke` |

- Every client is public and must use PKCE with S256.
- Access tokens last an hour and only work on this server's `/api/mcp`. Refresh tokens last 60 days and are single use. Replaying a spent one ends the connection.
- Only SHA-256 hashes of codes and tokens are stored.
- Return addresses must be https, a loopback address, or an app scheme like `cursor://`.
