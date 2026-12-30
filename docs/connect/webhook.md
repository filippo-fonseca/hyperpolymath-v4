# Wake your agent

MCP only works when the agent decides to call. A webhook works the other way: Hyperpolymath calls your agent when a reminder is due, a thought comes back, or you type a message in the agent window.

Without one, reminders still pop up while the app is open, and messages wait until your agent next checks in.

## Set it up

Open **Settings > Add webhook** and paste an `https` address and a key. The key is stored encrypted, and it's sent back to that address as `Authorization: Bearer <key>`. Grok Bot can make one for you ([how](grok-bot.md#reminders-that-reach-you)). Any automation tool that accepts a POST and starts an agent works too.

## What gets sent

Reminders are checked every 5 minutes and sent together:

```json
{
  "source": "hyperpolymath",
  "kind": "reminders_due",
  "at": "2026-12-30T14:00:00.000Z",
  "instructions": "Plain words that tell the agent what to do with these.",
  "reminders": [],
  "resurfaced_captures": []
}
```

A message goes out right away with `"kind": "owner_message"`, your words in `message`, and `instructions` asking the agent to answer with `reply_to_owner` so the answer shows up in the app.

Reply with any 2xx status. Anything else is tried again for reminders, and shown in Settings.
