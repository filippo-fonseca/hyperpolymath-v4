import type { MetadataRoute } from "next";

// The landing page is public. Everything behind sign-in is not for crawlers.
export default function robots(): MetadataRoute.Robots {
  return { rules: { userAgent: "*", allow: ["/$", "/terms", "/download", "/llms.txt", "/opengraph-image", "/icon", "/_next/static/"], disallow: "/" } };
}
