"use client";

import { startTransition, useActionState, useEffect, useId, useRef, useState, useSyncExternalStore } from "react";
import { useSearchParams } from "next/navigation";
import {
  requestPasswordReset,
  resendConfirmation,
  signInWithPassword,
  signUpWithPassword,
  type AuthMode,
  type AuthState,
} from "@/app/actions/auth";
import { EMAIL_RE, LOGIN_ERROR_TEXT, PASSWORD_MIN, asLoginError, reasonFromParams, safeNextPath, type LoginErrorReason } from "@/lib/auth-errors";
import { Call } from "@/components/ui/boot";
import { dialupOn, markBooted } from "@/lib/boot";
import { canPlay, play } from "@/lib/sounds";

/** Seconds before another email can be requested from this screen. */
const RESEND_COOLDOWN = 60;

const SERVER: Record<string, (prev: AuthState, form: FormData) => Promise<AuthState>> = {
  sign_in: signInWithPassword,
  sign_up: signUpWithPassword,
  forgot: requestPasswordReset,
  resend_confirm: resendConfirmation,
  resend_reset: requestPasswordReset,
};

const emailOf = (s: AuthState) => ("email" in s ? (s.email ?? "") : "");

/** Client side of the actions: routes by intent, validates, survives being offline, stamps local times. */
async function submit(prev: AuthState, form: FormData): Promise<AuthState> {
  const intent = String(form.get("intent") ?? "");
  if (intent.startsWith("mode:")) {
    return { status: "idle", mode: intent.slice(5) as AuthMode, email: String(form.get("email") ?? emailOf(prev)) };
  }
  const run = SERVER[intent];
  if (!run) return prev;
  const mode: AuthMode = intent === "sign_up" ? "sign_up" : intent === "forgot" || intent === "resend_reset" ? "forgot" : "sign_in";
  const email = String(form.get("email") ?? "").trim();
  if (!EMAIL_RE.test(email)) {
    return { status: "error", mode, field: "email", email, message: email ? "That doesn't look like an email address." : "Enter your email address." };
  }
  if ((intent === "sign_in" || intent === "sign_up") && !String(form.get("password") ?? "")) {
    return { status: "error", mode, field: "password", email, message: intent === "sign_up" ? "Choose a password." : "Enter your password." };
  }
  if (typeof navigator !== "undefined" && navigator.onLine === false) {
    return { status: "error", mode, email, message: "You're offline. Reconnect, then try again." };
  }
  try {
    const res = await run(prev, form);
    if (res.status === "check_email") return { ...res, sentAt: Date.now() };
    if (res.status === "rate_limited") return { ...res, at: Date.now() };
    return res;
  } catch {
    return { status: "error", mode, email, message: "Couldn't reach the server. Check your connection and try again." };
  }
}

function subscribeHash(cb: () => void) {
  window.addEventListener("hashchange", cb);
  return () => window.removeEventListener("hashchange", cb);
}

/** Error from `?error=` (our callback) or Supabase's own `?error_code=` / `#error_code=`. */
function useLinkError(): LoginErrorReason | null {
  const params = useSearchParams();
  const hash = useSyncExternalStore(subscribeHash, () => window.location.hash, () => "");
  const own = asLoginError(params.get("error"));
  if (own && !params.get("error_code")) return own;
  return reasonFromParams(params) ?? (hash.length > 1 ? reasonFromParams(new URLSearchParams(hash.slice(1))) : null);
}

/** Whole seconds left until `until` (epoch ms), ticking once a second. */
function useSecondsLeft(until: number | null, total: number) {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    if (until === null) return;
    const tick = () => setNow(Date.now());
    const t = window.setTimeout(tick, 0);
    const i = window.setInterval(tick, 1000);
    return () => {
      window.clearTimeout(t);
      window.clearInterval(i);
    };
  }, [until]);
  if (until === null) return 0;
  if (now === null) return total;
  return Math.max(0, Math.ceil((until - now) / 1000));
}

const clock = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;

type Send = (form: FormData) => void;

export function SignOn() {
  const params = useSearchParams();
  const initialMode: AuthMode = params.get("mode") === "sign_up" ? "sign_up" : "sign_in";
  const [state, action, pending] = useActionState<AuthState, FormData>(submit, { status: "idle", mode: initialMode });
  const linkError = useLinkError();
  const next = safeNextPath(params.get("next"));

  // Going to the app itself dials in first. Connecting an agent goes straight on.
  const dialing = state.status === "signed_in" && state.next === "/" && dialupOn() && canPlay();

  // The action sets the session cookie; a full load lets the server see it.
  useEffect(() => {
    if (state.status === "error") play("error");
    if (state.status !== "signed_in" || dialing) return;
    play("welcome");
    const t = window.setTimeout(() => window.location.assign(state.next), 700);
    return () => window.clearTimeout(t);
  }, [state, dialing]);

  if (state.status === "signed_in" && dialing) {
    return (
      <Call
        onDone={() => {
          markBooted();
          window.location.assign(state.next);
        }}
      />
    );
  }
  if (state.status === "signed_in") {
    return (
      <p className="dots" role="status">
        Welcome! Opening your page
      </p>
    );
  }
  if (state.status === "check_email") return <CheckEmail state={state} action={action} pending={pending} />;
  const untouched = state.status === "idle" && state.email === undefined;
  return <Form state={state} action={action} pending={pending} next={next} linkError={untouched ? linkError : null} prefill={params.get("email") ?? ""} />;
}

const SUBMIT: Record<AuthMode, [idle: string, busy: string]> = {
  sign_in: ["Sign on", "Dialing"],
  sign_up: ["Make my account", "Making your account"],
  forgot: ["Email me a link", "Sending"],
};

function Form({
  state,
  action,
  pending,
  next,
  linkError,
  prefill,
}: {
  state: Exclude<AuthState, { status: "signed_in" } | { status: "check_email" }>;
  action: Send;
  pending: boolean;
  next: string;
  linkError: LoginErrorReason | null;
  prefill: string;
}) {
  // Switching tabs is instant, so nothing typed right after it gets lost.
  const [mode, setMode] = useState<AuthMode>(state.mode);
  const [email, setEmail] = useState(emailOf(state) || prefill);
  const [password, setPassword] = useState("");
  const [reveal, setReveal] = useState(false);
  const emailInput = useRef<HTMLInputElement>(null);
  const passwordInput = useRef<HTMLInputElement>(null);
  const errorId = useId();
  const limited = state.status === "rate_limited" && state.mode === mode ? state : null;
  const wait = useSecondsLeft(limited ? limited.at + limited.retryAfter * 1000 : null, limited?.retryAfter ?? 0);
  const err = state.status === "error" && state.mode === mode ? state : null;

  // Put the cursor in the box that needs fixing.
  useEffect(() => {
    if (err?.field === "email") emailInput.current?.focus();
    else if (err?.field === "password") passwordInput.current?.select();
  }, [err]);

  const go = (intent: string) => {
    const fd = new FormData();
    fd.set("intent", intent);
    fd.set("email", email);
    startTransition(() => action(fd));
  };

  return (
    <div className="stack">
      {mode === "forgot" ? (
        <b>Forgot your password? It happens.</b>
      ) : (
        <div className="tabs" role="group" aria-label="Sign on or make an account">
          <button type="button" className={`btn${mode === "sign_in" ? " on" : ""}`} aria-pressed={mode === "sign_in"} onClick={() => setMode("sign_in")}>
            I have an account
          </button>
          <button type="button" className={`btn${mode === "sign_up" ? " on" : ""}`} aria-pressed={mode === "sign_up"} onClick={() => setMode("sign_up")}>
            I&apos;m new here
          </button>
        </div>
      )}
      {next.startsWith("/oauth/authorize") && mode !== "forgot" && <span>Then you can connect your agent.</span>}
      {linkError && (
        <div className="oops" role="alert">
          <b>{LOGIN_ERROR_TEXT[linkError].title}.</b> {LOGIN_ERROR_TEXT[linkError].body}
        </div>
      )}
      <form action={action} noValidate className="stack" onSubmit={() => play(mode === "forgot" ? "send" : "click")}>
        <input type="hidden" name="intent" value={mode} />
        <input type="hidden" name="next" value={next} />
        <label className="lab">
          <span>Email</span>
          <input
            ref={emailInput}
            className="field"
            name="email"
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            autoComplete={mode === "sign_up" ? "email" : "username"}
            autoCapitalize="none"
            spellCheck={false}
            aria-invalid={err?.field === "email" || undefined}
            aria-describedby={err ? errorId : undefined}
          />
        </label>
        {mode !== "forgot" && (
          <label className="lab">
            <span>{mode === "sign_up" ? `Password, ${PASSWORD_MIN} characters or more` : "Password"}</span>
            <input
              ref={passwordInput}
              className="field"
              name="password"
              type={reveal ? "text" : "password"}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete={mode === "sign_up" ? "new-password" : "current-password"}
              autoCapitalize="none"
              spellCheck={false}
              aria-invalid={err?.field === "password" || undefined}
              aria-describedby={err ? errorId : undefined}
            />
          </label>
        )}
        {mode !== "forgot" && (
          <div className="between">
            <label className="row">
              <input type="checkbox" checked={reveal} onChange={(e) => setReveal(e.target.checked)} />
              Show password
            </label>
            {mode === "sign_in" && (
              <button type="button" className="link" onClick={() => setMode("forgot")}>
                Forgot it?
              </button>
            )}
          </div>
        )}
        <div aria-live="polite" id={errorId}>
          {err && <div className="oops">{err.message}</div>}
          {limited && <div className="oops">Too many tries. {wait > 0 ? `Wait ${clock(wait)}.` : "Try again now."}</div>}
        </div>
        {err?.unconfirmed && (
          <button type="button" className="btn" disabled={pending} onClick={() => go("resend_confirm")}>
            Send the confirmation email again
          </button>
        )}
        <button className="btn strong" disabled={pending || wait > 0}>
          <span className={pending ? "dots" : undefined}>{SUBMIT[mode][pending ? 1 : 0]}</span>
        </button>
        {mode === "sign_up" && (
          <small>
            By making an account you agree to the <a href="/terms">terms</a>.
          </small>
        )}
      </form>
      {mode === "forgot" && (
        <button type="button" className="link" onClick={() => setMode("sign_in")}>
          Back to sign on
        </button>
      )}
    </div>
  );
}

function CheckEmail({ state, action, pending }: { state: Extract<AuthState, { status: "check_email" }>; action: Send; pending: boolean }) {
  const wait = useSecondsLeft(state.sentAt + RESEND_COOLDOWN * 1000, RESEND_COOLDOWN);
  const go = (intent: string) => {
    const fd = new FormData();
    fd.set("intent", intent);
    fd.set("email", state.email);
    startTransition(() => action(fd));
  };
  return (
    <div className="stack" aria-live="polite">
      <b style={{ fontSize: 20 }}>You&apos;ve got a link to click</b>
      <span>
        {state.reason === "confirm" ? "We emailed a link to " : "If there's an account for "}
        <b>{state.email}</b>
        {state.reason === "confirm" ? ". Click it in this browser and you're in." : ", a link to pick a new password is on its way."} Check spam if it hides.
      </span>
      <button type="button" className="btn" disabled={pending || wait > 0} onClick={() => go(state.reason === "confirm" ? "resend_confirm" : "resend_reset")}>
        {wait > 0 ? `Send it again in ${clock(wait)}` : "Send it again"}
      </button>
      <button type="button" className="link" onClick={() => go("mode:sign_in")}>
        Back to sign on
      </button>
    </div>
  );
}
