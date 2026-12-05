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
