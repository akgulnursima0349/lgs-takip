import type { NextConfig } from "next";

// Statik dışa aktarım: GitHub Pages, Vercel veya herhangi bir statik barındırmada çalışır.
// GitHub Pages proje sayfasında site /<depo-adı>/ altında yayınlanır; NEXT_PUBLIC_BASE_PATH bunu ayarlar.
const basePath = process.env.NEXT_PUBLIC_BASE_PATH ?? "";

const nextConfig: NextConfig = {
  output: "export",
  basePath,
  assetPrefix: basePath || undefined,
  trailingSlash: true,
  images: { unoptimized: true },
  poweredByHeader: false,
  reactStrictMode: true,
  allowedDevOrigins: ["127.0.0.1"],
};

export default nextConfig;
