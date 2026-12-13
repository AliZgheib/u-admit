"use client";

import { useEffect, useRef, useState } from "react";

export type MenuItem = { label: string; onSelect: () => void; danger?: boolean; disabled?: boolean };

// A small "more actions" menu for a table row. It is placed with fixed positioning so a table that scrolls
// sideways does not clip it, and it closes on Escape, on scroll, or on a click outside.
export default function RowMenu({ label, items }: { label: string; items: MenuItem[] }) {
  const [pos, setPos] = useState<{ top: number; right: number } | null>(null);
  const button = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!pos) return;
    const close = () => setPos(null);
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        close();
        button.current?.focus();
      }
    };
    window.addEventListener("scroll", close, true);
    window.addEventListener("resize", close);
    window.addEventListener("keydown", key);
    return () => {
      window.removeEventListener("scroll", close, true);
      window.removeEventListener("resize", close);
      window.removeEventListener("keydown", key);
    };
  }, [pos]);

  function toggle() {
    if (pos) return setPos(null);
    const r = button.current!.getBoundingClientRect();
    setPos({ top: r.bottom + 4, right: window.innerWidth - r.right });
  }

  const firstEnabled = items.findIndex((i) => !i.disabled);
  return (
    <>
      <button ref={button} className="btn small menu-btn" aria-haspopup="menu" aria-expanded={!!pos} aria-label={label} onClick={toggle}>{"⋯"}</button>
      {pos && (
        <>
          <div className="menu-backdrop" onMouseDown={() => setPos(null)} />
          <div className="menu" role="menu" style={{ top: pos.top, right: pos.right }}>
            {items.map((item, i) => (
              <button
                key={item.label}
                role="menuitem"
                className={item.danger ? "danger" : ""}
                disabled={item.disabled}
                autoFocus={i === firstEnabled}
                onClick={() => {
                  setPos(null);
                  item.onSelect();
                }}
              >
                {item.label}
              </button>
            ))}
          </div>
        </>
      )}
    </>
  );
}
