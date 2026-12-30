"use client";

import Link from "next/link";
import { useActionState } from "react";
import { updatePassword, type PasswordState } from "@/app/actions/auth";
import { PASSWORD_MIN, passwordProblem } from "@/lib/auth-errors";
import { play } from "@/lib/sounds";

async function submit(prev: PasswordState, form: FormData): Promise<PasswordState> {
  const problem = passwordProblem(String(form.get("password") ?? ""));
  if (problem) return { status: "error", field: "password", message: problem };
  try {
    const res = await updatePassword(prev, form);
    play(res.status === "done" ? "welcome" : "error");
    return res;
  } catch {
    return { status: "error", message: "Couldn't reach the server. Check your connection and try again." };
  }
}

export function ResetPasswordForm({ email }: { email: string }) {
  const [state, action, pending] = useActionState<PasswordState, FormData>(submit, { status: "idle" });
  if (state.status === "done") {
    return (
      <div className="stack" role="status">
        <b>Saved. Use it next time you sign on.</b>
        <Link href="/" className="btn strong">
          Go to my page
        </Link>
      </div>
    );
  }
  return (
    <form action={action} noValidate className="stack">
      <span>
        For <b>{email}</b>
      </span>
      {/* Lets password managers file it under the right account. */}
      <input type="email" name="username" value={email} autoComplete="username" readOnly hidden />
      <label className="lab">
        <span>New password, {PASSWORD_MIN} characters or more</span>
        <input className="field" name="password" type="password" autoComplete="new-password" autoFocus aria-invalid={state.status === "error" || undefined} />
      </label>
      <div aria-live="polite">{state.status === "error" && <div className="oops">{state.message}</div>}</div>
      <button className="btn strong" disabled={pending}>
        <span className={pending ? "dots" : undefined}>{pending ? "Saving" : "Save password"}</span>
      </button>
    </form>
  );
}
