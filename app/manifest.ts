import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "ULTRON",
    short_name: "ULTRON",
    description: "Personal voice-first AI command center.",
    start_url: "/core",
    display: "standalone",
    background_color: "#060912",
    theme_color: "#060912",
    icons: [
      {
        src: "/icon.svg",
        sizes: "any",
        type: "image/svg+xml",
        purpose: "any",
      },
    ],
  };
}
