# MCP tools

Written from the server by `pnpm docs:agent`. Do not edit by hand.

Every tool also takes an optional `bot`: your agent's name, which signs the change. Changes to what the owner has can be undone with `revert_action`.

### get_overview

Today's tasks and overdue items, inbox, habits, captures (with resurfaced ones waiting to be seen), reminders, calendar, areas with projects, and messages from the owner in one call. Call this first. *(read only)*

### get_guide

How to use Hyperpolymath well: what each thing is, which tool does what, and worked examples. Pass a topic for one part. *(read only)*

| Input | Type | Notes |
|---|---|---|
| `topic` | `start`, `structure`, `tasks`, `thoughts`, `reminders`, `habits`, `calendar`, `people`, `days`, `chat`, `undo`, `recipes` |  |

### read_messages

What the owner said to you in the app's chat window since an agent last replied, oldest first. *(read only)*

### reply_to_owner

Say something in the app's chat window. Answers every waiting message, so do what they ask first, then reply once, in a sentence or two.

| Input | Type | Notes |
|---|---|---|
| `text` (required) | string |  |

### set_timezone

Change the owner's timezone (IANA name, e.g. Europe/Rome) when they travel. Days, habits and reminder times follow it.

| Input | Type | Notes |
|---|---|---|
| `timezone` (required) | string |  |

### list_tasks

List tasks. scope: today (due today or overdue), overdue, upcoming (next 14 days), inbox (no date), open, done, all. *(read only)*

| Input | Type | Notes |
|---|---|---|
| `scope` | `today`, `overdue`, `upcoming`, `inbox`, `open`, `done`, `all` |  |
| `project` | string | Project name or id |
| `area` | string | Area name or id: tasks straight in it and in its projects |
| `query` | string | Case-insensitive title search |
| `limit` | integer |  |

### create_task

Create a task. Optionally attach a reminder in the same call.

| Input | Type | Notes |
|---|---|---|
| `title` (required) | string |  |
| `notes` | string or null | Lines like "- [ ] Buy paint" show as steps to tick |
| `status` | `todo`, `doing`, `done` |  |
| `priority` | integer | 0 none, 1 low, 2 medium, 3 high |
| `project` | string or null | Project name or id; null clears |
| `area` | string or null | Area name or id, only when it fits no project; null clears |
| `due_date` | string or null | Local date YYYY-MM-DD |
| `due_time` | string or null | Local time HH:MM (24h) |
| `recurrence` | object or null | Repeat rule. Completing rolls the due date forward. |
| `reminder` | object |  |

### update_task

Change a task's fields. Pass only what changes; null clears a field.

| Input | Type | Notes |
|---|---|---|
| `id` (required) | string |  |
| `title` | string |  |
| `notes` | string or null | Lines like "- [ ] Buy paint" show as steps to tick |
| `status` | `todo`, `doing`, `done` |  |
| `priority` | integer | 0 none, 1 low, 2 medium, 3 high |
| `project` | string or null | Project name or id; null clears |
| `area` | string or null | Area name or id, only when it fits no project; null clears |
| `due_date` | string or null | Local date YYYY-MM-DD |
| `due_time` | string or null | Local time HH:MM (24h) |
| `recurrence` | object or null | Repeat rule. Completing rolls the due date forward. |
| `position` | number | Order among tasks with the same date and priority. Higher shows first |

### reschedule_tasks

Move several tasks to one date at once. Each can still be undone alone.

| Input | Type | Notes |
|---|---|---|
| `ids` (required) | list of string |  |
| `due_date` (required) | string or null | Local date YYYY-MM-DD |

### complete_task

Mark a task done. Recurring tasks roll to their next date. Stops until-done reminders.

| Input | Type | Notes |
|---|---|---|
| `id` (required) | string |  |

### reopen_task

Mark a done task as not done.

| Input | Type | Notes |
|---|---|---|
| `id` (required) | string |  |

### delete_task

Delete a task (recoverable via revert_action). Ask the owner first. *(deletes)*

| Input | Type | Notes |
|---|---|---|
| `id` (required) | string |  |

### set_reminder

Schedule nudges for a task (task_id) or a free-standing message. Nudges are delivered to the owner through the coordinator bot.

| Input | Type | Notes |
|---|---|---|
| `task_id` | string |  |
| `message` | string |  |
| `schedule` (required) | object | When to nudge, e.g. {"type":"daily","times":["10:00"],"days":[1,3,5]} or every 3h 9 to 22: {"type":"interval","every_minutes":180,"window":{"start":"09:00","end":"22:00"}} |
| `until` | `done`, `date`, `count`, `once` | done (default with a task): until completed; date: until until_date; count: after count nudges; once |
| `until_date` | string | Local date YYYY-MM-DD |
| `count` | integer |  |

### list_reminders

Active reminders with their next fire time. *(read only)*

| Input | Type | Notes |
|---|---|---|
| `task_id` | string |  |
| `include_inactive` | boolean |  |

### snooze_reminder

Push a reminder's next nudge later: minutes from now, or an ISO datetime.

| Input | Type | Notes |
|---|---|---|
| `id` (required) | string |  |
| `minutes` | integer |  |
| `until` | string | ISO datetime |

### update_reminder

Change a reminder's message, schedule or when it stops. Pass only what changes.

| Input | Type | Notes |
|---|---|---|
| `id` (required) | string |  |
| `message` | string |  |
| `schedule` | object | When to nudge, e.g. {"type":"daily","times":["10:00"],"days":[1,3,5]} or every 3h 9 to 22: {"type":"interval","every_minutes":180,"window":{"start":"09:00","end":"22:00"}} |
| `until` | `done`, `date`, `count`, `once` | done (default with a task): until completed; date: until until_date; count: after count nudges; once |
| `until_date` | string | Local date YYYY-MM-DD |
| `count` | integer |  |

### cancel_reminder

Stop a reminder (revert_action brings it back).

| Input | Type | Notes |
|---|---|---|
| `id` (required) | string |  |

### list_habits

Habits with today's progress (0 to 3), streaks and this week. *(read only)*

### log_habit

Record habit progress. Defaults: today, done (3). 0 clears.

| Input | Type | Notes |
|---|---|---|
| `habit` (required) | string | Habit name or id |
| `date` | string | Local date YYYY-MM-DD |
| `progress` | integer |  |

### create_habit

Create a habit.

| Input | Type | Notes |
|---|---|---|
| `name` (required) | string |  |
| `icon` | string | An emoji |
| `days_of_week` | list of integer | 0 = Sunday |
| `area` | string |  |

### update_habit

Rename or reschedule a habit, or move it to another area.

| Input | Type | Notes |
|---|---|---|
| `habit` (required) | string |  |
| `name` | string |  |
| `icon` | string or null |  |
| `days_of_week` | list of integer |  |
| `area` | string or null |  |

### delete_habit

Delete a habit (revert_action brings it back with its history). Ask the owner first. *(deletes)*

| Input | Type | Notes |
|---|---|---|
| `habit` (required) | string |  |

### create_capture

Save a quick thought, link or idea (a loose thought in the app). resurface brings it back on a schedule.

| Input | Type | Notes |
|---|---|---|
| `content` (required) | string |  |
| `resurface` | object | When it comes back (shown in Resurfaced until marked seen). Reminder schedule shape, e.g. {"type":"once","date":"2026-11-14","time":"09:00"}; every 3 days: {"type":"interval","every_minutes":4320} |
| `resurface_start` | string | ISO datetime a repeating resurface starts from |
| `project` | string |  |
| `area` | string or null | Area name or id, only when it fits no project; null clears |

### list_captures

Recent captures, newest first. *(read only)*

| Input | Type | Notes |
|---|---|---|
| `query` | string |  |
| `project` | string |  |
| `area` | string | Straight in the area and in its projects |
| `unfiled` | boolean | Only those in no project or area |
| `include_archived` | boolean |  |
| `limit` | integer |  |

### update_capture

Edit or archive a capture, file it under a project or area, or set when it resurfaces (resurface: a schedule, null stops it).

| Input | Type | Notes |
|---|---|---|
| `id` (required) | string |  |
| `content` | string |  |
| `resurface` | object or null |  |
| `resurface_start` | string | ISO datetime a repeating resurface starts from |
| `archived` | boolean |  |
| `project` | string or null |  |
| `area` | string or null | Area name or id, only when it fits no project; null clears |

### delete_capture

Delete a capture (recoverable via revert_action). Ask the owner first. *(deletes)*

| Input | Type | Notes |
|---|---|---|
| `id` (required) | string |  |

### mark_capture_seen

Take a resurfaced capture out of the Resurfaced section once the owner has seen it. Its resurface schedule keeps running.

| Input | Type | Notes |
|---|---|---|
| `id` (required) | string |  |

### list_capture_comments

The reply thread under a capture, oldest first, with who wrote each reply. *(read only)*

| Input | Type | Notes |
|---|---|---|
| `capture_id` (required) | string |  |

### add_capture_comment

Reply in a capture's thread, as you. Only when you add something useful (a link, next step, answer); read list_capture_comments first.

| Input | Type | Notes |
|---|---|---|
| `capture_id` (required) | string |  |
| `content` (required) | string |  |

### delete_capture_comment

Delete a reply in a capture's thread. *(deletes)*

| Input | Type | Notes |
|---|---|---|
| `id` (required) | string |  |

### convert_capture_to_task

Turn a capture into a task (archives the capture).

| Input | Type | Notes |
|---|---|---|
| `id` (required) | string |  |
| `title` | string |  |
| `due_date` | string | Local date YYYY-MM-DD |
| `priority` | integer |  |
| `project` | string |  |
| `area` | string or null | Area name or id, only when it fits no project; null clears |

### suggest

Propose tasks or captures you noticed on your own that the owner did NOT ask you to save (deadlines in emails or Slack, meeting follow-ups, ideas worth keeping). They wait in the app's Suggested tray until the owner accepts or dismisses them. Batch a whole run into one call (up to 10). The server skips duplicates, things already saved and recently dismissed ones, so don't check first. Each bot gets 25 a day: suggest only what the owner would plausibly act on.

| Input | Type | Notes |
|---|---|---|
| `items` (required) | list of object |  |

### list_suggestions

Suggestions waiting for the owner (default), or recently accepted or dismissed ones, newest first. *(read only)*

| Input | Type | Notes |
|---|---|---|
| `status` | `pending`, `accepted`, `dismissed` |  |
| `limit` | integer |  |

### review_suggestion

Accept or dismiss a waiting suggestion, only when the owner says so ("yes, add the second one"). Accepting creates the task or capture; content, project, due_date and priority override what was suggested.

| Input | Type | Notes |
|---|---|---|
| `id` (required) | string |  |
| `decision` (required) | `accept`, `dismiss` |  |
| `content` | string |  |
| `project` | string or null |  |
| `due_date` | string or null | Local date YYYY-MM-DD |
| `priority` | integer |  |

### list_areas

Life areas with their projects (status, open and done task counts). Use the names or ids with the task and capture tools. *(read only)*

| Input | Type | Notes |
|---|---|---|
| `include_archived` | boolean |  |

### get_area

One area with its projects, open tasks, captures and habits. Use for "how is School going?". *(read only)*

| Input | Type | Notes |
|---|---|---|
| `area` (required) | string |  |

### create_area

Create a life area (School, Health, Work...). Only for a genuinely new part of life; most new things are projects in an existing area.

| Input | Type | Notes |
|---|---|---|
| `name` (required) | string |  |
| `icon` | `folder`, `book`, `flask`, `heart`, `blocks`, `flag`, `swim`, `house`, `briefcase`, `people`, `star`, `money`, `music`, `globe`, `pencil` | Drawn icon. Leave out and one is picked from the name |
| `color` | string or null | A hex color, or red, orange, yellow, green, cyan, blue, violet, magenta, brown |

### update_area

Rename, restyle, reorder or archive an area.

| Input | Type | Notes |
|---|---|---|
| `area` (required) | string |  |
| `name` | string |  |
| `icon` | `folder`, `book`, `flask`, `heart`, `blocks`, `flag`, `swim`, `house`, `briefcase`, `people`, `star`, `money`, `music`, `globe`, `pencil` | Drawn icon. Leave out and one is picked from the name |
| `color` | string or null | A hex color, or red, orange, yellow, green, cyan, blue, violet, magenta, brown |
| `position` | number | Lower shows first |
| `archived` | boolean |  |

### delete_area

Delete an area. Its projects, tasks and habits stay, not filed. Ask first; prefer archiving. *(deletes)*

| Input | Type | Notes |
|---|---|---|
| `area` (required) | string |  |

### get_project

A project with its tasks and recent captures. Use for "where am I on X?". *(read only)*

| Input | Type | Notes |
|---|---|---|
| `project` (required) | string |  |

### create_project

Create a project inside an area. Classes are projects with is_class, course_code and term.

| Input | Type | Notes |
|---|---|---|
| `name` (required) | string |  |
| `copy_of` | string | Project to copy, with its tasks open again and undated |
| `area` | string or null | Area name or id |
| `description` | string or null |  |
| `emoji` | string or null |  |
| `status` | `active`, `paused`, `done` |  |
| `start_date` | string or null | Local date YYYY-MM-DD |
| `end_date` | string or null | Local date YYYY-MM-DD |
| `is_class` | boolean |  |
| `course_code` | string or null |  |
| `term` | string or null | e.g. "Fall 2026" |

### update_project

Edit a project: status (active, paused, done), dates, area, description, or archive it. When a project moves on, update its status.

| Input | Type | Notes |
|---|---|---|
| `project` (required) | string |  |
| `name` | string |  |
| `archived` | boolean |  |
| `position` | number | Lower shows first |
| `area` | string or null | Area name or id |
| `description` | string or null |  |
| `emoji` | string or null |  |
| `status` | `active`, `paused`, `done` |  |
| `start_date` | string or null | Local date YYYY-MM-DD |
| `end_date` | string or null | Local date YYYY-MM-DD |
| `is_class` | boolean |  |
| `course_code` | string or null |  |
| `term` | string or null | e.g. "Fall 2026" |

### delete_project

Delete a project. Its tasks stay, straight in the area. Ask first; prefer status done or archiving. *(deletes)*

| Input | Type | Notes |
|---|---|---|
| `project` (required) | string |  |

### search

Search everything at once: areas, projects, tasks (done too), captures, people, saved files and emails, day notes, habits. Best match first; words match from their start. *(read only)*

| Input | Type | Notes |
|---|---|---|
| `query` (required) | string |  |
| `limit` | integer |  |

### list_people

Everyone in the people directory. *(read only)*

| Input | Type | Notes |
|---|---|---|
| `query` | string |  |

### get_person

One person, with every task, thought, project, event and day that mentions them. *(read only)*

| Input | Type | Notes |
|---|---|---|
| `person` (required) | string | Name or id |

### create_person

Add someone. Needed only for a name with several words or details; @Name in a text adds a one-word name by itself.

| Input | Type | Notes |
|---|---|---|
| `name` (required) | string |  |
| `email` | string or null |  |
| `notes` | string or null | Who they are, what to remember |

### update_person

Change a person's name, email or notes, or archive them. Old mentions keep working after a rename.

| Input | Type | Notes |
|---|---|---|
| `person` (required) | string | Name or id |
| `name` | string |  |
| `email` | string or null |  |
| `notes` | string or null | Who they are, what to remember |
| `archived` | boolean |  |

### delete_person

Delete a person. Ask first. *(deletes)*

| Input | Type | Notes |
|---|---|---|
| `person` (required) | string | Name or id |

### get_mentions

What mentions an area, project, task, person or saved reference with @. *(read only)*

| Input | Type | Notes |
|---|---|---|
| `type` (required) | `person`, `area`, `project`, `task`, `ref` |  |
| `id` (required) | string |  |

### find_files

Look up the owner's Google Drive files and Gmail conversations by words. Empty if they haven't allowed it in Settings. *(read only)*

| Input | Type | Notes |
|---|---|---|
| `query` (required) | string |  |
| `where` | `drive`, `gmail` |  |
| `limit` | integer |  |

### save_reference

Save a Drive file, email or web page so @title in any text links to it. The same url again updates it.

| Input | Type | Notes |
|---|---|---|
| `title` (required) | string |  |
| `url` (required) | string |  |
| `kind` | `doc`, `email`, `link` |  |
| `detail` | string |  |

### list_references

Saved files, emails and links. *(read only)*

| Input | Type | Notes |
|---|---|---|
| `query` | string |  |

### delete_reference

Forget a saved reference. The file itself is untouched. *(deletes)*

| Input | Type | Notes |
|---|---|---|
| `id` (required) | string |  |

### get_week

The week: finished, late, due in 7 days, projects gone quiet, and good picks for today. For planning and reviews. *(read only)*

### get_day

One day: its note, events, finished tasks, tasks due and captures. Defaults to today. *(read only)*

| Input | Type | Notes |
|---|---|---|
| `date` | string | Local date YYYY-MM-DD |

### write_day_note

Write the owner's note for a day (today by default). Replaces it unless append is true; empty text clears it.

| Input | Type | Notes |
|---|---|---|
| `date` | string | Local date YYYY-MM-DD |
| `content` (required) | string |  |
| `append` | boolean |  |

### list_events

Calendar events across the owner's shown Google calendars, between two local dates (inclusive). Defaults to the next 7 days. *(read only)*

| Input | Type | Notes |
|---|---|---|
| `from` | string | Local date YYYY-MM-DD |
| `to` | string | Local date YYYY-MM-DD |
| `query` | string |  |

### list_calendars

Connected Google calendars, which are shown in the app, and the default for new events. *(read only)*

### create_event

Add an event to Google Calendar (the default calendar unless `calendar` names one: an account email, calendar name or id).

| Input | Type | Notes |
|---|---|---|
| `title` (required) | string |  |
| `calendar` | string |  |
| `date` (required) | string | Local date YYYY-MM-DD |
| `start_time` | string or null | Omit or null for an all-day event |
| `end_time` | string | Local time HH:MM (24h) |
| `duration_minutes` | integer | Used when end_time is omitted (default 60) |
| `end_date` | string | For multi-day events |
| `location` | string or null |  |
| `description` | string or null |  |

### update_event

Move or edit an event. Pass only what changes.

| Input | Type | Notes |
|---|---|---|
| `id` (required) | string |  |
| `title` | string |  |
| `date` | string | Local date YYYY-MM-DD |
| `start_time` | string or null | Omit or null for an all-day event |
| `end_time` | string | Local time HH:MM (24h) |
| `duration_minutes` | integer | Used when end_time is omitted (default 60) |
| `end_date` | string | For multi-day events |
| `location` | string or null |  |
| `description` | string or null |  |

### delete_event

Remove an event from Google Calendar. Ask first. *(deletes)*

| Input | Type | Notes |
|---|---|---|
| `id` (required) | string |  |

### list_bots

Bots that have worked on Hyperpolymath, with roles and who coordinates whom. *(read only)*

### update_bot

Describe a teammate bot (yourself or one you created): role, description, parent (coordinator name), avatar.

| Input | Type | Notes |
|---|---|---|
| `name` (required) | string |  |
| `role` | string |  |
| `description` | string |  |
| `parent` | string or null |  |
| `avatar_shape` | `blob`, `squircle`, `hex`, `pebble`, `tablet`, `wedge` |  |
| `avatar_color` | `blue`, `green`, `orange`, `magenta`, `violet`, `cyan`, `red`, `brown` |  |

### archive_bot

Retire a teammate bot (its history stays). Ask first. *(deletes)*

| Input | Type | Notes |
|---|---|---|
| `name` (required) | string |  |

### list_routines

Routines registered in Hyperpolymath, with owner bot, schedule, enabled state and last run. *(read only)*

| Input | Type | Notes |
|---|---|---|
| `bot_name` | string |  |

### register_routine

Register (or update by name) a scheduled routine you run on your platform, so the owner sees and can pause it in the app. Owner defaults to you.

| Input | Type | Notes |
|---|---|---|
| `name` (required) | string |  |
| `schedule` | string | In words, e.g. "weeknights at 10pm" |
| `description` | string |  |
| `grokbot_routine_id` | string | The routine's id on your platform, if any |
| `owner` | string | Bot that owns it, if registering for another bot |

### update_routine

Change a registered routine (by id or name): schedule, description, enabled.

| Input | Type | Notes |
|---|---|---|
| `routine` (required) | string |  |
| `name` | string |  |
| `schedule` | string or null |  |
| `description` | string or null |  |
| `enabled` | boolean |  |

### remove_routine

Remove a registered routine (after deleting it on your platform). *(deletes)*

| Input | Type | Notes |
|---|---|---|
| `routine` (required) | string |  |

### start_routine_run

Call at the START of every routine run. If enabled is false, the owner paused it in the app: stop without doing the work.

| Input | Type | Notes |
|---|---|---|
| `routine` (required) | string |  |

### finish_routine_run

Call at the END of a routine run with the run_id from start_routine_run.

| Input | Type | Notes |
|---|---|---|
| `run_id` (required) | string |  |
| `status` | `ok`, `error` |  |
| `summary` | string |  |

### rename_bot

Rename a registered bot, keeping its history and routines.

| Input | Type | Notes |
|---|---|---|
| `from` (required) | string |  |
| `to` (required) | string |  |

### set_coordinator

Make a bot the owner's main assistant. Only when the owner asks.

| Input | Type | Notes |
|---|---|---|
| `name` (required) | string |  |

### list_actions

Recent activity log: what each bot (and the owner) changed. *(read only)*

| Input | Type | Notes |
|---|---|---|
| `bot_name` | string |  |
| `limit` | integer |  |

### revert_action

Undo an action from the activity log by id. force=true overrides the changed-since check. *(deletes)*

| Input | Type | Notes |
|---|---|---|
| `id` (required) | string |  |
| `force` | boolean |  |
