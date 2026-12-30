# Connect Grok Bot

MCP servers are account-wide in Grok Bot, so do this once and every bot has it.

## Sign in (recommended)

1. Open **Connect apps > Add a custom connector**.
2. Choose **Remote HTTPS**, name it `Hyperpolymath`, and paste `https://<your-app>/api/mcp`. Leave the headers empty.
3. Save, sign in on the card that appears, then **Yes, connect**.

"Still signing in?" can sit there for a while. Saying yes in Hyperpolymath finishes it.

## With a token

Make one under **Connect > Tokens**, then add the same connector with the header `Authorization: Bearer hpm_...`.

## Reminders that reach you

Grok Bot can be woken by a webhook, so due reminders and messages you type in the app arrive on their own:

1. Ask your bot: *Create a routine called "Hyperpolymath" with a webhook trigger. When it runs, the input is JSON from Hyperpolymath. Follow its `instructions` field.*
2. It gives you a webhook address and a key.
3. In Hyperpolymath, open **Settings > Add webhook** and paste both.

[webhook.md](webhook.md) has what gets sent.
