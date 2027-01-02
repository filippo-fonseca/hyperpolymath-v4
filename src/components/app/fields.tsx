"use client";

import { useState, type FormEvent, type ReactNode } from "react";
import { useApp } from "./context";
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

/** Where something lives, as one value: "p:<project>", "a:<area>" or "". */
export type PlaceValue = string;

export function placeValue(item: { project_id: string | null; area_id?: string | null }): PlaceValue {
  return item.project_id ? `p:${item.project_id}` : item.area_id ? `a:${item.area_id}` : "";
}

export function placeIds(v: PlaceValue): { project: string | null; area: string | null } {
  return { project: v.startsWith("p:") ? v.slice(2) : null, area: v.startsWith("a:") ? v.slice(2) : null };
}

export function PlaceSelect({ value, onChange, none = "Nowhere yet", label = "Lives in" }: { value: PlaceValue; onChange: (v: PlaceValue) => void; none?: string; label?: string }) {
  const { data } = useApp();
  const known = new Set<string>([""]);
  const areas = data.areas.areas.filter((a) => !a.archived_at);
  const groups = areas.map((a) => {
    known.add(`a:${a.id}`);
    const projects = a.projects.filter((p) => !p.archived_at && (p.status !== "done" || value === `p:${p.id}`));
    projects.forEach((p) => known.add(`p:${p.id}`));
    return { a, projects };
  });
  const loose = data.areas.unsorted.filter((p) => !p.archived_at);
  loose.forEach((p) => known.add(`p:${p.id}`));
  return (
    <select className="field" aria-label={label} value={value} onChange={(e) => onChange(e.target.value)}>
      <option value="">{none}</option>
      {!known.has(value) && <option value={value}>Archived</option>}
      {groups.map(({ a, projects }) => (
        <optgroup key={a.id} label={a.name}>
          <option value={`a:${a.id}`}>{a.name}</option>
          {projects.map((p) => (
            <option key={p.id} value={`p:${p.id}`}>
              {a.name} &gt; {p.name}
            </option>
          ))}
        </optgroup>
      ))}
      {loose.length > 0 && (
        <optgroup label="Projects without an area">
          {loose.map((p) => (
            <option key={p.id} value={`p:${p.id}`}>
              {p.name}
            </option>
          ))}
        </optgroup>
      )}
    </select>
  );
}
