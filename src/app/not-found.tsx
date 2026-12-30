import type { Metadata } from "next";
import Link from "next/link";
import { Solo } from "@/components/ui/window";

export const metadata: Metadata = { title: "404" };

export default function NotFound() {
  return (
    <Solo title="404 Not Found">
      <div className="stack">
        <span>The page you asked for isn&apos;t on this server.</span>
        <Link href="/" className="btn">
          Home
        </Link>
      </div>
    </Solo>
  );
}
