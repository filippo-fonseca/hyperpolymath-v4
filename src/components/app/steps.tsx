"use client";

import { useState, type ClipboardEvent, type FormEvent } from "react";
import type { Task } from "@/lib/dashboard-types";
import { pastedLines } from "@/lib/quick-add";
import { play } from "@/lib/sounds";
import { readSteps, writeSteps, type Step } from "@/lib/steps";
import { More } from "../ui/menu";
import { EditText } from "./inline";
import { MentionField } from "./mentions";
import { useEditTask } from "./more";

/** The small boxes inside a task. Each one is a line of its notes. */
export function Steps({ task }: { task: Task }) {
  const edit = useEditTask(task);
  const [text, setText] = useState("");
  const { text: words, steps } = readSteps(task.notes);
  const save = (next: Step[]) => edit({ notes: writeSteps(words, next) });
  const change = (i: number, patch: Partial<Step>) => save(steps.map((s, at) => (at === i ? { ...s, ...patch } : s)));
  const move = (i: number, by: 1 | -1) => {
    const next = [...steps];
    [next[i], next[i + by]] = [next[i + by], next[i]];
    void save(next);
  };
  const add = (lines: string[]) => save([...steps, ...lines.map((t) => ({ text: t, done: false }))]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const line = text.trim();
    if (!line) return;
    setText("");
    if ((await add([line])) === null) setText((now) => now || line);
  };
  const paste = (e: ClipboardEvent<HTMLInputElement>) => {
    const lines = pastedLines(e.clipboardData.getData("text/plain"));
    if (lines.length < 2) return;
    e.preventDefault();
    void add(lines);
  };

  return (
    <div className="steps" role="group" aria-label="Steps">
      {steps.map((s, i) => (
        <div key={i} className={`task${s.done ? " done" : ""}`} data-menu="">
          <input
            type="checkbox"
            checked={s.done}
            aria-label={`Step: ${s.text}`}
            onChange={(e) => {
              if (e.target.checked) play("done");
              void change(i, { done: e.target.checked });
            }}
          />
          <span className="name">
            <EditText key={s.text} as="span" label="Step" value={s.text} source={task.id} required maxLength={500} onSave={(t) => change(i, { text: t })} />
          </span>
          <More
            name={s.text}
            items={[
              i > 0 && { label: "Move up", run: () => move(i, -1) },
              i < steps.length - 1 && { label: "Move down", run: () => move(i, 1) },
              { label: "Delete", danger: true, run: () => void save(steps.filter((_, at) => at !== i)) },
            ]}
          />
        </div>
      ))}
      <form className="task add" onSubmit={submit}>
        <span aria-hidden="true">+</span>
        <MentionField aria-label="Add a step" placeholder="Add a step" enterKeyHint="done" maxLength={500} value={text} onValue={setText} onPaste={paste} />
      </form>
    </div>
  );
}

/** "1/3" on a task with steps. */
export function StepCount({ notes }: { notes: string | null }) {
  const { steps } = readSteps(notes);
  if (!steps.length) return null;
  const done = steps.filter((s) => s.done).length;
  return (
    <span className="pill" role="img" aria-label={`${done} of ${steps.length} steps done`}>
      {done}/{steps.length}
    </span>
  );
}
