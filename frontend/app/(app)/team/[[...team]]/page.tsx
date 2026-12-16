"use client";

import { OrganizationProfile, useOrganization } from "@clerk/nextjs";
import { useMe } from "@/components/Shell";
import { Sk } from "@/components/Skeleton";

function Team() {
  const me = useMe();
  const isAdmin = me?.role === "admin";
  const { isLoaded: clerkReady } = useOrganization();
  // Clerk decides what each person may do here: a Member sees the list, an Admin can also invite and change roles.
  return (
    <>
      <h1>Team</h1>
      <p className="sub">
        Admins manage programs, people and deleting applications. Members work on applications and record decisions.
        {me && (isAdmin ? " Invite staff and choose who is an admin." : " You can see the people on your team and their roles.")}
      </p>
      {!clerkReady && (
        <div className="panel" aria-hidden="true">
          <div className="body">
            {[0, 1, 2, 3].map((i) => (
              <div key={i} style={{ display: "flex", alignItems: "center", gap: 12, padding: "10px 0", borderTop: i ? "1px solid var(--line-soft)" : 0 }}>
                <span className="sk" style={{ width: 36, height: 36, borderRadius: "50%" }} />
                <span style={{ flex: 1 }}><Sk w={[180, 140, 200, 160][i]} /><br /><Sk w={[120, 100, 140, 110][i]} /></span>
                <Sk w={64} />
              </div>
            ))}
          </div>
        </div>
      )}
      <OrganizationProfile
        routing="path"
        path="/team"
        appearance={{
          elements: {
            rootBox: { width: "100%" },
            cardBox: { width: "100%", maxWidth: "100%", boxShadow: "none", border: "1px solid #d9dee6", borderRadius: 6 },
            // Nobody leaves or deletes the university from here.
            profileSection__organizationDanger: { display: "none" },
          },
        }}
      />
    </>
  );
}

export default function Page() {
  return <Team />;
}
