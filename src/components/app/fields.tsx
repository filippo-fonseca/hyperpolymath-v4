"use client";

import { useState, type FormEvent, type ReactNode } from "react";
import { MentionField } from "./mentions";

// Small form parts the pages share.

export function Labeled({ label, children, className = "" }: { label: string; children: ReactNode; className?: string }) {
  return (
    <label className={`lab ${className}`}>
      <span>{label}</span>
      {children}
    </label>
  );
}

/** Two clicks to delete, so one slip never does. */
export function ConfirmButton({ label, ask, onYes, className = "btn", disabled }: { label: string; ask: string; onYes: () => void; className?: string; disabled?: boolean }) {
  const [asking, setAsking] = useState(false);
  if (!asking) {
    return (
      <button type="button" className={className} disabled={disabled} onClick={() => setAsking(true)}>
        {label}
      </button>
    );
  }
  return (
    <span className="row" role="group" aria-label={ask}>
      <span>{ask}</span>
      <button type="button" className="btn" autoFocus onClick={() => setAsking(false)}>
        Keep
      </button>
      <button
        type="button"
        className="btn strong"
        onClick={() => {
          setAsking(false);
          onYes();
        }}
      >
        {label}
      </button>
    </span>
  );
}

/**
 * For a form whose change shows on the page right away: it hides while saving,
 * and comes back with what you typed if that fails.
 */
export function useHiddenSave(onClose: () => void) {
  const [hidden, setHidden] = useState(false);
  const save = async (work: () => Promise<unknown>) => {
    setHidden(true);
    if (await work()) onClose();
    else setHidden(false);
  };
  return [hidden, save] as const;
}

/** One text box and a button, with room between them. Clears itself once the text was saved. */
export function OneLine({ label, button = "Submit", onSubmit, children }: { label: string; button?: string; onSubmit: (text: string) => Promise<unknown>; children?: ReactNode }) {
  const [text, setText] = useState("");
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const t = text.trim();
    if (!t) return;
    setText("");
    if ((await onSubmit(t)) === null) setText((now) => now || t);
  };
  return (
    <form className="row" onSubmit={submit}>
      <MentionField aria-label={label} placeholder={label} value={text} maxLength={2000} onValue={setText} />
      {children}
      <button className="btn">{button}</button>
    </form>
  );
}
