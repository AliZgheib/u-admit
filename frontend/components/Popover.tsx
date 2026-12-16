"use client";

import { useEffect, useRef, type ReactNode } from "react";

// A small panel placed under a button with fixed positioning, so a table that scrolls sideways does not clip it.
// It closes on Escape, on a click outside, when the page scrolls or resizes (but not when its own content scrolls).
export default function Popover({ anchor, align = "left", label, onClose, children }: { anchor: DOMRect; align?: "left" | "right"; label: string; onClose: () => void; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  close.current = onClose;

  // Move focus into the panel when it opens, and give it back to what had it when the panel closes.
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    const first = box.current?.querySelector<HTMLElement>("input:not([disabled]), select, button:not([disabled])");
    if (first && !box.current?.contains(document.activeElement)) first.focus();
    return () => before?.focus?.();
  }, []);

  useEffect(() => {
    const onScroll = (e: Event) => {
      if (!box.current?.contains(e.target as Node)) close.current();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") close.current();
    };
    const onResize = () => close.current();
    window.addEventListener("scroll", onScroll, true);
    window.addEventListener("resize", onResize);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("scroll", onScroll, true);
      window.removeEventListener("resize", onResize);
      window.removeEventListener("keydown", onKey);
    };
  }, []);

  const style = align === "right" ? { top: anchor.bottom + 4, right: Math.max(8, window.innerWidth - anchor.right) } : { top: anchor.bottom + 4, left: Math.max(8, Math.min(anchor.left, window.innerWidth - 290)) };
  return (
    <>
      <div className="menu-backdrop" onMouseDown={onClose} />
      <div ref={box} className="popover" role="dialog" aria-label={label} style={style}>{children}</div>
    </>
  );
}
