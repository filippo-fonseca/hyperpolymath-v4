"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { AreaGlyph } from "@/components/ui/glyph";
import { Odometer } from "@/components/ui/odometer";
import { areaTint } from "@/lib/area-icons";
import { readCommand } from "@/lib/agent-command";
import { play } from "@/lib/sounds";

// The app in miniature, for people who haven't signed up. Everything in it is
// invented, lives in this component, and is gone on reload.

type DemoTask = { id: string; title: string; area: string; project?: string; due?: string; done?: boolean };
type Line = { id: number; who: "Agent" | "You"; text: string; tool?: string; undo?: DemoTask[]; undone?: boolean };

const AREAS = ["School", "Health", "Home"];
const START: DemoTask[] = [
  { id: "1", title: "Read chapter 4", area: "School", project: "Biology", due: "today" },
  { id: "2", title: "Email the lab about Thursday", area: "School", project: "Biology" },
  { id: "3", title: "Outline the essay", area: "School", project: "History essay", due: "Fri" },
  { id: "4", title: "Run 5 km", area: "Health", project: "First 10K", due: "today" },
  { id: "5", title: "Pick new shoes", area: "Health", project: "First 10K" },
  { id: "6", title: "Do the laundry", area: "Home", due: "today" },
  { id: "7", title: "Fix the bike light", area: "Home" },
];

const ASKS = ["What's due today?", "Done laundry", "Dentist Friday at 3", "I ran!"];

export function Demo() {
  const [tasks, setTasks] = useState(START);
  const [lines, setLines] = useState<Line[]>([{ id: 0, who: "Agent", text: "Hi! I keep this page for you. Tell me something, or press a button below." }]);
  const [count, setCount] = useState(41);
  const [text, setText] = useState("");
  const [typing, setTyping] = useState(false);
  const nextId = useRef(1);
  const log = useRef<HTMLDivElement>(null);
  const timer = useRef<number>(undefined);

  useEffect(() => () => window.clearTimeout(timer.current), []);
  useEffect(() => {
    if (log.current) log.current.scrollTop = log.current.scrollHeight;
  }, [lines, typing]);

  const say = (line: Omit<Line, "id">) => {
    const id = nextId.current++;
    setLines((l) => [...l, { ...line, id }]);
  };

  const toggle = (t: DemoTask) => {
    setTasks((all) => all.map((x) => (x.id === t.id ? { ...x, done: !t.done } : x)));
    setCount((c) => c + (t.done ? -1 : 1));
    const lastToday = !t.done && t.due === "today" && tasks.filter((x) => x.due === "today" && !x.done).length === 1;
    play(t.done ? "undo" : lastToday ? "fanfare" : "done");
  };

  /** What the pretend agent does with a sentence. */
  const answer = (said: string) => {
    const finish = (t: DemoTask) => {
      setTasks((all) => all.map((x) => (x.id === t.id ? { ...x, done: true } : x)));
      setCount((c) => c + 1);
      say({ who: "Agent", text: `Finished "${t.title}". Nice.`, tool: "complete_task", undo: tasks });
    };
    const add = (title: string, area: string, due?: string) => {
      setTasks((all) => [...all, { id: `n${nextId.current++}`, title, area, due }]);
      say({ who: "Agent", text: `Added "${title}" to ${area}.`, tool: "create_task", undo: tasks });
    };
    const open = tasks.filter((t) => !t.done);
    if (/due|today|plate/i.test(said)) {
      const due = open.filter((t) => t.due === "today").map((t) => t.title);
      return say({ who: "Agent", text: due.length ? `Due today: ${due.join(", ")}.` : "Nothing left for today. Go outside." });
    }
    if (/dentist/i.test(said)) return add("Dentist at 3 PM", "Health", "Fri");
    if (/\bran\b/i.test(said)) {
      const run = open.find((t) => t.id === "4");
      return run ? finish(run) : say({ who: "Agent", text: "Already checked off. Go, you!" });
    }
    const cmd = readCommand(said, {
      today: "2026-01-01",
      tasks: open.map((t) => ({ id: t.id, title: t.title, place: t.project ?? t.area })),
      areas: AREAS.map((name) => ({ id: name, name })),
      projects: [],
    });
    if (cmd.do === "complete") return finish(open.find((t) => t.id === cmd.id)!);
    if (cmd.do === "create") return add(cmd.input.title, cmd.input.area ?? "Home");
    say({ who: "Agent", text: "I'm only a demo, so I know a few tricks. Try \"add milk to Home\" or \"done laundry\". Your real agent will understand anything." });
  };

  const tell = (said: string) => {
    if (!said.trim() || typing) return;
    play("send");
    say({ who: "You", text: said.trim() });
    setText("");
    setTyping(true);
    timer.current = window.setTimeout(() => {
      setTyping(false);
      play("message");
      answer(said.trim());
    }, 700);
  };

  const undo = (line: Line) => {
    const doneNow = tasks.filter((t) => t.done).length;
    setTasks(line.undo!);
    setCount((c) => c - doneNow + line.undo!.filter((t) => t.done).length);
    // Older snapshots no longer describe the page, so they can't be undone.
    setLines((l) => l.map((x) => (x.id === line.id ? { ...x, undone: true } : x.id > line.id ? { ...x, undo: undefined } : x)));
    play("undo");
  };
  const lastUndo = [...lines].reverse().find((l) => l.undo && !l.undone)?.id;

  return (
    <section aria-label="Try it" className="demo">
      <p className="demo-note">Go on, click things. This is a demo with a made-up life and a pretend agent, and nothing is saved.</p>
      <div className="main">
        <div className="page">
          <div className="head">
            <h2 style={{ margin: 0, fontSize: "clamp(30px, 4vw, 46px)", letterSpacing: "-0.03em" }}>Sam&apos;s Home Page</h2>
            <Odometer count={count} />
          </div>
          <hr />
          <div className="tbl areas">
            {AREAS.map((area) => {
              const mine = tasks.filter((t) => t.area === area);
              const projects = [...new Set(mine.map((t) => t.project))];
              return (
                <section className="cell" key={area}>
                  <h2>
                    <span>
                      <AreaGlyph area={{ name: area }} size={28} />
                      <b>{area}</b>
                      <small aria-label={`${mine.filter((t) => !t.done).length} open`}>{mine.filter((t) => !t.done).length}</small>
                    </span>
                  </h2>
                  <div>
                    {projects.map((p) => (
                      <div key={p ?? ""} style={p ? undefined : { marginTop: 8 }}>
                        {p && (
                          <h3>
                            <span className="pill" style={{ background: areaTint({ name: area }) }}>{p}</span>
                          </h3>
                        )}
                        {mine
                          .filter((t) => t.project === p)
                          .map((t) => (
                            <label key={t.id} className={`task${t.done ? " done" : ""}`}>
                              <input type="checkbox" checked={!!t.done} onChange={() => toggle(t)} />
                              <span className="name">{t.title}</span>
                              {t.due && !t.done && <span className={`pill due${t.due === "today" ? " now" : ""}`}>{t.due === "today" ? "Today" : t.due}</span>}
                            </label>
                          ))}
                      </div>
                    ))}
                  </div>
                </section>
              );
            })}
          </div>
        </div>
        <aside className="up agent" aria-label="Demo agent">
          <h2 className="agent-title">Your agent is online</h2>
          <div className="in log" ref={log} role="log" tabIndex={0} aria-label="Conversation">
            {lines.map((l) => (
              <div key={l.id}>
                <b className={l.who === "You" ? "you" : "bot"}>{l.who}:</b> {l.text}
                {l.tool && (
                  <div className="call">
                    <span>{l.tool}</span>
                    {l.undone ? (
                      <span>undone</span>
                    ) : l.id === lastUndo ? (
                      <button type="button" className="btn small" onClick={() => undo(l)}>
                        Undo
                      </button>
                    ) : null}
                  </div>
                )}
              </div>
            ))}
            {typing && <div className="dots">Agent is typing</div>}
          </div>
          <div className="asks">
            {ASKS.map((a) => (
              <button key={a} type="button" className="btn small" onClick={() => tell(a)}>
                {a}
              </button>
            ))}
          </div>
          <form
            className="say"
            onSubmit={(e: FormEvent) => {
              e.preventDefault();
              tell(text);
            }}
          >
            <input className="field" aria-label="Tell the demo agent" placeholder="add milk to Home" value={text} onChange={(e) => setText(e.target.value)} maxLength={200} autoComplete="off" />
            <button className="btn strong">Send</button>
          </form>
        </aside>
      </div>
    </section>
  );
}
