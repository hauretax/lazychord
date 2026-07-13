"use client";

import Script from "next/script";
import { useEffect } from "react";

import { launchMode, track } from "@/lib/analytics.ts";

/**
 * Charge la mesure d'audience, et note comment la session a démarré.
 *
 * Sans les variables d'environnement, rien n'est chargé : c'est ce qui permet
 * de développer et de tester sans envoyer la moindre requête.
 */
export function Analytics() {
  const src = process.env.NEXT_PUBLIC_UMAMI_SRC;
  const website = process.env.NEXT_PUBLIC_UMAMI_ID;

  useEffect(() => {
    if (!src || !website) return;
    // Lancée depuis l'icône installée ou depuis le navigateur : c'est la mesure
    // qui dit si la PWA sert vraiment, une fois installée.
    track("session", { mode: launchMode() });
  }, [src, website]);

  if (!src || !website) return null;

  return (
    <Script
      src={src}
      data-website-id={website}
      strategy="afterInteractive"
      defer
    />
  );
}
