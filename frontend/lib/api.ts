import type { Analysis, Sample } from "./types";

const BASE = process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000";

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${BASE}${path}`, init);
  if (!res.ok) throw new Error(`API ${path} failed (${res.status})`);
  return res.json() as Promise<T>;
}

const post = (body: unknown): RequestInit => ({
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(body),
});

export const getSamples = () => request<Sample[]>("/api/samples");
export const analyzePages = (pages: string[]) => request<Analysis>("/api/analyze", post({ pages }));
export const saveDecision = (entry: {
  source: string;
  decision: string;
  note: string;
  verdicts: Record<string, "agree" | "disagree" | undefined>;
}) => request<{ saved: boolean; total: number }>("/api/decision", post(entry));

export const uploadProfile = async (file: File): Promise<{
  fileName: string;
  sheetCount: number;
  pages: string[];
}> => {
  const form = new FormData();
  form.append("profile", file);
  const res = await fetch(`${BASE}/api/upload-profile`, {
    method: "POST",
    body: form,
  });
  if (!res.ok) {
    const body = await res.json().catch(() => null) as { error?: string } | null;
    throw new Error(body?.error || `Profile upload failed (${res.status})`);
  }
  return res.json();
};
