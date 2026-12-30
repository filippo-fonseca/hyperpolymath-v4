"use client";

import { Solo } from "@/components/ui/window";

export default function ErrorPage({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <Solo title="This page did something illegal">
      <div className="stack">
        <span>And will be reloaded. What you saved is safe.</span>
        <button type="button" className="btn" onClick={reset} autoFocus>
          Try again
        </button>
      </div>
    </Solo>
  );
}
