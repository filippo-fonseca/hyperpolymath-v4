type Remindable = { id: string; task_id: string | null; next_fire_at: string | null; task?: { status: string } | null };

/** Reminders whose time has come, oldest first. A finished task stops nagging. */
export function dueReminders<R extends Remindable>(reminders: R[], nowMs: number, hidden: ReadonlySet<string> = new Set()): R[] {
  return reminders.filter((r) => !hidden.has(r.id) && !!r.next_fire_at && Date.parse(r.next_fire_at) <= nowMs && r.task?.status !== "done");
}

/** What is left after these reminders, or every reminder of this task, are dealt with. */
export function withoutReminders<R extends Remindable>(reminders: R[], gone: { ids?: string[]; taskId?: string }): R[] {
  return reminders.filter((r) => !gone.ids?.includes(r.id) && (!gone.taskId || r.task_id !== gone.taskId));
}
