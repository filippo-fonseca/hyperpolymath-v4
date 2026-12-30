import type { Metadata } from "next";
import { Suspense } from "react";
import { MuteButton } from "@/components/ui/mute";
import { DOCS, REPO_URL } from "@/lib/links";
import { siteUrl } from "@/lib/site";
import { Demo } from "./demo";
import { Noises } from "./noises";
import { SetupLine } from "./setup-line";

// The public front page. Signed-out visitors to `/` see it (see src/proxy.ts).

export const metadata: Metadata = {
  title: { absolute: "Hyperpolymath: your whole life on one page" },
  alternates: { canonical: "/" },
  robots: { index: true, follow: true },
  openGraph: { type: "website", url: siteUrl(), title: "Your whole life on one page. Your agent can run it.", siteName: "Hyperpolymath" },
  twitter: { card: "summary_large_image" },
};

const SIGN_UP = "/login?mode=sign_up";

export default function Welcome() {
  return (
    <div className="shell">
      <header className="top">
        <span className="wordmark">Hyperpolymath</span>
        <div className="top-right">
          <MuteButton />
          <a href={REPO_URL}>Source code</a>
          <a href="/login">Sign on</a>
        </div>
      </header>

      <main>
        <section className="hero">
          <div>
          <h1>
            Your whole life on one page. <br />
            Your agent can run it.
          </h1>
          <p>Areas, projects, tasks. Click the page yourself, or tell Claude, ChatGPT or any other agent and watch it happen.</p>
          <div className="row">
            <a href={SIGN_UP} className="btn strong huge">
              Make my page
            </a>
            <span>Free. Open source. No ads, not even the blinking kind.</span>
          </div>
          </div>
          <Noises />
        </section>

        <Demo />

        <div className="page story">
          <section>
            <h2>Three words to learn</h2>
            <dl>
              <dt>Areas</dt>
              <dd>The big parts of your life. School, health, home.</dd>
              <dt>Projects</dt>
              <dd>Things you&apos;re making happen inside an area.</dd>
              <dt>Tasks</dt>
              <dd>What to do next. They go in a project, or straight in an area.</dd>
            </dl>
            <p>Habits, reminders, loose thoughts and your Google Calendar fit around them. That&apos;s the whole manual.</p>
          </section>
          <hr />
          <section>
            <h2>Bring your own agent</h2>
            <p>There is no AI to pay for here. Hyperpolymath speaks MCP, so the agent you already use can sign in and do everything you can: add, change, move, finish, delete. Each thing it does shows up with an Undo.</p>
            <Suspense fallback={null}>
              <SetupLine />
            </Suspense>
            <p>
              That line is for Claude Code. There are short guides for <a href={DOCS.claude}>Claude</a>, <a href={DOCS.chatgpt}>ChatGPT</a>, <a href={DOCS.grok}>Grok Bot</a> and <a href={DOCS.other}>anything else</a>. Agents can read <a href="/llms.txt">/llms.txt</a>.
            </p>
          </section>
          <hr />
          <section>
            <h2>It&apos;s yours</h2>
            <p>
              <a href={REPO_URL}>All of the code</a> is public under the MIT license, so you can read it, change it, or <a href={DOCS.deploy}>run your own copy</a>. Download everything you&apos;ve put in whenever you like. Delete your account in Settings and it&apos;s gone.
            </p>
          </section>
          <hr />
          <div className="between">
            <a href={SIGN_UP} className="btn strong huge">
              Make my page
            </a>
            <span>
              <a href="/login">Sign on</a> | <a href="/terms">Terms</a> | <a href="/privacy">Privacy</a> | <a href={REPO_URL}>GitHub</a>
            </span>
          </div>
        </div>
      </main>
    </div>
  );
}
