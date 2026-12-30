import type { Metadata } from "next";
import { Suspense } from "react";
import { redirect } from "next/navigation";
import { currentEmail } from "@/lib/session";
import { Solo } from "@/components/ui/window";
import { ResetPasswordForm } from "./reset-form";

export const metadata: Metadata = { title: "New password" };

// Where a password reset link lands (via /auth/callback, which signs the
// account in for this purpose). Without a session the link has expired.

export default function ResetPasswordPage() {
  return (
    <Solo title="Pick a new password">
      <Suspense fallback={<p className="dots">Loading</p>}>
        <ResetGate />
      </Suspense>
    </Solo>
  );
}

async function ResetGate() {
  const email = await currentEmail();
  if (!email) redirect("/login?error=link_expired");
  return <ResetPasswordForm email={email} />;
}
