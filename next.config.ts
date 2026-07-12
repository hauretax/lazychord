import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Site 100% statique : `next build` produit un dossier `out/` déployable
  // tel quel (GitHub Pages, Netlify…), sans serveur Node.
  output: "export",
  images: { unoptimized: true },
  // Chaque page devient un dossier avec son index.html, ce qui évite les
  // 404 sur les hébergeurs statiques qui ne réécrivent pas les URLs.
  trailingSlash: true,
};

export default nextConfig;
