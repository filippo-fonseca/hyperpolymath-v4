// What someone pastes into their agent to set it up for good. Connect shows it
// with this site's address filled in, and docs/SETUP-PROMPT.md is written from
// it by `pnpm docs:agent`. It has to work for any agent, so each step says what
// to do when the agent has no task list, memory or schedule of its own.

export function setupPrompt(url: string): string {
  return `Set up Hyperpolymath, my life dashboard, and keep it in step with you. Go through these in order. If you can't do one of them (no memory, no task list, no scheduled runs), say so in a line and move on.

1. CONNECT. Check that you have the Hyperpolymath connector. If you don't, tell me to add it as a custom connector with the address below, and wait until I say it's done. Then call get_guide and get_overview, one call at a time. Use the same bot name on every call.
${url}

2. USE IT EVERY DAY. From now on, when I tell you:
- something I need to do: create a task
- "remind me": create a task with a reminder. The app shows reminders while it's open, and only sends them on to an agent if I added a webhook in Settings. Ask me once whether I did. If I didn't and you can remind me yourself, offer to do that too
- an idea, link or reflection: save it as a capture
- "that's done": complete the matching task
File each one under the project or area that clearly fits. If none does, leave it unfiled and tell me. Save these as standing instructions if you can; if you can't, tell me where to paste them. If you ask permission before each of these, tell me how to allow them for good. Always ask before you delete anything or create an area or project.

3. SET UP MY AREAS. Look at what's already in the app. Then, from what you know about me, propose a short list of areas and projects to add. If you don't know much, ask me a few questions first. Create them only after I say yes.

4. FIRST SYNC. If you keep a task list for me, show me what's open on it and ask which tasks to add. Check the app for duplicates first.

5. HOURLY SYNC. Only if you can run on a schedule and remember things between runs. Ask me first, then make a routine that runs every hour while I'm awake, and register it with register_routine. Each run:
- calls start_routine_run first, and stops if it says enabled is false, because I paused it in the app
- reads what I changed since the last run, with list_actions and with list_tasks (scope "done")
- does what I asked in messages_from_owner, and answers with reply_to_owner
- if you keep a task list for me, adds my new tasks from it to the app, completes the ones I finished with you, and asks me before closing one on your side that I ticked in the app
- posts nothing when there's nothing to ask
- never deletes anything, and never starts work on a task by itself
- calls finish_routine_run last, with one line on what happened
Keep the list of matching task ids and the last sync time in your memory, not in a file, because a routine's run may not see your files.

6. TEST IT. If you made the routine, run it once and check the result. Then tell me in a few lines what works, what doesn't, and what a run can't see.`;
}
