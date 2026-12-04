import type { MetadataRoute } from "next";

export const dynamic = "force-static";
const base = process.env.NEXT_PUBLIC_BASE_PATH ?? "";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Adım Adım",
    short_name: "Adım Adım",
    description: "LGS hazırlığında aile, öğretmenler ve öğrenci için ortak çalışma masası.",
    start_url: `${base}/`,
    scope: `${base}/`,
    display: "standalone",
    background_color: "#f3f6fd",
    theme_color: "#f3f6fd",
    lang: "tr",
    icons: [
      { src: `${base}/icon-192.png`, sizes: "192x192", type: "image/png" },
      { src: `${base}/icon-512.png`, sizes: "512x512", type: "image/png" },
      { src: `${base}/icon.svg`, sizes: "any", type: "image/svg+xml" },
    ],
  };
}
