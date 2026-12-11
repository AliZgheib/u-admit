import type { NextFunction, Request, Response } from "express";
import { clerkClient, clerkMiddleware, getAuth } from "@clerk/express";

export type Role = "admin" | "reviewer";
export interface Actor {
  userId: string;
  role: Role;
}

export const authMiddleware = clerkMiddleware();

// Roles live in the user's public metadata in Clerk: { "role": "admin" } or { "role": "reviewer" }.
// A signed-in user without a role gets no access.
const roleCache = new Map<string, { role: Role | null; at: number }>();
const TTL_MS = 60_000;

async function roleOf(userId: string): Promise<Role | null> {
  const hit = roleCache.get(userId);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.role;
  const user = await clerkClient.users.getUser(userId);
  const r = (user.publicMetadata as { role?: string } | undefined)?.role;
  const role: Role | null = r === "admin" || r === "reviewer" ? r : null;
  roleCache.set(userId, { role, at: Date.now() });
  return role;
}

export function actorOf(res: Response): Actor {
  return res.locals.actor as Actor;
}

export async function requireStaff(req: Request, res: Response, next: NextFunction) {
  try {
    const { userId } = getAuth(req);
    if (!userId) {
      res.status(401).json({ error: "Sign in required" });
      return;
    }
    const role = await roleOf(userId);
    if (!role) {
      res.status(403).json({ error: "Your account has no role. Ask an admin to give you access." });
      return;
    }
    res.locals.actor = { userId, role } satisfies Actor;
    next();
  } catch (e) {
    next(e);
  }
}

export function requireAdmin(_req: Request, res: Response, next: NextFunction) {
  if (actorOf(res).role !== "admin") {
    res.status(403).json({ error: "Admin only" });
    return;
  }
  next();
}
