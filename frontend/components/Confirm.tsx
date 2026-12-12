"use client";

import { useCallback, useEffect, useRef, useState } from "react";

export type ConfirmOptions = {
  title: string;
  body?: React.ReactNode;
  action: string;
  danger?: boolean;
};

// An in-page replacement for window.confirm. Use it as: const [confirm, dialog] = useConfirm();
// render {dialog} once, then: if (!(await confirm({ ... }))) return;
export function useConfirm() {
  const [opts, setOpts] = useState<ConfirmOptions | null>(null);
  const resolver = useRef<((answer: boolean) => void) | null>(null);

  const confirm = useCallback(
    (o: ConfirmOptions) =>
      new Promise<boolean>((resolve) => {
        resolver.current?.(false);
        resolver.current = resolve;
        setOpts(o);
      }),
    [],
  );

  const close = useCallback((answer: boolean) => {
    resolver.current?.(answer);
    resolver.current = null;
    setOpts(null);
  }, []);

  useEffect(() => {
    if (!opts) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") close(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [opts, close]);

  const dialog = opts && (
    <div className="modal-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) close(false); }}>
      <div className="modal narrow" role="alertdialog" aria-modal="true" aria-label={opts.title}>
        <header><h2>{opts.title}</h2></header>
        <div className="modal-body">
          {opts.body && <div className="confirm-body">{opts.body}</div>}
          <div className="modal-actions">
            <button className="btn" autoFocus onClick={() => close(false)}>Cancel</button>
            <button className={`btn ${opts.danger ? "danger" : "primary"}`} onClick={() => close(true)}>{opts.action}</button>
          </div>
        </div>
      </div>
    </div>
  );

  return [confirm, dialog] as const;
}
