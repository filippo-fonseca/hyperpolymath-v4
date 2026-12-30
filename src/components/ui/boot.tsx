"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { BOOT_SCRIPT, markBooted, shouldBoot } from "@/lib/boot";
import { canPlay, DIALUP, play, wakeSound } from "@/lib/sounds";

/** How long the start-up text waits for a key before letting you in quietly. */
const PATIENCE_MS = 3600;

const never = () => () => {};

/**
 * The start-up screen, over the app while it loads. Browsers stay silent until
 * a tap or key press, so it asks for one, and never makes you wait for it.
 */
export function Boot() {
  // null while the page is still plain HTML: BOOT_SCRIPT decides until React does.
  const wanted = useSyncExternalStore<boolean | null>(never, shouldBoot, () => null);
  const [stage, setStage] = useState<"post" | "call" | "in">("post");

  const enter = () => {
    markBooted();
    setStage("in");
  };

  useEffect(() => {
    if (!wanted || stage !== "post") return;
    const pressed = () => {
      if (canPlay()) return setStage("call");
      markBooted();
      setStage("in");
    };
    const key = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || ["Shift", "Meta", "Control", "Alt", "CapsLock"].includes(e.key)) return;
      e.preventDefault();
      e.stopPropagation();
      pressed();
    };
    const free = wakeSound();
    const t = window.setTimeout(() => {
      if (free) return setStage("call");
      markBooted();
      setStage("in");
    }, free ? 1800 : PATIENCE_MS);
    window.addEventListener("keydown", key, true);
    window.addEventListener("click", pressed, true);
    return () => {
      window.clearTimeout(t);
      window.removeEventListener("keydown", key, true);
      window.removeEventListener("click", pressed, true);
    };
  }, [wanted, stage]);

  if (wanted === false || stage === "in") return null;
  if (stage === "call") return <Call onDone={enter} />;
  return (
    <>
      <div id="boot" className="boot post" hidden={wanted === null} suppressHydrationWarning>
        <div>
          <p>
            <b>Hyperpolymath BIOS 4.0</b>
          </p>
          <p>Memory test: 640K. Ought to be enough.</p>
          <p>Looking for a mouse ... found</p>
          <p>Looking for your areas ... found</p>
          <p>Looking for a social life ... skipped</p>
          <p>Modem: 56k, warmed up</p>
          <p className="ask">
            <span className="keys">Press any key</span>
            <span className="taps">Tap</span> to dial in<i>_</i>
          </p>
        </div>
      </div>
      {wanted === null && <script dangerouslySetInnerHTML={{ __html: BOOT_SCRIPT }} />}
    </>
  );
}

const STEPS = [
  { at: DIALUP.dial, title: "Dialing", line: "ATDT 555-1996" },
  { at: DIALUP.ring, title: "Dialing", line: "Ringing. Nobody pick up the phone" },
  { at: DIALUP.shake, title: "Shaking hands", line: "Beep. Boop. Bong bong" },
  { at: DIALUP.noise, title: "Shaking hands", line: "Kshhhhhhhhhhhhhh" },
  { at: DIALUP.end, title: "You're in", line: "CONNECT 56000" },
];
const PANELS = ["Dialing", "Shaking hands", "You're in"];

/** The modem call: three pictures light up in time with the sound. */
export function Call({ onDone }: { onDone: () => void }) {
  const [step, setStep] = useState(0);
  const box = useRef<HTMLDivElement>(null);
  const done = useRef(onDone);
  useEffect(() => {
    done.current = onDone;
  });

  useEffect(() => {
    box.current?.focus();
    const hangUp = play("dialup");
    const timers = STEPS.slice(1).map((s, i) => window.setTimeout(() => setStep(i + 1), s.at * 1000));
    timers.push(window.setTimeout(() => play("welcome"), DIALUP.end * 1000));
    timers.push(window.setTimeout(() => done.current(), DIALUP.end * 1000 + 900));
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") done.current();
    };
    window.addEventListener("keydown", key);
    return () => {
      hangUp();
      timers.forEach((t) => window.clearTimeout(t));
      window.removeEventListener("keydown", key);
    };
  }, []);

  const now = STEPS[step];
  const lit = PANELS.indexOf(now.title);
  return (
    <div className="boot call" role="dialog" aria-modal="true" aria-label="Dialing in" tabIndex={-1} ref={box}>
      <span className="wordmark">Hyperpolymath</span>
      <div className="win">
        <h2 className="bar">{now.title}</h2>
        <div className="body stack">
          <div className="panels">
            {PANELS.map((title, i) => (
              <div key={title} className={`in${i <= lit ? " lit" : ""}${i === lit && lit < 2 ? " busy" : ""}`}>
                <Picture n={i} />
              </div>
            ))}
          </div>
          <div className="between">
            <code role="status">{now.line}</code>
            <button type="button" className="btn" onClick={onDone}>
              Skip
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

/** Drawn like the area icons: flat color, thick black line. */
function Picture({ n }: { n: number }) {
  return (
    <svg viewBox="0 0 64 64" fill="none" stroke="#000" strokeWidth={2.5} strokeLinejoin="round" aria-hidden="true">
      {n === 0 && (
        <>
          <path className="wave" d="M12 14q20-16 40 0M19 20q13-10 26 0" />
          <path className="tint" fill="#ff8fc0" d="M8 30q24-12 48 0v9H43v-6H21v6H8z" />
          <path className="tint" fill="#ff4b3e" d="M21 38h22l9 18H12z" />
          <path fill="#fff" d="M25 43h4v3h-4zM30 43h4v3h-4zM35 43h4v3h-4zM24 49h5v3h-5zM30 49h4v3h-4zM35 49h5v3h-5z" strokeWidth={1.5} />
        </>
      )}
      {n === 1 && (
        <>
          <path className="tint" fill="#4cc4ff" d="M4 16h22v18H4zM10 34h10v6H10zM38 16h22v18H38zM44 34h10v6H44z" />
          <path fill="#fff" d="M8 20h14v10H8zM42 20h14v10H42z" strokeWidth={2} />
          <path className="wire" d="M15 40v12h34V40" />
        </>
      )}
      {n === 2 && (
        <>
          <path className="tint" fill="#ffee00" d="M6 8h52v48H6z" />
          <path fill="#fff" d="M6 18h52v38H6z" />
          <path d="M14 28h22M14 37h30M14 46h18" />
          <path className="tint" fill="#5bd15b" d="M42 42l5 6 11-14" />
        </>
      )}
    </svg>
  );
}
