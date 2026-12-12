"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { createContext, useContext, useEffect, useState } from "react";
import { UserButton, useOrganization } from "@clerk/nextjs";
import { ApiError, useApi } from "@/lib/api";

export type Me = { userId: string; orgId: string; role: "admin" | "reviewer" };
const MeContext = createContext<Me | null>(null);
export const useMe = () => useContext(MeContext);

// Wraps every signed-in page: navigation, the university the user works in, and a check that the
// account has a role there.
export default function Shell({ children }: { children: React.ReactNode }) {
  const api = useApi();
  const path = usePathname();
  const [me, setMe] = useState<Me | null>(null);
  const [error, setError] = useState<string | null>(null);
  const { organization, isLoaded } = useOrganization();
  const orgId = organization?.id ?? null;

  useEffect(() => {
    if (!isLoaded) return;
    setMe(null);
    setError(null);
    api<Me>("/me")
      .then(setMe)
      .catch((e: unknown) => setError(e instanceof ApiError ? e.message : "Cannot reach the server"));
  }, [api, isLoaded, orgId]);

  const isOn = (href: string) => path === href || (href !== "/" && path.startsWith(href));
  const links = [
    { href: "/", label: "Applications" },
    { href: "/analytics", label: "Analytics" },
  ];
  const adminLinks = me?.role === "admin" ? [{ href: "/programs", label: "Programs" }, { href: "/team", label: "Team" }] : [];

  return (
    <>
      <nav className="nav">
        <div className="wrap">
          <Link href="/" className="brand">
            <img src="/icon.svg" alt="" width={36} height={36} />
            <span><span className="name">UAdmit</span><small>University Admission Made Easy</small></span>
          </Link>
          {links.map((l) => (
            <Link key={l.href} href={l.href} className={`link ${isOn(l.href) ? "on" : ""}`}>
              {l.label}
            </Link>
          ))}
          <span className="spacer" />
          {adminLinks.map((l) => (
            <Link key={l.href} href={l.href} className={`link setup ${isOn(l.href) ? "on" : ""}`}>
              {l.label}
            </Link>
          ))}
          {organization && (
            <span className="org">
              {organization.name}
              {me && <small>{me.role === "admin" ? "Admin" : "Reviewer"}</small>}
            </span>
          )}
          <UserButton />
        </div>
      </nav>
      <main className="wrap">
        {error ? <div className="msg err">{error}</div> : !me ? <div className="empty">Loading...</div> : <MeContext.Provider key={me.orgId} value={me}>{children}</MeContext.Provider>}
      </main>
    </>
  );
}
