import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import { REPO_URL } from "@/lib/links";

export const metadata: Metadata = {
  title: "Terms and privacy",
  description: "The terms for using Hyperpolymath and how it handles your data.",
};

// Terms of use and privacy policy on one public page. The contact address
// comes from CONTACT_EMAIL so it stays out of this public repo.

const UPDATED = "December 30, 2026";
const LINKEDIN_URL = "https://linkedin.com/in/filippo-fonseca";

function Contact() {
  const email = process.env.CONTACT_EMAIL?.trim();
  if (email) {
    return (
      <a href={`mailto:${email}`}>
        {email}
      </a>
    );
  }
  return (
    <a href={LINKEDIN_URL} target="_blank" rel="noopener noreferrer">
      message me on LinkedIn
    </a>
  );
}

function H2({ id, children }: { id: string; children: ReactNode }) {
  return (
    <h2 id={id} style={{ fontSize: 30, marginTop: 32 }}>
      {children}
    </h2>
  );
}

function H3({ children }: { children: ReactNode }) {
  return <h3 style={{ marginTop: 18 }}>{children}</h3>;
}

export default function TermsPage() {
  return (
    <main className="shell">
      <header className="top">
        <Link href="/" className="wordmark">
          Hyperpolymath
        </Link>
      </header>
      <article className="page">
        <div className="prose">
        <h1>Terms and privacy</h1>
        <p>Last updated {UPDATED}</p>

        <p>
          Hyperpolymath is a personal organizer for areas, projects, tasks, habits, calendar and notes, built and run by Filippo Fonseca as an individual (not a
          company). This page has two parts: the <a href="#terms">terms</a> you agree to when you use it, and
          the <a href="#privacy">privacy policy</a> that explains what happens to your data. Questions about
          either: <Contact />.
        </p>

        <H2 id="terms">Terms of use</H2>

        <H3>Using Hyperpolymath</H3>
        <p>
          You can create an account with an email address and a password. You need to be at least 13 years old, and you&apos;re responsible for what
          happens under your account, including anything done by agents you connect. Keep your password and tokens to yourself.
        </p>

        <H3>It&apos;s free, and it&apos;s a side project</H3>
        <p>
          Hyperpolymath costs nothing and comes with no guarantees. It&apos;s maintained by one person, so features can change, things can break, and
          the service could shut down. If it ever does, I&apos;ll give at least 30 days&apos; notice by email so you can export your data first.
        </p>

        <H3>Your content</H3>
        <p>
          What you put in (tasks, notes, thoughts) stays yours. You give me only the permission needed to store it, show it back to you, and
          send it where you tell the app to send it, such as your agent or your Google account. I don&apos;t claim any other rights to it.
        </p>

        <H3>Things you can&apos;t do</H3>
        <ul>
          <li>Break the law with it, or store content you don&apos;t have the right to store.</li>
          <li>Try to get into other people&apos;s accounts or data, or around the app&apos;s security.</li>
          <li>Overload the service, for example with automated sign-ups or agents that hammer the API.</li>
          <li>Use it to send spam or anything harmful through reminders or the calendar.</li>
        </ul>
        <p>I can suspend or delete an account that does these things. Outside of that, you can stop using the app and delete your account whenever you like.</p>

        <H3>Other services</H3>
        <p>
          Hyperpolymath connects to services it doesn&apos;t run: the agents you choose (Claude, ChatGPT and others), Google, and the hosting and database providers listed below. Your
          use of those is covered by their own terms, and I&apos;m not responsible for what they do.
        </p>

        <H3>No warranty, limited liability</H3>
        <p>
          The service is provided &quot;as is&quot;, without warranties of any kind, including that it will be available, accurate, or free of errors.
          Don&apos;t rely on it as the only place you keep something important, and don&apos;t rely on its reminders for anything where a missed nudge
          could cause harm. To the extent the law allows, I&apos;m not liable for any indirect or consequential loss, or for lost data, and my total
          liability for any claim is limited to $50.
        </p>

        <H3>Changes and law</H3>
        <p>
          I may update these terms. If a change matters, I&apos;ll say so in the app or by email before it takes effect, and continuing to use the app
          after that means you accept it. These terms are governed by the laws of the State of Connecticut, USA.
        </p>

        <H2 id="privacy">Privacy policy</H2>
        <p>
          The short version: your data is used to run your page and nothing else. It isn&apos;t sold, it isn&apos;t used for ads, and there are no
          analytics or tracking scripts in the app.
        </p>

        <H3>What&apos;s stored</H3>
        <ul>
          <li>
            <strong>Your account:</strong> your email address, your password (stored only as a one-way hash, never in a readable form), and when you
            signed up and last signed in.
          </li>
          <li>
            <strong>What you put in:</strong> areas, projects, tasks, reminders, habits, thoughts, day notes, the people you add, links to files and emails you mention, messages to your agent, your name and photo, your
            timezone, and the names of the agents you connect.
          </li>
          <li>
            <strong>An activity log</strong> of changes made by you and your agents, with before and after copies, so changes can be reviewed and undone.
          </li>
          <li>
            <strong>Connection keys:</strong> MCP tokens (stored only as hashes), the agent webhook key you paste in, and Google
            access tokens. The webhook key and Google tokens are encrypted before they&apos;re stored.
          </li>
        </ul>

        <H3>Who can see it</H3>
        <p>
          Each account is private. The database only lets a signed-in account read its own rows, and every change goes through the server, which checks
          which account is asking. Other people who use Hyperpolymath can&apos;t see your data. As the person who runs the service I have technical
          access to the database, and I only look at account data when you ask me to or to fix a problem with the service.
        </p>

        <H3>Where it goes</H3>
        <p>Your data is only sent to these places, and only to make the app work:</p>
        <ul>
          <li>
            <strong>Supabase</strong> hosts the database and handles sign-in, on servers in the United States.
          </li>
          <li>
            <strong>Vercel</strong> hosts the app itself.
          </li>
          <li>
            <strong>Your agent</strong> (Claude, ChatGPT, or another you connect), but only if you connect one. It reads and changes your data with the
            access you approve, and due reminders and messages go to the webhook you add in Settings. Once data reaches the agent, its own privacy
            policy applies.
          </li>
          <li>
            <strong>Google</strong>, but only if you connect it (see below).
          </li>
        </ul>

        <H3>Google</H3>
        <p>
          If you connect a Google account, Hyperpolymath asks for your email address and access to your calendars. It uses that access only to show
          your events in the app and to create, edit or delete events when you or your agents ask it to. If you also
          turn on Drive and Gmail in Settings, it can look up the names of your files and the subject, sender and date of your emails when you type
          @ or search. It can&apos;t change or send anything there, never opens a file or the text of an email, and keeps only the title, address and those details for the ones you pick. Google data isn&apos;t used for ads, isn&apos;t
          sold or shared with anyone else, and isn&apos;t used to train AI models. Hyperpolymath&apos;s use of information received from Google APIs
          follows the{" "}
          <a
            href="https://developers.google.com/terms/api-services-user-data-policy"
            target="_blank"
            rel="noopener noreferrer"
           
          >
            Google API Services User Data Policy
          </a>
          , including the Limited Use requirements. You can disconnect a Google account in Settings at any time, which revokes access at Google and
          deletes its stored tokens. You can also revoke access from your Google account settings.
        </p>

        <H3>Cookies</H3>
        <p>The only cookies are the ones that keep you signed in. There are no advertising or analytics cookies.</p>

        <H3>Emails</H3>
        <p>You&apos;ll only get emails you ask for: a link to confirm your account, or to reset your password. There&apos;s no newsletter or marketing email.</p>

        <H3>Your choices</H3>
        <ul>
          <li>
            <strong>Export:</strong> Settings, &quot;Download everything&quot; saves all your data as JSON.
          </li>
          <li>
            <strong>Delete:</strong> Settings, &quot;Delete my account&quot; removes your account and everything in it right away. Database backups roll over and are gone
            within 30 days.
          </li>
          <li>
            <strong>Correct:</strong> you can edit nearly everything in the app directly. For your email address, contact me.
          </li>
        </ul>
        <p>Your data is kept for as long as your account exists.</p>

        <H3>Children</H3>
        <p>Hyperpolymath isn&apos;t meant for children under 13, and I don&apos;t knowingly collect data from them.</p>

        <H3>Security</H3>
        <p>
          Connections are encrypted, passwords are hashed, secrets are encrypted at rest, and each account is walled off from the others in the database
          itself. No system is perfectly secure, though. If I learn of a breach that affects your data, I&apos;ll tell you by email. The code is open
          source on{" "}
          <a href={REPO_URL} target="_blank" rel="noopener noreferrer">
            GitHub
          </a>
          , so you can check how all of this works.
        </p>

        <H3>Changes</H3>
        <p>If this policy changes in a way that matters, I&apos;ll update the date at the top and tell you in the app or by email.</p>

        <p>
          <Link href="/">
            Back to Hyperpolymath
          </Link>
        </p>
        </div>
      </article>
    </main>
  );
}
