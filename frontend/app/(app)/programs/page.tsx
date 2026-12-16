"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useConfirm } from "@/components/Confirm";
import RowMenu from "@/components/RowMenu";
import { Sk } from "@/components/Skeleton";
import { useMe } from "@/components/Shell";
import { json, useApi } from "@/lib/api";
import type { ProgramRow } from "@/lib/types";

function Programs() {
  const api = useApi();
  const router = useRouter();
  const me = useMe();
  const isAdmin = me?.role === "admin";
  const [confirm, confirmDialog] = useConfirm();
  const [all, setAll] = useState<ProgramRow[]>([]);
  const [newName, setNewName] = useState("");
  // The program being duplicated, and the name typed for the copy.
  const [dupOf, setDupOf] = useState<ProgramRow | null>(null);
  const [dupName, setDupName] = useState("");
  const [msg, setMsg] = useState<{ kind: "ok" | "err"; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    api<ProgramRow[]>("/programs")
      .then((r) => { setAll(r); setLoaded(true); })
      .catch((e) => setMsg({ kind: "err", text: e.message }));
  }, [api]);

  if (!loaded && msg) return <div className="msg err">{msg.text}</div>;

  const open = (id: string) => router.push(`/programs/${id}`);

  async function remove(prog: ProgramRow) {
    const ok = await confirm({
      title: `Delete ${prog.name}?`,
      body: <p>This cannot be undone.</p>,
      action: "Delete program",
      danger: true,
    });
    if (!ok) return;
    setBusy(true);
    setMsg(null);
    try {
      await api<unknown>(`/programs/${prog.id}`, { method: "DELETE" });
      setAll(all.filter((x) => x.id !== prog.id));
      setMsg({ kind: "ok", text: "Program deleted." });
    } catch (e) {
      setMsg({ kind: "err", text: e instanceof Error ? e.message : "Could not delete" });
    } finally {
      setBusy(false);
    }
  }

  // Creates a program and opens it on its own page. Without a program to copy, it starts blank.
  async function createProgram(name: string, copyFromId?: string): Promise<boolean> {
    setBusy(true);
    setMsg(null);
    try {
      const r = await api<ProgramRow>("/programs", json("POST", { name, copyFromId }));
      sessionStorage.setItem("programNotice", copyFromId ? "Program duplicated. Edit the settings and save." : "Program added. It asks for no documents yet. Set what the program asks for and save.");
      router.push(`/programs/${r.id}?edit`);
      return true;
    } catch (e) {
      setMsg({ kind: "err", text: e instanceof Error ? e.message : "Could not add the program" });
      setBusy(false);
      return false;
    }
  }
  async function addProgram() {
    if (!newName.trim()) return;
    if (await createProgram(newName.trim())) setNewName("");
  }
  async function duplicate(e: React.FormEvent) {
    e.preventDefault();
    if (!dupOf || !dupName.trim()) return;
    const source = dupOf;
    setDupOf(null);
    await createProgram(dupName.trim(), source.id);
  }

    return (
      <>
        {confirmDialog}
        {dupOf && (
          <div className="modal-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) setDupOf(null); }} onKeyDown={(e) => { if (e.key === "Escape") setDupOf(null); }}>
            <form className="modal narrow" role="dialog" aria-modal="true" aria-label="Duplicate program" onSubmit={duplicate}>
              <header><h2>Duplicate program</h2></header>
              <div className="modal-body">
                <label htmlFor="dup-name">Name of the new program</label>
                <input id="dup-name" autoFocus value={dupName} onChange={(e) => setDupName(e.target.value)} onFocus={(e) => e.currentTarget.select()} />
                <p className="hint">It starts with the same settings as {dupOf.name}. Changing it does not change {dupOf.name}.</p>
                <div className="modal-actions">
                  <button type="button" className="btn" onClick={() => setDupOf(null)}>Cancel</button>
                  <button type="submit" className="btn primary" disabled={!dupName.trim()}>Duplicate</button>
                </div>
              </div>
            </form>
          </div>
        )}
        <h1>Programs</h1>
        <p className="sub">What each program asks of applicants. Open a program to see its settings.</p>
        {msg && <div className={`msg ${msg.kind}`}>{msg.text}</div>}
        {me === null && (
          <div className="panel" aria-hidden="true">
            <div className="body row">
              <span className="sk" style={{ width: 300, height: 36 }} />
              <span className="sk" style={{ width: 112, height: 36 }} />
            </div>
          </div>
        )}
        {isAdmin && (
          <div className="panel">
            <div className="body row">
              <input value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="New program name" style={{ maxWidth: 300 }} />
              <button className="btn" onClick={addProgram} disabled={busy || !newName.trim()}>Add program</button>
            </div>
          </div>
        )}
        <div className="panel">
          <table>
            <thead><tr><th>Program</th><th>Version</th><th>Updated</th>{isAdmin && <th />}</tr></thead>
            <tbody>
              {!loaded && [0, 1, 2, 3, 4].map((i) => (
                <tr key={i} aria-hidden="true">
                  <td><span className="name-btn"><Sk w={[200, 150, 240, 180, 130][i]} /></span></td>
                  <td><Sk w={22} /></td>
                  <td><Sk w={76} /></td>
                  {isAdmin && <td />}
                </tr>
              ))}
              {all.map((p) => (
                <tr key={p.id} className="clickable" onClick={() => open(p.id)}>
                  <td><button className="name-btn" onClick={(e) => { e.stopPropagation(); open(p.id); }}>{p.name}</button></td>
                  <td>{p.version}</td>
                  <td>{new Date(p.updatedAt).toLocaleDateString()}</td>
                  {isAdmin && (
                    <td style={{ textAlign: "right" }} onClick={(e) => e.stopPropagation()}>
                      <RowMenu
                        label={`Actions for ${p.name}`}
                        items={[
                          { label: "Edit", onSelect: () => router.push(`/programs/${p.id}?edit`) },
                          { label: "Duplicate", disabled: busy, onSelect: () => { setDupOf(p); setDupName(`Copy of ${p.name}`); } },
                          { label: "Delete", danger: true, disabled: busy, onSelect: () => remove(p) },
                        ]}
                      />
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </>
    );
}

export default function Page() {
  return <Programs />;
}
