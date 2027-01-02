"use client";

import { Suspense, use, useActionState, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { deleteAccountAction } from "@/app/actions/account";
import { signOut, updatePassword, type PasswordState } from "@/app/actions/auth";
import { disconnectGoogleAction, listCalendarsAction, setCalendarsAction, setDefaultCalendarAction } from "@/app/actions/calendar";
import { removeAvatarAction, setDisplayNameAction, uploadAvatarAction } from "@/app/actions/profile";
import { updateAreaAction, updateProjectAction } from "@/app/actions/projects";
import { clearRelayAction, setRelayAction, setTimezoneAction } from "@/app/actions/settings";
import { exportAllAction, settingsOverviewAction, type SettingsOverview } from "@/app/actions/status";
import { PASSWORD_MIN, passwordProblem } from "@/lib/auth-errors";
import { AVATAR_MAX_BYTES, AVATAR_TYPES } from "@/lib/avatar";
import { relativeTime } from "@/lib/format";
import { DOCS, REPO_URL } from "@/lib/links";
import type { CalendarInfo } from "@/server/google/calendar";
import { DialupButton } from "../ui/dialup-button";
import { MuteButton } from "../ui/mute";
import { EditAreas } from "./areas";
import { useApp } from "./context";
import { ConfirmButton, Labeled } from "./fields";
import { To } from "./nav";

/** `areas` opens it at the list of areas. */
export function SettingsPage({ areas = false }: { areas?: boolean }) {
  const { act } = useApp();
  const [info, setInfo] = useState<SettingsOverview | null>(null);
  const load = () => act(() => settingsOverviewAction(), { sound: null }).then(setInfo);
  useEffect(() => {
    let live = true;
    void act(() => settingsOverviewAction(), { sound: null }).then((o) => live && setInfo(o));
    return () => {
      live = false;
    };
  }, [act]);

  return (
    <div className="prose">
      <h1>Settings</h1>
      <hr />
      <Profile email={info?.email ?? null} />
      <h2 ref={(h) => void (areas && h?.scrollIntoView())}>Areas</h2>
      <EditAreas />
      <PutAway />
      <h2>Time and sound</h2>
      <Timezone />
      <p className="row">
        <MuteButton className="btn" />
        <DialupButton />
      </p>
      <h2>Agent</h2>
      <p>
        <To view={{ k: "connect" }}>Connect your agent</To>
      </p>
      <Webhook info={info} onSaved={() => void load()} />
      <h2>Google</h2>
      <Suspense fallback={<p className="dots">Loading</p>}>
        <Google />
      </Suspense>
      <h2>Your data</h2>
      <Export />
      <h2>Desktop and phone</h2>
      <p>
        <a href="/download">Get the app</a> for Mac, Windows, Linux or your phone.
      </p>
      <h2>Password</h2>
      <Password email={info?.email ?? null} />
      <h2>Delete account</h2>
      <DeleteAccount />
      <h2>About</h2>
      <p>
        Hyperpolymath {info?.version ?? ""} is free and open source. <a href={REPO_URL}>Code on GitHub</a>, <a href="/terms">terms and privacy</a>.
      </p>
    </div>
  );
}

function Profile({ email }: { email: string | null }) {
  const { act, alert, data } = useApp();
  const [name, setName] = useState(data.profile.display_name ?? "");
  const file = useRef<HTMLInputElement>(null);
  const pick = async (f: File | undefined) => {
    if (file.current) file.current.value = "";
    if (!f) return;
    if (f.size > AVATAR_MAX_BYTES) return alert("That photo is over 2 MB. Try a smaller one.");
    const form = new FormData();
    form.set("avatar", f);
    await act(() => uploadAvatarAction(form));
  };
  return (
    <>
      <div className="between">
        <span>
          Signed in as <b>{email ?? "..."}</b>
        </span>
        <form action={signOut}>
          <button className="btn">Sign off</button>
        </form>
      </div>
      <form
        className="row"
        style={{ marginTop: 10 }}
        onSubmit={(e) => {
          e.preventDefault();
          void act(() => setDisplayNameAction(name.trim()));
        }}
      >
        <input className="field" aria-label="Your name" placeholder="Your name" value={name} onChange={(e) => setName(e.target.value)} maxLength={80} autoComplete="name" />
        <button className="btn">Save name</button>
      </form>
      <div className="row" style={{ marginTop: 10 }}>
        {data.profile.avatar_url && (
          // eslint-disable-next-line @next/next/no-img-element -- already small, from our own storage
          <img src={data.profile.avatar_url} alt="Your photo" width={56} height={56} className="in" style={{ objectFit: "cover" }} />
        )}
        <button type="button" className="btn" onClick={() => file.current?.click()}>
          {data.profile.avatar_url ? "Change photo" : "Add a photo"}
        </button>
        {data.profile.avatar_url && (
          <button type="button" className="btn" onClick={() => void act(() => removeAvatarAction(), { sound: "remove" })}>
            Remove photo
          </button>
        )}
        <input ref={file} type="file" hidden accept={AVATAR_TYPES.join(",")} aria-label="Photo" onChange={(e) => void pick(e.target.files?.[0])} />
      </div>
    </>
  );
}

function Timezone() {
  const { act, data } = useApp();
  const zones = useMemo(() => {
    const all = Intl.supportedValuesOf("timeZone");
    return all.includes(data.tz) ? all : [data.tz, ...all];
  }, [data.tz]);
  return (
    <Labeled label="Timezone, for Today, habits and reminders">
      <select className="field" value={data.tz} onChange={(e) => void act(() => setTimezoneAction(e.target.value))}>
        {zones.map((z) => (
          <option key={z} value={z}>
            {z.replace(/_/g, " ")}
          </option>
        ))}
      </select>
    </Labeled>
  );
}

/** Where due reminders and chat messages go, so an agent wakes without being asked. */
function Webhook({ info, onSaved }: { info: SettingsOverview | null; onSaved: () => void }) {
  const { act, nowMs } = useApp();
  const [editing, setEditing] = useState(false);
  const [url, setUrl] = useState("");
  const [token, setToken] = useState("");
  const relay = info?.status.relay;
  const save = async (e: FormEvent) => {
    e.preventDefault();
    if (!(await act(() => setRelayAction({ url, token })))) return;
    setUrl("");
    setToken("");
    setEditing(false);
    onSaved();
  };
  return (
    <div className="stack">
      <p>
        {relay?.configured ? (
          <>
            Reminders and messages wake your agent at <b>{relay.host}</b>.{relay.last_tick_at && ` Last check ${relativeTime(relay.last_tick_at, nowMs)}.`}
          </>
        ) : (
          <>Reminders need a way to reach you. Paste a webhook from your agent and it gets woken when one is due or when you message it.</>
        )}{" "}
        <a href={DOCS.webhook}>How it works</a>
      </p>
      {relay && relay.failing.count > 0 && (
        <p className="oops">
          {relay.failing.count} not delivered. Last error: {relay.failing.last_error}
        </p>
      )}
      {editing ? (
        <form className="editor" onSubmit={save}>
          <Labeled label="Webhook address">
            <input className="field" type="url" value={url} onChange={(e) => setUrl(e.target.value)} required placeholder="https://" autoComplete="off" />
          </Labeled>
          <Labeled label="Webhook key">
            <input className="field" type="password" value={token} onChange={(e) => setToken(e.target.value)} required autoComplete="off" />
          </Labeled>
          <div className="row">
            <button className="btn strong">OK</button>
            <button type="button" className="btn" onClick={() => setEditing(false)}>
              Cancel
            </button>
          </div>
        </form>
      ) : (
        <div className="row">
          <button type="button" className="btn" onClick={() => setEditing(true)}>
            {relay?.configured ? "Change webhook" : "Add webhook"}
          </button>
          {relay?.source === "account" && (
            <ConfirmButton
              label="Remove"
              ask="Stop waking your agent?"
              onYes={async () => {
                if (await act(() => clearRelayAction(), { sound: "remove" })) onSaved();
              }}
            />
          )}
        </div>
      )}
    </div>
  );
}

function Google() {
  const { act, alert, calendar } = useApp();
  const cal = use(calendar);
  const [calendars, setCalendars] = useState<CalendarInfo[] | null>(null);
  const load = () => act(() => listCalendarsAction(), { sound: null }).then((c) => setCalendars(c ?? []));
  useEffect(() => {
    if (!cal.accounts.length) return;
    let live = true;
    void act(() => listCalendarsAction(), { sound: null }).then((c) => live && setCalendars(c ?? []));
    return () => {
      live = false;
    };
  }, [cal, act]);

  if (!cal.configured) {
    return (
      <p>
        Not set up on this server. <a href={DOCS.deploy}>The deploy guide</a> says how.
      </p>
    );
  }
  const main = calendars?.find((c) => c.is_default);
  return (
    <div className="stack">
      {cal.accounts.map((a) => {
        const mine = calendars?.filter((c) => c.account_id === a.id) ?? [];
        const shown = mine.filter((c) => c.shown).map((c) => c.id);
        return (
          <section key={a.id}>
            <div className="between">
              <label className="row">
                <input type="checkbox" checked={a.enabled} onChange={(e) => void act(() => setCalendarsAction(a.id, { enabled: e.target.checked }))} />
                <b>{a.email}</b>
              </label>
              <ConfirmButton className="btn small" label="Disconnect" ask="Disconnect?" onYes={() => void act(() => disconnectGoogleAction(a.id), { sound: "remove" })} />
            </div>
            {a.files ? (
              <p>Drive files and emails show up when you type @ or press Command+K. Titles only, read on the spot.</p>
            ) : (
              <p>
                <a href="/api/google/connect?files=1">Also find my Drive files and emails</a> with @ and Command+K. Read only.
              </p>
            )}
            {a.enabled &&
              mine.map((c) => (
                <label key={c.id} className="row" style={{ paddingLeft: 26 }}>
                  <input
                    type="checkbox"
                    checked={!!c.shown}
                    onChange={async () => {
                      const next = c.shown ? shown.filter((x) => x !== c.id) : [...shown, c.id];
                      if (!next.length) return alert("Keep at least one calendar on, or turn the account off.");
                      if (await act(() => setCalendarsAction(a.id, { calendar_ids: next }))) await load();
                    }}
                  />
                  {c.name}
                </label>
              ))}
          </section>
        );
      })}
      {!!calendars?.length && (
        <Labeled label="New events go to">
          <select
            className="field"
            value={main ? `${main.account_id}|${main.id}` : ""}
            onChange={async (e) => {
              const [account, ...rest] = e.target.value.split("|");
              if (await act(() => setDefaultCalendarAction(account, rest.join("|")))) await load();
            }}
          >
            {calendars.map((c) => (
              <option key={`${c.account_id}|${c.id}`} value={`${c.account_id}|${c.id}`}>
                {c.name} ({c.account})
              </option>
            ))}
          </select>
        </Labeled>
      )}
      <p>
        <a href="/api/google/connect">{cal.accounts.length ? "Connect another account" : "Connect Google"}</a>
      </p>
    </div>
  );
}

/** Archived areas and projects, with the way back. */
function PutAway() {
  const { act, data } = useApp();
  const areas = data.areas.areas.filter((a) => a.archived_at);
  const projects = [...data.areas.areas.flatMap((a) => a.projects), ...data.areas.unsorted].filter((p) => p.archived_at);
  if (!areas.length && !projects.length) return null;
  return (
    <>
      <h2>Archived</h2>
      <ul className="lines">
        {areas.map((a) => (
          <li key={a.id} className="between">
            <To view={{ k: "area", id: a.id }}>{a.name}</To>
            <button type="button" className="btn small" onClick={() => void act(() => updateAreaAction(a.id, { archived: false }), { op: { type: "edit-area", id: a.id, patch: { archived_at: null } } })}>
              Bring back
            </button>
          </li>
        ))}
        {projects.map((p) => (
          <li key={p.id} className="between">
            <To view={{ k: "project", id: p.id }}>{p.name}</To>
            <button type="button" className="btn small" onClick={() => void act(() => updateProjectAction(p.id, { archived: false }), { op: { type: "edit-project", id: p.id, patch: { archived_at: null } } })}>
              Bring back
            </button>
          </li>
        ))}
      </ul>
    </>
  );
}

function Export() {
  const { act, data } = useApp();
  const [busy, setBusy] = useState(false);
  const download = async () => {
    setBusy(true);
    const json = await act(() => exportAllAction());
    setBusy(false);
    if (!json) return;
    const href = URL.createObjectURL(new Blob([JSON.stringify(json, null, 2)], { type: "application/json" }));
    const a = Object.assign(document.createElement("a"), { href, download: `hyperpolymath-export-${data.today}.json` });
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(href), 1000);
  };
  return (
    <p>
      <button type="button" className="btn" disabled={busy} onClick={() => void download()}>
        {busy ? "Preparing" : "Download everything"}
      </button>
    </p>
  );
}

async function changePassword(prev: PasswordState, form: FormData): Promise<PasswordState> {
  const problem = passwordProblem(String(form.get("password") ?? ""));
  if (problem) return { status: "error", field: "password", message: problem };
  try {
    return await updatePassword(prev, form);
  } catch {
    return { status: "error", message: "Couldn't reach the server. Try again." };
  }
}

function Password({ email }: { email: string | null }) {
  const [state, action, pending] = useActionState<PasswordState, FormData>(changePassword, { status: "idle" });
  return (
    <form action={action} className="stack">
      {email && <input type="email" name="username" value={email} autoComplete="username" readOnly hidden />}
      <div className="row">
        <input className="field" name="password" type="password" aria-label="New password" placeholder={`New password, ${PASSWORD_MIN} characters or more`} autoComplete="new-password" required />
        <button className="btn" disabled={pending}>
          Change password
        </button>
      </div>
      <div aria-live="polite">
        {state.status === "error" && <span className="oops">{state.message}</span>}
        {state.status === "done" && !pending && "Password changed."}
      </div>
    </form>
  );
}

function DeleteAccount() {
  const { act } = useApp();
  const [open, setOpen] = useState(false);
  const [email, setEmail] = useState("");
  if (!open) {
    return (
      <p>
        <button type="button" className="btn" onClick={() => setOpen(true)}>
          Delete my account
        </button>
      </p>
    );
  }
  return (
    <form
      className="editor"
      onSubmit={(e) => {
        e.preventDefault();
        void act(async () => {
          const res = await deleteAccountAction(email);
          if (res.ok) window.location.assign("/");
          return res;
        }, { sound: "leave" });
      }}
    >
      <b>This erases your account and everything in it, for good. There is no Undo.</b>
      <Labeled label="Type your email to go ahead">
        <input className="field" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoComplete="off" />
      </Labeled>
      <div className="row">
        <button type="button" className="btn" onClick={() => setOpen(false)}>
          Keep my account
        </button>
        <button className="btn strong">Delete it all</button>
      </div>
    </form>
  );
}
