"use client";

import { OrganizationProfile } from "@clerk/nextjs";
import { useMe } from "@/components/Shell";

function Team() {
  const isAdmin = useMe()?.role === "admin";
  // Clerk decides what each person may do here: a Member sees the list, an Admin can also invite and change roles.
  return (
    <>
      <h1>Team</h1>
      <p className="sub">
        {isAdmin ? "Invite staff by email and change who is an admin. " : "The people at this university and their roles. Only an admin can invite people or change roles. "}
        An Admin manages programs, the team and deleting applications. A Member works on applications and records decisions.
      </p>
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
