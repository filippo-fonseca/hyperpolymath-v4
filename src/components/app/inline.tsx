"use client";

import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { Linked, MentionField } from "./mentions";

// Editing in place. Every name, note and detail is the text itself: click it
// and type. Enter or clicking away saves, Escape puts it back.

type Props = {
  value: string;
  /** What is being edited, for a screen reader. */
  label: string;
  /** Resolves to null when it didn't save, and your words come back. */
  onSave: (text: string) => Promise<unknown>;
  /** The row its @ mentions were saved from. */
  source?: string;
  placeholder?: string;
  multiline?: boolean;
  required?: boolean;
  maxLength?: number;
  as?: "div" | "h1" | "b" | "span";
  className?: string;
  /** Called once it is closed and saved. */
  onDone?: () => void;
  /** Opens ready to type. */
  start?: boolean;
  /** A plain box, for an email or a code, where @ means nothing special. */
  plain?: boolean;
};

export function EditText({ value, label, onSave, source, placeholder, multiline, required, maxLength, as: Tag = "div", className = "", start, plain, onDone }: Props) {
  const [draft, setDraft] = useState<string | null>(start ? value : null);
  const box = useRef<HTMLElement>(null);
  const refocus = useRef(false);
  const [failed, setFailed] = useState(false);

  // Keyboard users stay where they were once the box closes.
  useEffect(() => {
    if (draft !== null || !refocus.current) return;
    refocus.current = false;
    box.current?.focus();
  }, [draft]);

  const finish = async () => {
    if (draft === null) return;
    const next = draft.trim();
    setDraft(null);
    setFailed(false);
    if (next === value.trim() || (!next && required)) return onDone?.();
    if ((await onSave(next)) !== null) return onDone?.();
    // Back with your words, leaving the keys to the message that says why.
    setFailed(true);
    setDraft((now) => now ?? next);
  };
  const keys = (e: KeyboardEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    if (e.nativeEvent.isComposing) return;
    if (e.key === "Escape") {
      // With nothing to put back, the key goes on to close what is around it.
      if (draft !== value) e.stopPropagation();
      refocus.current = true;
      setDraft(null);
      onDone?.();
    } else if (e.key === "Enter" && (!multiline || e.metaKey || e.ctrlKey)) {
      e.preventDefault();
      refocus.current = true;
      e.currentTarget.blur();
    }
  };
  const props = {
    "aria-label": label,
    placeholder,
    maxLength,
    autoFocus: !failed,
    value: draft ?? "",
    onBlur: () => void finish(),
    onKeyDown: keys,
    onFocus: (e: { currentTarget: HTMLInputElement | HTMLTextAreaElement }) => {
      const el = e.currentTarget;
      if (el instanceof HTMLInputElement && el.type === "email") return;
      el.setSelectionRange(el.value.length, el.value.length);
    },
  };

  return (
    <Tag
      ref={box as never}
      className={`live ${draft === null ? "" : "on"} ${multiline ? "tall" : ""} ${className}`}
      tabIndex={draft === null ? 0 : undefined}
      title={draft === null ? `Click to edit: ${label}` : undefined}
      onClick={(e) => {
        if (draft === null && !(e.target as Element).closest("a") && !window.getSelection()?.toString()) setDraft(value);
      }}
      onKeyDown={(e: KeyboardEvent) => {
        if (draft !== null || e.target !== e.currentTarget || (e.key !== "Enter" && e.key !== "F2")) return;
        e.preventDefault();
        setDraft(value);
      }}
    >
      {draft === null ? (
        value ? (
          plain ? value : <Linked text={value} source={source} />
        ) : (
          <span className="empty">{placeholder ?? label}</span>
        )
      ) : plain ? (
        <input {...props} className="field" autoComplete="off" onChange={(e) => setDraft(e.target.value)} />
      ) : (
        // Always a box that wraps, so a long name can be read while you change it.
        <MentionField multiline rows={multiline ? 2 : 1} {...props} onValue={(t) => setDraft(multiline ? t : t.replace(/\n+/g, " "))} />
      )}
    </Tag>
  );
}

/** One line of a page's details: what it is, and the value you click to change. */
export function Prop({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="prop">
      <span>{label}</span>
      <div>{children}</div>
    </div>
  );
}

/** The look of a value in a Prop: plain until you point at it. */
export const VALUE = "value";
