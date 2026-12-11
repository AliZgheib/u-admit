import { SignUp } from "@clerk/nextjs";

// Reached from an invitation email. Public sign-up is turned off in Clerk.
export default function Page() {
  return (
    <div className="center">
      <SignUp />
    </div>
  );
}
