"use client";

import { useEffect, useEffectEvent, useRef, useState } from "react";
import { convertCaptureAction, fileCaptureAction } from "@/app/actions/captures";
import { updateHabitAction } from "@/app/actions/habits";
import { reorderAreasAction, updateAreaAction, updateProjectAction } from "@/app/actions/projects";
import { updateTaskAction } from "@/app/actions/tasks";
import { dayName, planMove, planNudge, type Item, type Move, type Spot } from "@/lib/drag";
import { play } from "@/lib/sounds";
import { useApp } from "./context";
import { leave } from "./nav";

// Pick up anything, drop it anywhere that makes sense. A view only marks what
// can be picked up (`drag`), what takes a drop (`drop`) and which links open
// when you hold something over them (`opens`). One listener does the rest, for
// a mouse, a finger (hold, then move) and the keyboard (Alt and an arrow key).

type Props = Record<`data-${string}`, string>;

/** Can be picked up. `label` is what follows the pointer. */
export const drag = (type: Item["type"], id: string, label: string): Props => ({ "data-drag": `${type}:${id}`, "data-drag-label": label });
/** Takes a drop. `across` is for things that sit side by side. */
export const drop = (type: Spot["type"], id = "", across = false): Props => ({ "data-drop": `${type}:${id}`, ...(across ? { "data-across": "" } : {}) });
/** Opens when something is held over it, so you can drop it on another page. */
export const opens: Props = { "data-opens": "" };

const read = <T extends Item | Spot>(s: string) => ({ type: s.slice(0, s.indexOf(":")), id: s.slice(s.indexOf(":") + 1) }) as T;

// Events come from Google and live in the calendar page, so it moves them.
type EventMover = (id: string, date: string) => void;
let moveEvent: EventMover | null = null;
/** An event is picked up as `event:<the day it was picked from>|<id>`. */
export function useEventMover(fn: EventMover) {
  const latest = useEffectEvent(fn);
  useEffect(() => {
    const mover: EventMover = (id, date) => latest(id, date);
    moveEvent = mover;
    return () => {
      if (moveEvent === mover) moveEvent = null;
    };
  }, []);
}

/** How far a mouse travels, and how long a finger rests, before it is a drag. */
const SLOP = 5;
const HOLD_MS = 350;
const OPEN_MS = 800;
const EDGE = 44;

const NOT_A_HANDLE = "input, textarea, select, .btn, .editor, [data-no-drag]";

type Landing = { el: HTMLElement; label: string; mark: Move["mark"]; go: () => void };
type Held = {
  item: Item;
  label: string;
  from: HTMLElement;
  pointer: number;
  touch: boolean;
  startX: number;
  startY: number;
  x: number;
  y: number;
  active: boolean;
  timer?: number;
  frame?: number;
  over: Landing | null;
  link?: { el: HTMLElement; since: number };
};

export function DragLayer() {
  const { data, act } = useApp();
  const ghost = useRef<HTMLDivElement>(null);
  const [shown, setShown] = useState<{ label: string; hint: string | null } | null>(null);
  const [said, setSaid] = useState("");

  const save = useEffectEvent(({ op, save: s }: Move) => {
    const sound = s.do === "thought-to-task" ? "add" : "save";
    switch (s.do) {
      case "task":
        return void act(() => updateTaskAction(s.id, s.input), { op, sound });
      case "file-thought":
        return void act(() => fileCaptureAction(s.id, { project: s.project, area: s.area }), { op, sound });
      case "thought-to-task":
        leave({ k: "thought", id: s.id });
        return void act(() => convertCaptureAction(s.id, s.due), { op, sound });
      case "project":
        return void act(() => updateProjectAction(s.id, s.input), { op, sound });
      case "habit":
        return void act(() => updateHabitAction(s.id, { area: s.area }), { op, sound });
      case "area":
        return void act<unknown>(() => (s.position === null ? reorderAreasAction(s.ids) : updateAreaAction(s.id, { position: s.position })), { op, sound });
    }
  });

  /** What letting go here would do. The innermost spot that takes the item wins. */
  const landing = useEffectEvent((item: Item, x: number, y: number): Landing | null => {
    let el = document.elementFromPoint(x, y)?.closest<HTMLElement>("[data-drop]") ?? null;
    for (; el; el = el.parentElement?.closest<HTMLElement>("[data-drop]") ?? null) {
      const spot = read<Spot>(el.dataset.drop!);
      if (item.type === "event") {
        const mover = moveEvent;
        if (spot.type !== "day" || !mover) continue;
        if (item.id.startsWith(`${spot.id}|`)) return null;
        return { el, mark: "in", label: `Move to ${dayName(spot.id, data.today)}`, go: () => mover(item.id, spot.id) };
      }
      const box = el.getBoundingClientRect();
      const after = "across" in el.dataset ? x > box.left + box.width / 2 : y > box.top + box.height / 2;
      // On a board, the column comes before the place in it.
      const column = item.type === "task" && spot.type === "task" ? el.closest<HTMLElement>("[data-drop^='stage:']") : null;
      const over = column && planMove(data, item, read<Spot>(column.dataset.drop!), after);
      if (column && over && over !== "stay") return { el: column, mark: over.mark, label: over.label, go: () => save(over) };
      const plan = planMove(data, item, spot, after);
      if (plan === "stay") return null;
      if (plan) return { el, mark: plan.mark, label: plan.label, go: () => save(plan) };
    }
    return null;
  });

  const nudge = useEffectEvent((item: Item, by: 1 | -1) => {
    const move = planNudge(data, item, by);
    if (!move) return false;
    save(move);
    setSaid("");
    window.setTimeout(() => setSaid(by > 0 ? "Moved down" : "Moved up"), 50);
    return true;
  });

  useEffect(() => {
    let held: Held | null = null;
    // The click that follows a drop isn't meant for what is under it.
    let swallow = false;

    const light = (next: Landing | null) => {
      const before = held!.over;
      if (before && before.el !== next?.el) delete before.el.dataset.over;
      if (next) next.el.dataset.over = next.mark;
      if (before?.label !== next?.label) setShown({ label: held!.label, hint: next?.label ?? null });
      held!.over = next;
    };

    const end = () => {
      if (!held) return;
      window.clearTimeout(held.timer);
      if (held.frame) cancelAnimationFrame(held.frame);
      held.from.removeEventListener("touchmove", still);
      if (held.active) {
        if (held.over) delete held.over.el.dataset.over;
        document.querySelectorAll("[data-held]").forEach((el) => el.removeAttribute("data-held"));
        document.documentElement.classList.remove("dragging");
        setShown(null);
      }
      held = null;
    };

    const begin = () => {
      const h = held!;
      h.active = true;
      window.getSelection()?.removeAllRanges();
      document.documentElement.classList.add("dragging");
      h.from.closest("[data-drag]")?.setAttribute("data-held", "");
      setShown({ label: h.label, hint: null });
      play("click");
      if (h.touch) navigator.vibrate?.(10);
      h.frame = requestAnimationFrame(tick);
    };

    // Runs while something is held, since the page can move under a still pointer.
    const tick = (now: number) => {
      const h = held;
      if (!h?.active) return;
      if (ghost.current) {
        const w = ghost.current.offsetWidth;
        const left = Math.max(4, Math.min(h.x + 14, window.innerWidth - w - 4));
        // Above a finger, below a mouse.
        ghost.current.style.transform = `translate(${left}px, ${Math.max(4, h.y + (h.touch ? -64 : 16))}px)`;
      }
      const under = document.elementFromPoint(h.x, h.y);
      // Picking something up near an edge isn't a wish to scroll yet.
      if (Math.hypot(h.x - h.startX, h.y - h.startY) > EDGE / 2) scrollNear(under, h.x, h.y);
      light(landing(h.item, h.x, h.y));
      const link = h.item.type === "area" ? null : (under?.closest<HTMLElement>("[data-opens]:not([aria-current='page'], :disabled)") ?? null);
      if (!link) h.link = undefined;
      else if (h.link?.el !== link) h.link = { el: link, since: now };
      else if (now - h.link.since > OPEN_MS) {
        h.link.since = now;
        link.click();
      }
      h.frame = requestAnimationFrame(tick);
    };

    const still = (e: TouchEvent) => {
      if (held?.active && e.cancelable) e.preventDefault();
    };
    const down = (e: PointerEvent) => {
      swallow = false;
      if (held) return end();
      if (e.button !== 0 || !e.isPrimary || e.ctrlKey || e.metaKey || e.shiftKey || !(e.target instanceof Element)) return;
      const source = e.target.closest<HTMLElement>("[data-drag]");
      if (!source || e.target.closest(NOT_A_HANDLE)) return;
      const touch = e.pointerType !== "mouse";
      const from = e.target as HTMLElement;
      held = { item: read<Item>(source.dataset.drag!), label: source.dataset.dragLabel!, from, pointer: e.pointerId, touch, startX: e.clientX, startY: e.clientY, x: e.clientX, y: e.clientY, active: false, over: null };
      if (touch) {
        held.timer = window.setTimeout(begin, HOLD_MS);
        // On the thing itself, which still hears the finger after a page change removes it.
        from.addEventListener("touchmove", still, { passive: false });
      }
    };
    const move = (e: PointerEvent) => {
      if (!held || e.pointerId !== held.pointer) return;
      held.x = e.clientX;
      held.y = e.clientY;
      if (held.active || Math.hypot(held.x - held.startX, held.y - held.startY) < SLOP * (held.touch ? 2 : 1)) return;
      // A finger that moves straight away is scrolling.
      if (held.touch) end();
      else begin();
    };
    const up = (e: PointerEvent) => {
      if (!held || e.pointerId !== held.pointer) return;
      const target = held.active ? landing(held.item, e.clientX, e.clientY) : null;
      if (held.active) {
        swallow = true;
        window.setTimeout(() => (swallow = false), 0);
      }
      end();
      target?.go();
    };
    const cancel = (e: PointerEvent) => held?.pointer === e.pointerId && end();
    const click = (e: MouseEvent) => {
      if (!swallow) return;
      swallow = false;
      e.preventDefault();
      e.stopPropagation();
    };
    // The browser has its own way to drag links and a menu for a long press.
    const native = (e: Event) => e.target instanceof Element && e.target.closest("[data-drag]") && e.preventDefault();
    const menu = (e: Event) => held?.touch && held.active && e.preventDefault();
    const key = (e: KeyboardEvent) => {
      if (held?.active) {
        if (e.key !== "Escape") return;
        e.preventDefault();
        e.stopPropagation();
        return end();
      }
      if (!e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || !(e.target instanceof HTMLElement)) return;
      const source = e.target.closest<HTMLElement>("[data-drag]");
      if (!source || e.target.closest(".editor") || (e.target.matches(NOT_A_HANDLE) && !e.target.matches("[type=checkbox], .btn"))) return;
      const [back, on] = "across" in source.dataset ? ["ArrowLeft", "ArrowRight"] : ["ArrowUp", "ArrowDown"];
      if (e.key !== back && e.key !== on) return;
      e.preventDefault();
      const focused = e.target;
      // Moving a row in the page can drop its focus, so hand it back.
      if (nudge(read<Item>(source.dataset.drag!), e.key === on ? 1 : -1)) window.setTimeout(() => document.activeElement === document.body && focused.focus(), 60);
    };

    window.addEventListener("pointerdown", down);
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", cancel);
    window.addEventListener("click", click, true);
    window.addEventListener("dragstart", native);
    window.addEventListener("contextmenu", menu);
    window.addEventListener("keydown", key, true);
    window.addEventListener("blur", end);
    // Here from the start, or a phone has already decided to scroll.
    window.addEventListener("touchmove", still, { passive: false });
    return () => {
      end();
      window.removeEventListener("pointerdown", down);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", cancel);
      window.removeEventListener("click", click, true);
      window.removeEventListener("dragstart", native);
      window.removeEventListener("contextmenu", menu);
      window.removeEventListener("keydown", key, true);
      window.removeEventListener("blur", end);
      window.removeEventListener("touchmove", still);
    };
  }, []);

  return (
    <>
      <span className="sr" role="status">
        {said}
      </span>
      {shown && (
        <div className="up ghost" ref={ghost} aria-hidden="true">
          <b>{shown.label}</b>
          {shown.hint && <span>{shown.hint}</span>}
        </div>
      )}
    </>
  );
}

/** Scroll whatever is under the pointer when it nears an edge: a box first, then the page. */
function scrollNear(under: Element | null, x: number, y: number) {
  const pull = (at: number, lo: number, hi: number) => (at < lo + EDGE ? at - lo - EDGE : at > hi - EDGE ? at - hi + EDGE : 0) / 4;
  for (let el = under; el && el !== document.body && el !== document.documentElement; el = el.parentElement) {
    const tall = el.scrollHeight > el.clientHeight + 1;
    const wide = el.scrollWidth > el.clientWidth + 1;
    if (!tall && !wide) continue;
    const style = getComputedStyle(el);
    const box = el.getBoundingClientRect();
    const before = [el.scrollLeft, el.scrollTop];
    if (tall && /auto|scroll/.test(style.overflowY)) el.scrollTop += pull(y, Math.max(0, box.top), Math.min(window.innerHeight, box.bottom));
    if (wide && /auto|scroll/.test(style.overflowX)) el.scrollLeft += pull(x, Math.max(0, box.left), Math.min(window.innerWidth, box.right));
    if (before[0] !== el.scrollLeft || before[1] !== el.scrollTop) return;
  }
  const dy = pull(y, 0, window.innerHeight);
  if (dy) window.scrollBy(0, dy);
}
