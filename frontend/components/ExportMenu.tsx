"use client";

import { useEffect, useRef, useState } from "react";
import { downloadPdf, downloadXlsx, type ExportInput } from "@/lib/exportTable";
import { localDay } from "@/lib/grid";

// One "Export as" button. It opens a small menu to save the table, as it is shown now, as Excel or PDF.
export default function ExportMenu({ build, filename, disabled }: { build: () => ExportInput; filename: string; disabled: boolean }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const box = useRef<HTMLDivElement>(null);

  // Close the menu when the page is clicked elsewhere or Escape is pressed.
  useEffect(() => {
    if (!open) return;
    const onClick = (e: MouseEvent) => {
      if (box.current && !box.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onClick);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onClick);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  async function choose(save: () => void | Promise<void>) {
    setOpen(false);
    setError("");
    setBusy(true);
    try {
      await save();
    } catch {
      setError("Could not create the file.");
    } finally {
      setBusy(false);
    }
  }

  const stamp = localDay(new Date());
  return (
    <div className="export-menu" ref={box}>
      <button type="button" className="btn" aria-haspopup="menu" aria-expanded={open} disabled={disabled || busy} onClick={() => setOpen((v) => !v)}>
        {busy ? "Preparing..." : "Export as"} <span aria-hidden="true">{"▾"}</span>
      </button>
      {open && (
        <div className="export-list" role="menu">
          <button type="button" role="menuitem" onClick={() => choose(() => downloadXlsx(build(), `${filename}-${stamp}.xlsx`))}>Excel (.xlsx)</button>
          <button type="button" role="menuitem" onClick={() => choose(() => downloadPdf(build(), `${filename}-${stamp}.pdf`))}>PDF</button>
        </div>
      )}
      {error && <span className="hint" style={{ marginLeft: 8, color: "var(--bad)" }}>{error}</span>}
    </div>
  );
}
