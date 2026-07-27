import type { Metadata, Viewport } from "next";

import { Analytics } from "@/components/Analytics.tsx";
import { RegisterSW } from "@/components/RegisterSW.tsx";

import "./globals.css";
// Les sections récentes gardent leur feuille : `globals.css` passait les deux
// mille lignes, et trois chantiers y auraient écrit en même temps.
import "./sound.css";
import "./tuner.css";
import "./create.css";
import "./saxophone.css";

export const metadata: Metadata = {
  title: "Harmonia — Cercle des quintes",
  description:
    "Une boîte à outils pour composer : le cercle des quintes, ses tonalités, ses gammes et ses accords.",
  manifest: "/manifest.webmanifest",
  icons: {
    icon: "/icon.svg",
    apple: "/icons/apple-touch-icon.png",
  },
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "Harmonia",
  },
};

export const viewport: Viewport = {
  themeColor: "#0f1115",
  // L'app est installable : on veut qu'elle occupe l'écran comme une native.
  viewportFit: "cover",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="fr">
      <body>
        {children}
        <RegisterSW />
        <Analytics />
      </body>
    </html>
  );
}
