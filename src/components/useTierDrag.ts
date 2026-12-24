"use client";

import { useEffect, useEffectEvent, useRef, useState } from "react";

const LONG_PRESS_MS = 220; // touch: hold this long before the item lifts, so a swipe still scrolls
const TOUCH_SLOP = 10; // touch: moving further than this during the hold means the user is scrolling
const MOUSE_SLOP = 5; // mouse: moving further than this starts the drag
const EDGE = 80; // distance from the top/bottom of the screen where auto-scroll starts
const MAX_SPEED = 16; // auto-scroll speed in px per frame at the very edge

export interface TierDrag<T> {
  item: T;
  x: number;
  y: number;
  /** data-drop-zone value of the zone under the pointer, if any. */
  over: string | null;
}

interface Press<T> {
  item: T;
  pointerId: number;
  touch: boolean;
  startX: number;
  startY: number;
  x: number;
  y: number;
  active: boolean;
  timer?: number;
}

function zoneAt(x: number, y: number): string | null {
  const el = document.elementFromPoint(x, y)?.closest<HTMLElement>("[data-drop-zone]");
  return el?.dataset.dropZone ?? null;
}

/**
 * Drag and drop for the tier list that works with mouse and touch (native HTML5 drag events never fire on phones).
 * Mark drop targets with data-drop-zone="key"; call startDrag from an item's onPointerDown.
 */
export function useTierDrag<T>(onDrop: (item: T, zone: string) => void) {
  const [drag, setDrag] = useState<TierDrag<T> | null>(null);
  const press = useRef<Press<T> | null>(null);
  const activateRef = useRef<() => void>(() => {});
  // Set once a drag starts, so the click that follows the drop does not also open the item.
  const dragged = useRef(false);
  const drop = useEffectEvent(onDrop);

  useEffect(() => {
    let frame = 0;
    let resetTimer = 0;

    const sync = () => {
      const p = press.current;
      if (p?.active) setDrag({ item: p.item, x: p.x, y: p.y, over: zoneAt(p.x, p.y) });
    };

    const autoScroll = () => {
      const p = press.current;
      if (!p?.active) return;
      const h = window.innerHeight;
      let dy = 0;
      if (p.y < EDGE) dy = -MAX_SPEED * (1 - Math.max(p.y, 0) / EDGE);
      else if (p.y > h - EDGE) dy = MAX_SPEED * (1 - Math.max(h - p.y, 0) / EDGE);
      if (dy) {
        window.scrollBy(0, dy);
        sync();
      }
      frame = requestAnimationFrame(autoScroll);
    };

    const end = () => {
      const p = press.current;
      if (p) window.clearTimeout(p.timer);
      press.current = null;
      cancelAnimationFrame(frame);
      document.body.style.userSelect = "";
      document.body.style.webkitUserSelect = "";
      setDrag(null);
      window.clearTimeout(resetTimer);
      resetTimer = window.setTimeout(() => { dragged.current = false; }, 400);
    };

    activateRef.current = () => {
      const p = press.current;
      if (!p || p.active) return;
      p.active = true;
      dragged.current = true;
      document.body.style.userSelect = "none";
      document.body.style.webkitUserSelect = "none";
      if (p.touch) navigator.vibrate?.(12);
      sync();
      frame = requestAnimationFrame(autoScroll);
    };

    const onMove = (e: PointerEvent) => {
      const p = press.current;
      if (!p || e.pointerId !== p.pointerId) return;
      p.x = e.clientX;
      p.y = e.clientY;
      if (p.active) {
        sync();
        return;
      }
      const dist = Math.hypot(p.x - p.startX, p.y - p.startY);
      if (p.touch && dist > TOUCH_SLOP) end();
      else if (!p.touch && dist > MOUSE_SLOP) activateRef.current();
    };

    const onUp = (e: PointerEvent) => {
      const p = press.current;
      if (!p || e.pointerId !== p.pointerId) return;
      const zone = p.active ? zoneAt(e.clientX, e.clientY) : null;
      const item = p.item;
      end();
      if (zone) drop(item, zone);
    };

    const onCancel = (e: PointerEvent) => {
      if (press.current && e.pointerId === press.current.pointerId) end();
    };

    // Once an item is lifted, the finger moves the item instead of scrolling the page.
    const onTouchMove = (e: TouchEvent) => {
      if (press.current?.active && e.cancelable) e.preventDefault();
    };

    document.addEventListener("pointermove", onMove);
    document.addEventListener("pointerup", onUp);
    document.addEventListener("pointercancel", onCancel);
    document.addEventListener("touchmove", onTouchMove, { passive: false });
    return () => {
      document.removeEventListener("pointermove", onMove);
      document.removeEventListener("pointerup", onUp);
      document.removeEventListener("pointercancel", onCancel);
      document.removeEventListener("touchmove", onTouchMove);
      window.clearTimeout(press.current?.timer);
      window.clearTimeout(resetTimer);
      cancelAnimationFrame(frame);
    };
  }, []);

  function startDrag(e: React.PointerEvent<HTMLElement>, item: T) {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    if (press.current) return;
    dragged.current = false;
    const touch = e.pointerType !== "mouse";
    press.current = {
      item,
      pointerId: e.pointerId,
      touch,
      startX: e.clientX,
      startY: e.clientY,
      x: e.clientX,
      y: e.clientY,
      active: false,
      timer: touch ? window.setTimeout(() => activateRef.current(), LONG_PRESS_MS) : undefined,
    };
    // Keep receiving the mouse's events even if it leaves the window mid-drag.
    if (!touch) e.currentTarget.setPointerCapture?.(e.pointerId);
  }

  /** True right after a drag, so callers can ignore the click it produces. */
  function wasDragged() {
    return dragged.current;
  }

  return { drag, startDrag, wasDragged };
}
