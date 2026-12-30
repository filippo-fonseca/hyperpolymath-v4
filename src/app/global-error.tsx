"use client";

export default function GlobalError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <html lang="en">
      <body style={{ background: "#0000ee", color: "#fff", font: "18px 'Times New Roman', serif", padding: 24 }}>
        <h1>Hyperpolymath stopped</h1>
        <p>What you saved is safe.</p>
        <button type="button" onClick={reset}>
          Try again
        </button>
      </body>
    </html>
  );
}
