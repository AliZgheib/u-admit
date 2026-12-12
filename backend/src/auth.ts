import type { NextFunction, Request, Response } from "express";
import { clerkMiddleware, getAuth } from "@clerk/express";

export type Role = "admin" | "reviewer";
export interface Actor {
  userId: string;
  orgId: string; // the university the user is working in
  role: Role;
}

export const authMiddleware = clerkMiddleware();

export function actorOf(res: Response): Actor {
  return res.locals.actor as Actor;
}

// Access comes from the user's membership of the active organization (a university): an organization
// admin is an admin, any other member is a reviewer. A user with no active organization gets nothing.
export function requireStaff(req: Request, res: Response, next: NextFunction) {
  const { userId, orgId, orgRole } = getAuth(req);
  if (!userId) {
    res.status(401).json({ error: "Sign in required" });
    return;
  }
  if (!orgId || !orgRole) {
    res.status(403).json({ error: "Choose a university from the menu at the top first." });
    return;
  }
  res.locals.actor = { userId, orgId, role: orgRole === "org:admin" ? "admin" : "reviewer" } satisfies Actor;
  next();
}

export function requireAdmin(_req: Request, res: Response, next: NextFunction) {
  if (actorOf(res).role !== "admin") {
    res.status(403).json({ error: "Admin only" });
    return;
  }
  next();
}
