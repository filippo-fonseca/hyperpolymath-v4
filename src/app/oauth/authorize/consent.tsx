"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { approveAuthorization, denyAuthorization, switchAccount, type ConsentResult } from "@/app/actions/oauth";
import { AUTHORIZE_FIELDS, type AuthorizeParams } from "@/lib/oauth-fields";
import { play } from "@/lib/sounds";

type Client = { name: string; verifiedDomain: string | null };
type Phase = "idle" | "working" | "connected" | "denied";

export function ConsentError({ title, detail }: { title: string; detail: string }) {
  return (
    <div className="stack" role="alert">
      <b style={{ fontSize: 20 }}>{title}</b>
      <span>{detail}</span>
      <span>Nothing was connected. Start again from the app you were setting up.</span>
      <Link href="/" className="btn">
        Go to my page
      </Link>
    </div>
  );
}

export function ConsentCard({ params, selfPath, client, returnTo, who }: { params: AuthorizeParams; selfPath: string; client: Client; returnTo: string; who: string }) {
  const [phase, setPhase] = useState<Phase>("idle");
  const [error, setError] = useState<string | null>(null);
  const [target, setTarget] = useState<string | null>(null);

  // Give the sound a moment, then go back to the app.
  useEffect(() => {
    if (!target) return;
    const t = window.setTimeout(() => window.location.assign(target), 900);
    return () => window.clearTimeout(t);
  }, [target]);

  const answer = async (yes: boolean) => {
    setError(null);
    setPhase("working");
    const form = new FormData();
    for (const k of AUTHORIZE_FIELDS) if (params[k]) form.set(k, params[k]!);
    let res: ConsentResult;
    try {
      res = await (yes ? approveAuthorization(form) : denyAuthorization(form));
    } catch {
      res = { ok: false, error: "Couldn't reach Hyperpolymath. Check your connection and try again." };
    }
    if (!res.ok) {
      play("error");
      setPhase("idle");
      setError(res.error);
      return;
    }
    play(yes ? "arrive" : "leave");
    setPhase(yes ? "connected" : "denied");
    setTarget(res.redirect);
  };

  if (phase === "connected" || phase === "denied") {
    return (
      <div className="stack" role="status">
        <b style={{ fontSize: 20 }}>{phase === "connected" ? `${client.name} is connected` : "Not connected"}</b>
        <span>
          Going back to {returnTo}. <a href={target ?? "/"}>Go now</a>
        </span>
      </div>
    );
  }

  return (
    <div className="stack">
      <b style={{ fontSize: 22, lineHeight: 1.2 }}>Let {client.name} run your page?</b>
      <span>It can read, add, change and delete your areas, projects, tasks, habits, thoughts, reminders and calendar events. You see every change and can undo it.</span>
      <div className="pale">
        {client.verifiedDomain ? (
          <>
            This app is published by <b>{client.verifiedDomain}</b>.
          </>
        ) : (
          <>&quot;{client.name}&quot; is the name the app gave itself. Say yes only if you just started connecting it.</>
        )}{" "}
        You&apos;ll go back to <b>{returnTo}</b>.
      </div>
      {error && (
        <div className="oops" role="alert">
          {error}
        </div>
      )}
      <div className="row">
        <button type="button" className="btn strong" disabled={phase === "working"} onClick={() => void answer(true)}>
          <span className={phase === "working" ? "dots" : undefined}>{phase === "working" ? "Connecting" : "Yes, connect"}</span>
        </button>
        <button type="button" className="btn" disabled={phase === "working"} onClick={() => void answer(false)}>
          No
        </button>
      </div>
      <span>
        Signed in as <b>{who}</b>.{" "}
        <button type="button" className="link" onClick={async () => window.location.assign(await switchAccount(selfPath))}>
          Not you?
        </button>
      </span>
    </div>
  );
}
