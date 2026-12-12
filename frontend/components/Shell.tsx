"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { createContext, useContext, useEffect, useState } from "react";
import { OrganizationSwitcher, UserButton, useOrganization } from "@clerk/nextjs";
import { ApiError, useApi } from "@/lib/api";

export type Me = { userId: string; orgId: string; role: "admin" | "reviewer" };
const MeContext = createContext<Me | null>(null);
export const useMe = () => useContext(MeContext);

// Wraps every signed-in page: navigation, the university switcher, and a check that the account
// has a role in the university it is working in. Switching university reloads everything below.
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

  const links = [
    { href: "/", label: "Applications" },
    { href: "/analytics", label: "Analytics" },
    ...(me?.role === "admin" ? [{ href: "/settings", label: "Settings" }] : []),
  ];

  return (
    <>
      <nav className="nav">
        <div className="wrap">
          <Link href="/" className="brand">
            <img src="/icon.svg" alt="" width={36} height={36} />
            <span><span className="name">UAdmit</span><small>University Admission Made Easy</small></span>
          </Link>
          {links.map((l) => (
            <Link key={l.href} href={l.href} className={`link ${path === l.href ? "on" : ""}`}>
              {l.label}
            </Link>
          ))}
          <span className="spacer" />
          {me && <span className="badge">{me.role}</span>}
          <OrganizationSwitcher
            hidePersonal
            afterSelectOrganizationUrl="/"
            appearance={{ elements: { organizationSwitcherTrigger: { color: "#fff", padding: "4px 8px" }, organizationPreviewMainIdentifier: { color: "#fff" }, organizationSwitcherTriggerIcon: { color: "#c9d6ec" } } }}
          />
          <UserButton />
        </div>
      </nav>
      <main className="wrap">
        {error ? <div className="msg err">{error}</div> : !me ? <div className="empty">Loading...</div> : <MeContext.Provider key={me.orgId} value={me}>{children}</MeContext.Provider>}
      </main>
    </>
  );
}
