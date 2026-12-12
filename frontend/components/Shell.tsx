"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { createContext, useContext, useEffect, useState } from "react";
import { UserButton } from "@clerk/nextjs";
import { ApiError, useApi } from "@/lib/api";

export type Me = { userId: string; role: "admin" | "reviewer" };
const MeContext = createContext<Me | null>(null);
export const useMe = () => useContext(MeContext);

// Wraps every signed-in page: navigation, and a check that the account has a role.
export default function Shell({ children }: { children: React.ReactNode }) {
  const api = useApi();
  const path = usePathname();
  const [me, setMe] = useState<Me | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api<Me>("/me")
      .then(setMe)
      .catch((e: unknown) => setError(e instanceof ApiError ? e.message : "Cannot reach the server"));
  }, [api]);

  const links = [
    { href: "/", label: "Applications" },
    { href: "/analytics", label: "Analytics" },
    ...(me?.role === "admin" ? [{ href: "/settings", label: "Settings" }] : []),
  ];

  return (
    <>
      <nav className="nav">
        <div className="wrap">
          <Link href="/" className="brand" style={{ textDecoration: "none", display: "flex", alignItems: "center", gap: 10 }}>
            <img src="/icon.svg" alt="" width={34} height={34} />
            <span>UAdmit<small>University Admission Made Easy</small></span>
          </Link>
          {links.map((l) => (
            <Link key={l.href} href={l.href} className={`link ${path === l.href ? "on" : ""}`}>
              {l.label}
            </Link>
          ))}
          <span className="spacer" />
          {me && <span className="badge">{me.role}</span>}
          <UserButton />
        </div>
      </nav>
      <main className="wrap">
        {error ? <div className="msg err">{error}</div> : !me ? <div className="empty">Loading...</div> : <MeContext.Provider value={me}>{children}</MeContext.Provider>}
      </main>
    </>
  );
}
