"use client";

import { useEffect, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";

function subscribe(cb: () => void) {
  window.addEventListener("online", cb);
  window.addEventListener("offline", cb);
  return () => {
    window.removeEventListener("online", cb);
    window.removeEventListener("offline", cb);
  };
}

/** Says so while there is no connection, and catches up when it returns. */
export function Offline() {
  const router = useRouter();
  const online = useSyncExternalStore(
    subscribe,
    () => navigator.onLine,
    () => true,
  );
  useEffect(() => {
    const back = () => router.refresh();
    window.addEventListener("online", back);
    return () => window.removeEventListener("online", back);
  }, [router]);
  if (online) return null;
  return (
    <div className="pale" role="status" style={{ textAlign: "center" }}>
      You&apos;re offline. Changes won&apos;t save until the connection returns.
    </div>
  );
}
