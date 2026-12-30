# Connect anything else

Anything that speaks remote MCP (Streamable HTTP) can connect to `https://<your-app>/api/mcp`.

## Clients that can sign in

Cursor, VS Code, MCP Inspector and most current clients find the sign-in page from the address alone. Add it, start the connection, say yes in the browser.

## Clients that send a header

Make a token under **Connect > Tokens**:

```json
{
  "mcpServers": {
    "hyperpolymath": {
      "url": "https://<your-app>/api/mcp",
      "headers": { "Authorization": "Bearer hpm_..." }
    }
  }
}
```

## Scripts

```bash
curl -s https://<your-app>/api/mcp \
  -H "Authorization: Bearer hpm_..." \
  -H "Content-Type: application/json" \
  -H "Accept: application/json, text/event-stream" \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/list"}'
```

`HPM_TOKEN=hpm_... node scripts/smoke-mcp.mjs https://<your-app>` checks the whole path and cleans up after itself.

## Names

Tools take an optional `bot`, the name your agent signs its changes with. Without it, the name of the connected app is used.
