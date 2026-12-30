import Link from "next/link";
import type { ReactNode } from "react";

/** A page that is one window on the blue desktop. */
export function Solo({ title, wide, children, under }: { title: string; wide?: boolean; children: ReactNode; under?: ReactNode }) {
  return (
    <main className="solo">
      <Link href="/" className="wordmark">
        Hyperpolymath
      </Link>
      <section className={`win${wide ? " wide" : ""}`}>
        <h1 className="bar">{title}</h1>
        <div className="body">{children}</div>
      </section>
      {under && <div className="under">{under}</div>}
    </main>
  );
}
