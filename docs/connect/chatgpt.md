# Connect ChatGPT

ChatGPT adds custom MCP servers from its website. OpenAI moves these menus around; the steps match ChatGPT as of November 2026.

1. On the web, open **Settings > Apps** (sometimes **Apps & Connectors**) **> Advanced settings** and turn on **Developer mode**.
2. Choose **Create app**.
3. Name it `Hyperpolymath`, paste `https://<your-app>/api/mcp`, and set **Authentication** to **OAuth**.
4. Accept the notice and choose **Create**.
5. Sign on if asked, then **Yes, connect**.
6. In a new chat, turn it on from the **+** menu.

Some accounts have **Plugins > + > Add custom MCP server** instead, with the same fields.

Then say: *Use Hyperpolymath. Call get_guide, then get_overview, and tell me what's on my plate today.*

## Good to know

- ChatGPT asks you to confirm each change. That's its own rule.
- Developer mode comes with paid plans, and a workspace admin may have to allow it. If the tools show as read-only, check OpenAI's help center for your plan.
- ChatGPT has no box for a token, so sign-in is the only way.
