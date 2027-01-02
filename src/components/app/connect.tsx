"use client";

import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { archiveBotAction, setRoutineEnabledAction } from "@/app/actions/activity";
import { disconnectAppAction, listConnectedAppsAction } from "@/app/actions/oauth";
import { listTokensAction, mintTokenAction, revokeTokenAction } from "@/app/actions/settings";
import { relativeTime } from "@/lib/format";
import { DOCS } from "@/lib/links";
import { setupPrompt } from "@/lib/setup-prompt";
import { Copy } from "../ui/copy";
import { useOrigin } from "../ui/origin";
import { useApp } from "./context";
import { ConfirmButton } from "./fields";

type Client = "claude" | "code" | "chatgpt" | "grok" | "other";
const CLIENTS: [Client, string][] = [
  ["claude", "Claude"],
  ["code", "Claude Code"],
  ["chatgpt", "ChatGPT"],
  ["grok", "Grok Bot"],
  ["other", "Anything else"],
];

const FIRST_WORDS = "Use Hyperpolymath. Call get_guide, then get_overview, and tell me what's on my plate today.";

type Token = { id: string; name: string; prefix: string; scope: string; created_at: string; last_used_at: string | null; revoked_at: string | null };
type Grant = { id: string; name: string; created_at: string; last_used_at: string | null };

export function ConnectPage() {
  const url = `${useOrigin()}/api/mcp`;
  const [client, setClient] = useState<Client>("claude");
  return (
    <div className="prose">
      <h1>Connect your agent</h1>
      <hr />
      <p>Your agent can do everything you can here: create, read, change and delete. You see each change as it happens, with an Undo.</p>
      <h2>1. Pick yours</h2>
      <div className="row" role="group" aria-label="Agent">
        {CLIENTS.map(([k, label]) => (
          <button key={k} type="button" className={`btn${client === k ? " on" : ""}`} aria-pressed={client === k} onClick={() => setClient(k)}>
            {label}
          </button>
        ))}
      </div>
      <Steps client={client} url={url} />
      <h2>2. Say hello</h2>
      <p>Send it this. It reads its own guide, so there is nothing to explain.</p>
      <Copy text={FIRST_WORDS} />
      <h2>3. Set it up for good</h2>
      <p>
        Send it this once. It learns what to save without being asked twice, suggests your areas, and keeps its own task list in step with this page if it has one. It asks before it creates areas or sets up a schedule.
      </p>
      <Copy long text={setupPrompt(url)} label="Copy the setup prompt" />
      <h2>Connected</h2>
      <Agents />
      <Apps />
      <Routines />
      <h2>Tokens</h2>
      <Tokens />
      <h2>For the curious</h2>
      <ul>
        <li>
          <a href="/llms.txt">/llms.txt</a>: what your agent reads
        </li>
        <li>
          <a href={DOCS.tools}>Every tool and its inputs</a>
        </li>
        <li>
          <a href={DOCS.connect}>Full setup guides</a>
        </li>
      </ul>
    </div>
  );
}

function Steps({ client, url }: { client: Client; url: string }) {
  const steps: Record<Client, ReactNode> = {
    claude: (
      <ol>
        <li>
          Open <a href="https://claude.ai/customize/connectors" target="_blank" rel="noopener noreferrer">Customize &gt; Connectors</a> in Claude and choose <b>Add custom connector</b>.
        </li>
        <li>
          Name it Hyperpolymath and paste this address:
          <Copy text={url} />
        </li>
        <li>
          Choose <b>Add</b>, then <b>Connect</b>, and say yes on the page that opens.
        </li>
      </ol>
    ),
    code: (
      <ol>
        <li>
          Run this:
          <Copy text={`claude mcp add --transport http hyperpolymath ${url}`} />
        </li>
        <li>
          In Claude Code, type <code>/mcp</code>, pick hyperpolymath and sign in.
        </li>
      </ol>
    ),
    chatgpt: (
      <ol>
        <li>
          In ChatGPT on the web, open <b>Settings &gt; Apps &gt; Advanced settings</b> and turn on <b>Developer mode</b>.
        </li>
        <li>
          Choose <b>Create app</b>, name it Hyperpolymath, set sign-in to <b>OAuth</b> and paste this address:
          <Copy text={url} />
        </li>
        <li>Sign in, say yes, then pick Hyperpolymath from the + menu in a chat.</li>
        <li>
          Names move around by plan. <a href={DOCS.chatgpt}>The full guide</a> has the variations.
        </li>
      </ol>
    ),
    grok: (
      <ol>
        <li>
          In Grok Bot, open <b>Connect apps &gt; Add a custom connector</b> and choose <b>Remote HTTPS</b>.
        </li>
        <li>
          Paste this address, then sign in on the card that appears:
          <Copy text={url} />
        </li>
      </ol>
    ),
    other: (
      <ol>
        <li>
          Give any MCP client this address. It finds the sign-in page by itself:
          <Copy text={url} />
        </li>
        <li>
          If it can&apos;t sign in, make a token below and send it as a header: <code>Authorization: Bearer hpm_...</code>
        </li>
      </ol>
    ),
  };
  return steps[client];
}

function Agents() {
  const { data, nowMs, act } = useApp();
  if (!data.bots.length) return <p className="quiet">No agent has called yet. This fills in by itself.</p>;
  return (
    <ul className="lines">
      {data.bots.map((b) => (
        <li key={b.id} className="between">
          <span>
            <b>{b.name}</b>
            {b.is_coordinator && " (your main agent)"}
            {b.last_seen_at && <span className="quiet">, here {relativeTime(b.last_seen_at, nowMs)}</span>}
          </span>
          <ConfirmButton className="btn small" label="Remove" ask="Remove from the list?" onYes={() => void act(() => archiveBotAction(b.name), { sound: "remove" })} />
        </li>
      ))}
    </ul>
  );
}

/** Jobs an agent runs on a schedule. A paused one stops itself at its next run. */
function Routines() {
  const { data, nowMs, act } = useApp();
  if (!data.routines.length) return null;
  return (
    <>
      <h2>Scheduled jobs</h2>
      <p>Your agent runs these by itself. A paused one does nothing until you resume it.</p>
      <ul className="lines">
        {data.routines.map((r) => (
          <li key={r.id} className="between">
            <span>
              <b>{r.name}</b>
              {r.bot && ` by ${r.bot.name}`}
              <span className="quiet">
                {r.schedule && `, ${r.schedule}`}
                {!r.enabled ? ", paused" : r.last_run_at ? `, ran ${relativeTime(r.last_run_at, nowMs)}${r.last_status === "error" ? " and failed" : ""}` : ", not run yet"}
              </span>
            </span>
            <button
              type="button"
              className="btn small"
              aria-label={`${r.enabled ? "Pause" : "Resume"} ${r.name}`}
              onClick={() => void act(() => setRoutineEnabledAction(r.id, !r.enabled), { op: { type: "edit-routine", id: r.id, patch: { enabled: !r.enabled } } })}
            >
              {r.enabled ? "Pause" : "Resume"}
            </button>
          </li>
        ))}
      </ul>
    </>
  );
}

function Apps() {
  const { act, nowMs } = useApp();
  const [apps, setApps] = useState<Grant[] | null>(null);
  useEffect(() => {
    let live = true;
    void act(() => listConnectedAppsAction(), { sound: null }).then((a) => live && setApps(a ?? []));
    return () => {
      live = false;
    };
  }, [act]);
  if (!apps?.length) return null;
  return (
    <ul className="lines">
      {apps.map((a) => (
        <li key={a.id} className="between">
          <span>
            {a.name} <span className="quiet">signed in {relativeTime(a.created_at, nowMs)}</span>
          </span>
          <ConfirmButton
            className="btn small"
            label="Disconnect"
            ask="Sign it out?"
            onYes={async () => {
              if (await act(() => disconnectAppAction(a.id), { sound: "remove" })) setApps(apps.filter((x) => x.id !== a.id));
            }}
          />
        </li>
      ))}
    </ul>
  );
}

function Tokens() {
  const { act, nowMs } = useApp();
  const [tokens, setTokens] = useState<Token[] | null>(null);
  const [fresh, setFresh] = useState<string | null>(null);
  const [name, setName] = useState("");
  const load = () => act(() => listTokensAction(), { sound: null }).then((t) => setTokens((t ?? []).filter((x) => !x.revoked_at)));
  useEffect(() => {
    let live = true;
    void act(() => listTokensAction(), { sound: null }).then((t) => live && setTokens((t ?? []).filter((x) => !x.revoked_at)));
    return () => {
      live = false;
    };
  }, [act]);

  const mint = async (e: FormEvent) => {
    e.preventDefault();
    const t = await act(() => mintTokenAction(name.trim()), { sound: "add" });
    if (!t) return;
    setFresh(t.token);
    setName("");
    await load();
  };

  return (
    <>
      <p>Only for agents and scripts that can&apos;t sign in. Treat one like a password.</p>
      {fresh && (
        <div className="pale" role="status">
          <b>Copy it now. It won&apos;t be shown again.</b>
          <Copy text={fresh} />
        </div>
      )}
      <form className="row" onSubmit={mint}>
        <input className="field" aria-label="Name for the token" placeholder="What is it for?" value={name} onChange={(e) => setName(e.target.value)} required maxLength={60} />
        <button className="btn">New token</button>
      </form>
      <ul className="lines">
        {tokens?.map((t) => (
          <li key={t.id} className="between">
            <span>
              {t.name} <code>{t.prefix}...</code> <span className="quiet">{t.last_used_at ? `used ${relativeTime(t.last_used_at, nowMs)}` : "never used"}</span>
            </span>
            <ConfirmButton
              className="btn small"
              label="Revoke"
              ask="Anything using it stops."
              onYes={async () => {
                if (await act(() => revokeTokenAction(t.id), { sound: "remove" })) await load();
              }}
            />
          </li>
        ))}
      </ul>
    </>
  );
}
