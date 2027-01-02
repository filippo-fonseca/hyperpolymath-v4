// The guide an agent reads to use Hyperpolymath well. One source, four doors:
// the get_guide tool, the MCP resource hyperpolymath://guide, /llms.txt on the
// deployment, and docs/AGENT-GUIDE.md in the repo (kept in step by a test).

export const GUIDE_TOPICS = ["start", "structure", "tasks", "thoughts", "reminders", "habits", "calendar", "people", "days", "chat", "undo", "recipes"] as const;
export type GuideTopic = (typeof GUIDE_TOPICS)[number];

export const GUIDE: Record<GuideTopic, { title: string; body: string }> = {
  start: {
    title: "Start here",
    body: `Hyperpolymath holds one person's life as Areas > Projects > Tasks, plus habits, loose thoughts, reminders and their calendar. They see everything you do in the app as it happens, and every change has an Undo button.

1. Call \`get_overview\` first. It has the time, today's tasks, habits, the calendar, areas and projects, and anything the owner said to you in the app.
2. Use the \`now\` and \`timezone\` it returns. Dates are \`YYYY-MM-DD\` and times are 24h \`HH:MM\`, both in the owner's timezone.
3. Pass your name as \`bot\` so changes are signed by you. Without it, the name of the app you connected with is used.
4. Refer to areas, projects and habits by name or id. Tasks, thoughts and reminders need their id.
5. Results leave out empty fields. A missing field means empty.`,
  },
  structure: {
    title: "Areas and projects",
    body: `An area is a part of life (School, Health). A project is something with an end inside an area. A task or thought goes in a project, straight in an area, or nowhere yet.

- Pass \`project\` when one clearly fits. The project brings its area, so leave \`area\` out.
- Pass \`area\` alone when it belongs to that part of life but to no project.
- Pass neither when you are not sure, and say so. Do not create an area or project just to file one item.
- To move something, pass the new \`project\` or \`area\`. To unfile it, pass \`null\` for both.

| | Create | Read | Update | Delete |
|---|---|---|---|---|
| Area | create_area | list_areas, get_area | update_area | delete_area |
| Project | create_project (copy_of copies one) | get_project | update_project | delete_project |

Deleting a project keeps its tasks, which then sit in the area. Deleting an area keeps its projects and tasks, which then show as not filed. Prefer \`status: "done"\` or \`archived: true\` when something simply ended.`,
  },
  tasks: {
    title: "Tasks",
    body: `| Create | Read | Update | Delete |
|---|---|---|---|
| create_task | list_tasks | update_task, reschedule_tasks, complete_task, reopen_task | delete_task |

- "X is done": find it with \`list_tasks\` and \`query\`, then \`complete_task\`. If nothing matches, ask before creating anything.
- No date given: leave \`due_date\` out. Never guess one.
- After setting a date, say it in words: "tomorrow, Thu Dec 31".
- Repeating tasks take \`recurrence\`, for example \`{"freq":"weekly","interval":1,"days":[1,3]}\` (0 is Sunday). Completing one moves it to its next date and it stays open.
- \`priority\` is 0 none, 1 low, 2 medium, 3 high.
- Steps inside a task are lines of its \`notes\`: \`- [ ] Buy paint\`, or \`- [x] Buy paint\` once done. They show as boxes to tick. To tick one, read the notes, change that line and send all of the notes back.
- \`status: "doing"\` means begun. A project's board shows to do, doing and done side by side.
- Moving several tasks to one date: \`reschedule_tasks\`. For any other edit across several, call \`update_task\` once per task so each can be undone alone.`,
  },
  thoughts: {
    title: "Loose thoughts",
    body: `A thought is a quick idea, link or note with no clear action. The tools call it a capture.

| Create | Read | Update | Delete |
|---|---|---|---|
| create_capture | list_captures | update_capture, convert_capture_to_task | delete_capture |

- File one with \`update_capture\` and a \`project\` or \`area\`. Unfiled thoughts show on the home page as loose thoughts. Every thought, filed or not, is a post in the owner's Feed, with its replies under it.
- "File this": pick the best place, move it, and say where it went.
- "Bring this back Friday" is \`resurface\` on the thought, not a reminder. When the owner has seen it, call \`mark_capture_seen\`.
- Threads: \`list_capture_comments\`, \`add_capture_comment\`, \`delete_capture_comment\`.`,
  },
  reminders: {
    title: "Reminders",
    body: `| Create | Read | Update | Delete |
|---|---|---|---|
| set_reminder | list_reminders | update_reminder, snooze_reminder | cancel_reminder |

- "Remind me to X" is a task plus \`set_reminder\` with its \`task_id\`. \`create_task\` can take a \`reminder\` in the same call.
- "until I do it" is \`until: "done"\`, "until Friday" is \`"date"\`, "three times" is \`"count"\`.
- Once: \`{"type":"once","date":"2027-01-08","time":"09:00"}\`. Daily: \`{"type":"daily","times":["10:00"],"days":[1,3,5]}\`. Every three hours: \`{"type":"interval","every_minutes":180,"window":{"start":"09:00","end":"22:00"}}\`.
- Hyperpolymath sends due reminders to the main agent's webhook, if the owner set one. Without one, they only pop up while the app is open. Never build a second schedule elsewhere for the same nudge unless the owner asks for it.`,
  },
  habits: {
    title: "Habits",
    body: `| Create | Read | Update | Delete |
|---|---|---|---|
| create_habit | list_habits | update_habit, log_habit | delete_habit |

- \`log_habit\` with only a name marks today done. Progress runs 0 to 3, where 3 is done and 0 clears the day. Pass \`date\` for another day.
- \`days_of_week\` lists the days it is due, 0 is Sunday.`,
  },
  calendar: {
    title: "Calendar",
    body: `| Create | Read | Update | Delete |
|---|---|---|---|
| create_event | list_events, list_calendars | update_event | delete_event |

- Events live in the owner's Google Calendar. If none is connected these tools say so.
- Use these tools rather than another calendar connector, so the change shows in the app and can be undone.
- Leave \`start_time\` out for an all day event. Never invite people unless asked.
- A task with a date is not an event. Create an event only when something happens at a time.`,
  },
  people: {
    title: "People, @ mentions and references",
    body: `Write \`@\` and a name in any title, note, thought, reply, project description, event or day note and the item is linked. The owner can then open a person and see everything about them.

- \`@Anna\` links Anna. If nobody has that name, a capitalized word becomes a new person.
- For a new name with several words, call \`create_person\` first, then write \`@Anna Rossi\`.
- \`@\` also points at an area, project, open task or saved reference by its exact name.
- To point at a Drive file or email: \`find_files\`, then \`save_reference\` with its title and url, then write \`@title\`.

| | Create | Read | Update | Delete |
|---|---|---|---|---|
| Person | create_person, or @Name | list_people, get_person | update_person | delete_person |
| Reference | save_reference | list_references, find_files | save_reference with the same url | delete_reference |

\`get_mentions\` lists what points at anything. \`search\` looks through everything at once, so use it when you don't know where something is.`,
  },
  days: {
    title: "Days",
    body: `Every date has a page with its events, what was finished, what was thought, and a note.

- \`get_day\` reads one, today unless you pass \`date\`.
- \`get_week\` looks back seven days and ahead seven: what was finished, what is late, what is coming, projects nobody touched in two weeks, and good picks for today. Repeating tasks don't count as finished.
- \`write_day_note\` writes the note. Pass \`append: true\` to add a line and keep what the owner wrote.`,
  },
  chat: {
    title: "Talking in the app",
    body: `The app has a chat window with you in it. The owner's words wait in \`messages_from_owner\` in \`get_overview\`, and in \`read_messages\`.

- Do what a message asks, then answer once with \`reply_to_owner\`. That marks every waiting message as answered.
- Keep replies to a sentence or two. Your changes already show in the window, so say what they mean rather than listing them.
- Things you noticed yourself, that nobody asked you to save, go through \`suggest\`. The owner accepts or dismisses them. Use \`review_suggestion\` only when they tell you which.`,
  },
  undo: {
    title: "Undoing",
    body: `Every write is logged with what was there before.

- \`list_actions\` shows recent changes with their ids. \`revert_action\` puts one back, including deletes.
- Only the fields that action changed go back. If one of them changed again since, reverting is refused. Undo the later change first, or pass \`force: true\` when the owner is sure.
- When you make a mistake, undo it and say so.
- Ask before deleting anything the owner did not name.`,
  },
  recipes: {
    title: "Recipes",
    body: `**"What's my day?"** get_overview, then the calendar, what is due and any habits left, in that order.

**"Done with the blog post."** list_tasks \`{"query":"blog post"}\`, then complete_task with its id.

**"I have a midterm on Jan 20, remind me the day before at 6pm."** create_task \`{"title":"Midterm","project":"Thermodynamics","due_date":"2027-01-20","reminder":{"schedule":{"type":"once","date":"2027-01-19","time":"18:00"}}}\`

**"Plan my move."** create_project \`{"name":"Move","area":"Life"}\`, then one create_task per step with \`"project":"Move"\`.

**"What did I promise Anna?"** get_person \`{"person":"Anna"}\`, then answer from mentioned_in, open tasks first.

**"Remind me to send Marco the budget sheet."** find_files \`{"query":"budget","where":"drive"}\`, save_reference with that title and url, then create_task \`{"title":"Send @Marco the @Budget 2027 sheet"}\`.

**"Sort my loose thoughts."** list_captures \`{"unfiled":true}\`, then update_capture with a project or area for each that clearly fits, or convert_capture_to_task for each that is really a task. Leave the rest and say which.

**"Push everything from today to tomorrow."** list_tasks \`{"scope":"today"}\`, then reschedule_tasks with their ids. Skip repeating tasks unless told otherwise.

**"How was my week?"** get_week. Say what got done first, then what slipped, and offer to move it.

**"Plan my day."** get_overview for what is due and the calendar, then get_week for good_for_today. Suggest at most three to add, and ask before moving them.

**"Same as last semester's project."** create_project \`{"name":"Thermodynamics 2","copy_of":"Thermodynamics"}\`. Its tasks come along, open and without dates.`,
  },
};

/** The whole guide, or one topic, as markdown. */
export function guideMarkdown(topic?: GuideTopic): string {
  const topics = topic ? [topic] : GUIDE_TOPICS;
  return topics.map((t) => `## ${GUIDE[t].title}\n\n${GUIDE[t].body}`).join("\n\n");
}
