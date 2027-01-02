"use server";

import { z } from "zod";
import { completeTask, createTask, deleteTask, reopenTask, rescheduleTasks, updateTask, type TaskInput } from "@/server/tasks";
import { acknowledgeReminders, cancelReminder, setReminder, snoozeReminder, updateReminder, type ReminderInput } from "@/server/reminders";
import { recurrenceSchema } from "@/lib/recurrence";
import { scheduleSchema } from "@/lib/schedule";
import { MAX_LINES } from "@/lib/quick-add";
import { asUser } from "./run";

const id = z.string().uuid();
const taskInput = z
  .object({
    title: z.string().max(500),
    notes: z.string().max(20000).nullable(),
    status: z.enum(["todo", "doing", "done"]),
    priority: z.number().int().min(0).max(3),
    project: id.nullable(),
    area: id.nullable(),
    due_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable(),
    due_time: z.string().regex(/^\d{2}:\d{2}(:\d{2})?$/).nullable(),
    recurrence: recurrenceSchema.nullable(),
    position: z.number().finite(),
  })
  .partial();

export async function createTaskAction(input: TaskInput & { title: string }) {
  return asUser((ctx) => createTask(ctx, { ...taskInput.parse(input), title: String(input.title) }));
}

/** Several at once, as when a list is pasted in. */
export async function createTasksAction(inputs: (TaskInput & { title: string })[]) {
  return asUser(async (ctx) => {
    const tasks = z.array(taskInput.required({ title: true })).min(1).max(MAX_LINES).parse(inputs);
    for (const t of tasks) await createTask(ctx, t, { tool: "create_tasks" });
    return tasks.length;
  });
}

export async function updateTaskAction(taskId: string, input: TaskInput) {
  return asUser((ctx) => updateTask(ctx, id.parse(taskId), taskInput.parse(input)));
}

export async function completeTaskAction(taskId: string) {
  return asUser((ctx) => completeTask(ctx, id.parse(taskId)));
}

export async function reopenTaskAction(taskId: string) {
  return asUser((ctx) => reopenTask(ctx, id.parse(taskId)));
}

export async function rescheduleTasksAction(taskIds: string[], dueDate: string | null) {
  return asUser(async (ctx) => {
    const tasks = await rescheduleTasks(ctx, z.array(id).max(200).parse(taskIds), z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().parse(dueDate));
    return tasks.length;
  });
}

export async function deleteTaskAction(taskId: string) {
  return asUser((ctx) => deleteTask(ctx, id.parse(taskId)));
}

const reminderInput = z.object({
  task_id: id.nullable().optional(),
  message: z.string().max(500).nullable().optional(),
  schedule: scheduleSchema,
  until: z.enum(["done", "date", "count", "once"]).optional(),
  until_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
  count: z.number().int().min(1).max(1000).nullable().optional(),
});

export async function setReminderAction(input: ReminderInput, newId?: string) {
  return asUser(async (ctx) => {
    const r = await setReminder(ctx, reminderInput.parse(input), { id: id.optional().parse(newId) });
    return { id: r.id, describes: r.describes, first_fire_at: r.first_fire_at };
  });
}

export async function updateReminderAction(reminderId: string, input: Omit<ReminderInput, "task_id" | "schedule"> & { schedule?: ReminderInput["schedule"] }) {
  return asUser(async (ctx) => {
    await updateReminder(ctx, id.parse(reminderId), reminderInput.omit({ task_id: true }).partial().parse(input));
    return true;
  });
}

export async function cancelReminderAction(reminderId: string) {
  return asUser((ctx) => cancelReminder(ctx, id.parse(reminderId)));
}

export async function snoozeReminderAction(reminderId: string, minutes: number) {
  return asUser(async (ctx) => {
    await snoozeReminder(ctx, id.parse(reminderId), { minutes: z.number().int().min(5).max(10080).parse(minutes) });
    return true;
  });
}

export async function acknowledgeRemindersAction(reminderIds: string[]) {
  return asUser((ctx) => acknowledgeReminders(ctx, z.array(id).min(1).max(200).parse(reminderIds)));
}
