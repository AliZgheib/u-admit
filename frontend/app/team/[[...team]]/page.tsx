"use client";

import { OrganizationProfile } from "@clerk/nextjs";
import Shell, { useMe } from "@/components/Shell";

function Team() {
  const me = useMe();
  if (me?.role !== "admin") return <div className="msg err">Only an admin can manage the team.</div>;
  return (
    <>
      <h1>Team</h1>
      <p className="sub">Invite staff by email and change who is an admin. An Admin can change settings and manage the team. A Member is a reviewer: they work on applications and record decisions.</p>
      <OrganizationProfile
        routing="path"
        path="/team"
        appearance={{ elements: { rootBox: { width: "100%" }, cardBox: { width: "100%", maxWidth: "100%", boxShadow: "none", border: "1px solid #d9dee6", borderRadius: 6 } } }}
      />
    </>
  );
}

export default function Page() {
  return <Shell><Team /></Shell>;
}
