import { SignUp } from "@clerk/nextjs";

// Reached from an invitation email. Public sign-up is turned off in Clerk.
export default function Page() {
  return (
    <div className="center" style={{ flexDirection: "column", gap: 14 }}>
      <div style={{ textAlign: "center", color: "var(--navy)" }}>
        <img src="/icon.svg" alt="UAdmit" width={56} height={56} />
        <div style={{ fontWeight: 700, fontSize: 22 }}>UAdmit</div>
        <div style={{ color: "var(--muted)", fontSize: 13 }}>University Admission Made Easy</div>
      </div>
      <SignUp />
    </div>
  );
}
