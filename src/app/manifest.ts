import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Hyperpolymath",
    short_name: "Hyperpolymath",
    description: "Your whole life on one page, and your agent can run it.",
    start_url: "/",
    display: "standalone",
    background_color: "#0000ee",
    theme_color: "#0000ee",
    icons: [
      { src: "/icon/192", sizes: "192x192", type: "image/png" },
      { src: "/icon/512", sizes: "512x512", type: "image/png" },
      { src: "/icon/512", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
