import type { Metadata } from "next";
import { Suspense } from "react";
import { Solo } from "@/components/ui/window";
import { SignOn } from "./sign-on";

export const metadata: Metadata = { title: "Sign on" };

export default function LoginPage() {
  return (
    <Solo
      title="Sign on"
      under={
        <>
          Free and open source. <a href="/terms">Terms and privacy</a>
        </>
      }
    >
      <Suspense fallback={<p className="dots">Loading</p>}>
        <SignOn />
      </Suspense>
    </Solo>
  );
}
