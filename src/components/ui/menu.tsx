"use client";

import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type ReactNode } from "react";
import { flushSync } from "react-dom";

// The app's own menus. A Drop is a button that opens a small window, List is
// what most of them hold, and Select and More are the two everyday uses. They
// sit in the browser's top layer, so no scrolling box can cut them off.

const EDGE = 8;

export type Choice = {
  key?: string;
  label: string;
  icon?: ReactNode;
  /** Small text on the right. */
  detail?: string;
  /** Ticked: this is what is chosen now. */
  on?: boolean;
  danger?: boolean;
  /** A heading above the first of a run with the same group. */
  group?: string;
  /** Extra words that find it. */
  words?: string;
  run?: () => void;
  /** Opens inside the same window, with a way back. */
  panel?: (close: () => void) => ReactNode;
};

type DropProps = {
  /** What the button shows. */
  children: ReactNode;
  /** What the button and the window are called for a screen reader. */
  label: string;
  panel: (close: () => void) => ReactNode;
  className?: string;
  style?: CSSProperties;
  disabled?: boolean;
  title?: string;
  /** Line the window up with the button's right edge. */
  end?: boolean;
  /** Right-clicking the nearest element with data-menu opens it too. */
  context?: boolean;
};

export function Drop({ children, label, panel, className = "btn", style, disabled, title, end, context }: DropProps) {
  const id = useId();
  const box = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const point = useRef<{ x: number; y: number } | null>(null);
  const [open, setOpen] = useState(false);
  const close = useCallback(() => document.getElementById(id)?.hidePopover(), [id]);

  useLayoutEffect(() => {
    const el = box.current;
    if (!open || !el) return;
    const place = () => {
      const r = button.current!.getBoundingClientRect();
      const at = point.current ? { left: point.current.x, right: point.current.x, top: point.current.y, bottom: point.current.y } : r;
      const w = el.offsetWidth;
      const h = el.offsetHeight;
      const left = end && !point.current ? at.right - w : at.left;
      const below = window.innerHeight - at.bottom - EDGE;
      const top = h <= below || below >= at.top ? Math.min(at.bottom + 2, window.innerHeight - h - EDGE) : at.top - h - 2;
      el.style.left = `${Math.max(EDGE, Math.min(left, window.innerWidth - w - EDGE))}px`;
      el.style.top = `${Math.max(EDGE, top)}px`;
    };
    place();
    const size = new ResizeObserver(place);
    size.observe(el);
    window.addEventListener("scroll", place, true);
    window.addEventListener("resize", place);
    return () => {
      size.disconnect();
      window.removeEventListener("scroll", place, true);
      window.removeEventListener("resize", place);
    };
  }, [open, end]);

  useEffect(() => {
    const row = context ? button.current?.closest("[data-menu]") : null;
    if (!row) return;
    const show = (ev: Event) => {
      const e = ev as PointerEvent;
      const on = e.target as Element;
      // Holding a finger down drags. Links that lead away, text boxes, selected words and rows inside this one keep their own menu.
      if (e.pointerType === "touch" || on.closest("a[target], input, textarea, .editor") || on.closest("[data-menu]") !== row || window.getSelection()?.toString()) return;
      e.preventDefault();
      point.current = { x: e.clientX, y: e.clientY };
      box.current?.hidePopover();
      box.current?.showPopover();
    };
    row.addEventListener("contextmenu", show);
    return () => row.removeEventListener("contextmenu", show);
  }, [context]);

  return (
    <>
      <button
        ref={button}
        type="button"
        className={className}
        style={style}
        disabled={disabled}
        title={title}
        aria-label={label}
        aria-haspopup="dialog"
        aria-expanded={open}
        popoverTarget={id}
        data-no-drag
        onKeyDown={(e) => {
          if (e.key !== "ArrowDown" || open) return;
          e.preventDefault();
          box.current?.showPopover();
        }}
      >
        {children}
      </button>
      <div
        ref={box}
        id={id}
        popover="auto"
        className="drop up"
        role="dialog"
        aria-label={label}
        data-no-drag
        onBeforeToggle={(e) => {
          // Filled in before it shows, so it never opens empty.
          if (e.target === e.currentTarget && e.newState === "open") flushSync(() => setOpen(true));
        }}
        onToggle={(e) => {
          if (e.target !== e.currentTarget) return;
          // Nothing can take the keys until it is on the screen.
          if (e.newState === "open") return focusFirst(e.currentTarget);
          point.current = null;
          setOpen(false);
        }}
        // It sits inside a row, a label or a form, none of which should hear it.
        onClick={(e) => {
          e.stopPropagation();
          if (!(e.target as Element).closest("a")) e.preventDefault();
        }}
        onPointerDown={(e) => e.stopPropagation()}
        onKeyDown={(e) => {
          e.stopPropagation();
          if (e.key !== "Escape") return;
          e.preventDefault();
          close();
        }}
      >
        {open && panel(close)}
      </div>
    </>
  );
}

/** On a phone the keyboard would cover the list, so a text box waits for a tap. */
function focusFirst(box: HTMLElement) {
  const el = box.querySelector<HTMLElement>("[data-first]");
  if (el && !(el instanceof HTMLInputElement && window.matchMedia("(pointer: coarse)").matches)) el.focus({ preventScroll: true });
  box.querySelector('[role="option"][aria-selected="true"]')?.scrollIntoView({ block: "nearest" });
}

const FIND_FROM = 9;

/** Things to pick from, by mouse, arrows or typing. */
export function List({ items, close, find = items.length >= FIND_FROM, placeholder = "Find", make }: { items: Choice[]; close: () => void; find?: boolean; placeholder?: string; make?: (text: string) => Choice | null }) {
  const id = useId();
  const box = useRef<HTMLDivElement>(null);
  const [text, setText] = useState("");
  const [at, setAt] = useState(() => Math.max(0, items.findIndex((i) => i.on)));
  const [inside, setInside] = useState<Choice | null>(null);
  const q = text.trim().toLowerCase();
  const made = q && make ? make(text.trim()) : null;
  const shown = [...(made ? [made] : []), ...(q ? items.filter((i) => `${i.label} ${i.words ?? ""} ${i.group ?? ""}`.toLowerCase().includes(q)) : items)];
  const active = Math.min(at, shown.length - 1);

  // Coming into a menu inside a menu, or back out of it.
  useEffect(() => {
    const drop = box.current?.closest<HTMLElement>(".drop");
    if (drop) focusFirst(drop);
  }, [inside]);

  const pick = (c: Choice | undefined) => {
    if (!c) return;
    if (c.panel) return setInside(c);
    close();
    c.run?.();
  };
  const move = (to: number) => {
    setAt(to);
    box.current?.querySelector(`[data-at="${to}"]`)?.scrollIntoView({ block: "nearest" });
  };
  const keys = (e: KeyboardEvent) => {
    if (e.nativeEvent.isComposing) return;
    if (!shown.length) return void (e.key === "Enter" && e.preventDefault());
    const step = e.key === "ArrowDown" ? 1 : e.key === "ArrowUp" ? -1 : 0;
    if (step) {
      e.preventDefault();
      return move((active + step + shown.length) % shown.length);
    }
    if (e.key === "Enter" || (e.key === " " && !find) || (e.key === "ArrowRight" && !find && shown[active]?.panel)) {
      e.preventDefault();
      return pick(shown[active]);
    }
    if (find || e.key.length !== 1 || e.metaKey || e.ctrlKey) return;
    const from = [...shown.keys()].map((i) => (active + 1 + i) % shown.length);
    const hit = from.find((i) => shown[i].label.toLowerCase().startsWith(e.key.toLowerCase()));
    if (hit !== undefined) move(hit);
  };

  if (inside) {
    return (
      <div className="inner" onKeyDown={(e) => {
        if (e.key !== "Escape") return;
        e.preventDefault();
        e.stopPropagation();
        setInside(null);
      }}>
        <button type="button" className="back" onClick={() => setInside(null)}>
          <span aria-hidden="true">&lt;</span> {inside.label}
        </button>
        <Inside>{inside.panel!(close)}</Inside>
      </div>
    );
  }
  return (
    <>
      {find && (
        <input
          data-first
          className="field"
          value={text}
          placeholder={placeholder}
          aria-label={placeholder}
          role="combobox"
          aria-expanded="true"
          aria-controls={id}
          aria-activedescendant={shown.length ? `${id}-${active}` : undefined}
          autoComplete="off"
          spellCheck={false}
          onChange={(e) => {
            setText(e.target.value);
            setAt(0);
          }}
          onKeyDown={keys}
        />
      )}
      <div ref={box} id={id} data-first={find ? undefined : ""} className="menu in" role="listbox" tabIndex={find ? -1 : 0} aria-label={placeholder} aria-activedescendant={shown.length ? `${id}-${active}` : undefined} onKeyDown={find ? undefined : keys}>
        {shown.map((c, i) => (
          <div key={c.key ?? c.label} role="presentation">
            {c.group && c.group !== shown[i - 1]?.group && (
              <div className="group" role="presentation">
                {c.group}
              </div>
            )}
            <div id={`${id}-${i}`} data-at={i} role="option" aria-selected={i === active} aria-current={c.on || undefined} className={c.danger ? "danger" : undefined} onPointerMove={() => i !== active && setAt(i)} onClick={() => pick(c)}>
              {c.icon}
              <span>{c.label}</span>
              {c.detail && <small>{c.detail}</small>}
              {c.on && <b aria-label="chosen">✓</b>}
              {c.panel && <small aria-hidden="true">&gt;</small>}
            </div>
          </div>
        ))}
        {shown.length === 0 && <p>Nothing called that.</p>}
      </div>
    </>
  );
}

/** One value out of a few. Looks like a text box with an arrow unless it gets a class. */
export function Select<T extends string>({ value, options, onChange, label, empty = "Choose", className = "field select", disabled, style }: { value: T; options: (Omit<Choice, "run" | "on" | "panel"> & { value: T })[]; onChange: (v: T) => void; label: string; empty?: string; className?: string; disabled?: boolean; style?: CSSProperties }) {
  const now = options.find((o) => o.value === value);
  return (
    <Drop
      label={`${label}: ${now?.label ?? empty}`}
      className={className}
      style={style}
      disabled={disabled}
      panel={(close) => <List close={close} placeholder={label} items={options.map(({ value: v, ...o }) => ({ ...o, key: v || "none", on: v === value, run: () => v !== value && onChange(v) }))} />}
    >
      {now?.icon}
      <span>{now?.label ?? empty}</span>
    </Drop>
  );
}

/** The "..." on everything: what you can do with it. Right-click on the row opens it too. */
export function More({ name, items, className = "" }: { name: string; items: (Choice | false | null | undefined)[]; className?: string }) {
  const real = items.filter((i): i is Choice => !!i);
  return (
    <Drop label={`Actions for ${name}`} title="Actions" className={`more ${className}`} end context panel={(close) => <List items={real} close={close} find={false} placeholder="Actions" />}>
      <span aria-hidden="true">...</span>
    </Drop>
  );
}

/** What a menu opens in its own window takes the keys as soon as it shows. */
function Inside({ children }: { children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!box.current?.contains(document.activeElement)) focusFirst(box.current!);
  }, []);
  return <div ref={box}>{children}</div>;
}
