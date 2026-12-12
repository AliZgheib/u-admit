"use client";

import { useAuth } from "@clerk/nextjs";
import { useCallback } from "react";

const BASE = process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000";

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

// Calls the staff API with the signed-in user's session token.
export function useApi() {
  const { getToken } = useAuth();
  return useCallback(
    async <T>(path: string, init: RequestInit = {}): Promise<T> => {
      const token = await getToken();
      const res = await fetch(`${BASE}/api/v1${path}`, {
        ...init,
        headers: {
          // A file upload sets its own multipart header, with the boundary. Forcing JSON here breaks it.
          ...(init.body instanceof FormData ? {} : { "Content-Type": "application/json" }),
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
          ...init.headers,
        },
      });
      const body = await res.json().catch(() => null);
      if (!res.ok) throw new ApiError(res.status, body?.error ?? res.statusText);
      return body as T;
    },
    [getToken],
  );
}

// Fetches a stored file with the session token and returns it as a blob URL for opening in a new tab.
export function useOpenFile() {
  const { getToken } = useAuth();
  return useCallback(
    async (documentId: string) => {
      const token = await getToken();
      const res = await fetch(`${BASE}/api/v1/documents/${documentId}/file`, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
      if (!res.ok) throw new ApiError(res.status, "Could not open the file");
      window.open(URL.createObjectURL(await res.blob()), "_blank");
    },
    [getToken],
  );
}

export const json = (method: string, body: unknown): RequestInit => ({ method, body: JSON.stringify(body) });
