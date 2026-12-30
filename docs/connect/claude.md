# Connect Claude

Claude signs in with Hyperpolymath, so there is no token to copy. Checked against Claude's documentation in December 2026.

## Claude on the web, desktop and phone

1. Open [Customize > Connectors](https://claude.ai/customize/connectors) and choose **Add custom connector**.
2. Name it `Hyperpolymath` and paste `https://<your-app>/api/mcp`.
3. Keep the sign-in settings it finds ("Sign in now" and "Use Claude's published identity") and choose **Add**.
4. Choose **Connect**. Sign on if asked, then **Yes, connect**.
5. In a chat, it's under **+ > Connectors**.

The free plan allows one custom connector. On Team and Enterprise, an owner adds it under **Organization settings > Connectors**, then each person connects.

## Claude Code

```bash
claude mcp add --transport http hyperpolymath https://<your-app>/api/mcp
```

Then type `/mcp` in Claude Code, pick hyperpolymath, and sign in.

On a machine without a browser, make a token under **Connect > Tokens** and add it as a header:

```bash
claude mcp add --transport http hyperpolymath https://<your-app>/api/mcp \
  --header "Authorization: Bearer hpm_..."
```

## Then

Say: *Use Hyperpolymath. Call get_guide, then get_overview, and tell me what's on my plate today.*

To change sign-in settings later, remove the connector and add it again.
