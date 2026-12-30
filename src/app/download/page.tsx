import type { Metadata } from "next";
import { Solo } from "@/components/ui/window";
import { DOWNLOADS, REPO_URL } from "@/lib/links";
import { InstallButton } from "./install";

export const metadata: Metadata = {
  title: "Download",
  description: "Hyperpolymath for Mac, Windows, Linux and your phone.",
  alternates: { canonical: "/download" },
  robots: { index: true, follow: true },
};

const Disk = () => (
  <svg width="54" height="54" viewBox="0 0 32 32" stroke="#000" strokeWidth={2} strokeLinejoin="round" aria-hidden="true">
    <path fill="#6fa8ff" d="M3 3h22l4 4v22H3z" />
    <path fill="#d6d6d6" d="M9 3h13v9H9z" />
    <path fill="#fff" d="M7 17h18v12H7z" />
    <path d="M18 5v5M10 21h12M10 25h12" />
  </svg>
);

export default function DownloadPage() {
  return (
    <Solo
      wide
      title="Download"
      under={
        <>
          Or just <a href="/login">use it here</a>. It&apos;s the same page.
        </>
      }
    >
      <div className="stack downloads">
        <p className="row" style={{ margin: 0 }}>
          <Disk />
          <span>
            <b>Hyperpolymath in its own window.</b> Download it, open it, sign on.
          </span>
        </p>
        <ul className="lines">
          <li>
            <a className="btn strong" href={DOWNLOADS.mac}>
              Mac
            </a>
            <div>
              Open the file and drag Hyperpolymath to Applications. The first time, your Mac says it can&apos;t check the app, because it isn&apos;t signed with Apple yet. Go to <b>System Settings &gt; Privacy &amp; Security</b> and
              choose <b>Open Anyway</b>.
            </div>
          </li>
          <li>
            <a className="btn strong" href={DOWNLOADS.windows}>
              Windows
            </a>
            <div>
              Run the installer. If Windows warns you, choose <b>More info</b>, then <b>Run anyway</b>.
            </div>
          </li>
          <li>
            <a className="btn strong" href={DOWNLOADS.linux}>
              Linux
            </a>
            <div>
              Mark the AppImage as executable and run it. On Debian and Ubuntu there is a <a href={DOWNLOADS.deb}>.deb</a> too.
            </div>
          </li>
          <li>
            <InstallButton />
            <div>
              No download at all: Chrome and Edge can install this page as an app. In Safari on a Mac, choose <b>File &gt; Add to Dock</b>.
            </div>
          </li>
          <li>
            <b className="btnless">Phone</b>
            <div>
              iPhone: tap Share, then <b>Add to Home Screen</b>. Android: open the menu, then <b>Install app</b>.
            </div>
          </li>
        </ul>
        <span className="quiet">
          Built in the open from <a href={`${REPO_URL}/tree/HEAD/desktop`}>this code</a>. <a href={DOWNLOADS.all}>Every version, with checksums</a>.
        </span>
      </div>
    </Solo>
  );
}
