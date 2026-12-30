import type { Metadata, Viewport } from "next";
import "@fontsource/tinos/latin-400.css";
import "@fontsource/tinos/latin-400-italic.css";
import "@fontsource/tinos/latin-700.css";
import "@fontsource/arimo/latin-400.css";
import "@fontsource/arimo/latin-700.css";
import "@fontsource/courier-prime/latin-400.css";
import "@fontsource/courier-prime/latin-700.css";
import "./globals.css";
import { Offline } from "@/components/ui/offline";
import { siteUrl } from "@/lib/site";

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl()),
  title: { default: "Hyperpolymath", template: "%s - Hyperpolymath" },
  description: "Your whole life on one page, and your agent can run it. Areas, projects and tasks. Free and open source.",
  applicationName: "Hyperpolymath",
  // Pages hold private accounts, so only the landing page opts in to search.
  robots: { index: false, follow: false },
  formatDetection: { telephone: false, email: false, address: false },
  appleWebApp: { capable: true, title: "Hyperpolymath", statusBarStyle: "default" },
};

export const viewport: Viewport = {
  themeColor: "#0000ee",
  colorScheme: "light",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <Offline />
        {children}
      </body>
    </html>
  );
}
