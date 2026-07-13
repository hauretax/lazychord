"use client";

import { useEffect, useState } from "react";

import { track } from "@/lib/analytics.ts";

/** L'événement de Chrome, que la norme n'a jamais standardisé. */
interface InstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

/**
 * Le bouton « Installer », et le suivi de ce qu'il advient.
 *
 * On intercepte la bannière que le navigateur voulait afficher pour la
 * proposer nous-mêmes : c'est plus clair pour l'utilisateur, et c'est la seule
 * façon de savoir si l'installation est acceptée ou refusée — le navigateur ne
 * le dit pas quand il s'en charge tout seul.
 *
 * `appinstalled` reste écouté malgré tout : il se déclenche aussi quand
 * l'installation passe par le menu du navigateur, hors de notre bouton.
 */
export function InstallButton() {
  const [prompt, setPrompt] = useState<InstallPromptEvent | null>(null);

  useEffect(() => {
    const onPromptable = (event: Event) => {
      event.preventDefault();
      setPrompt(event as InstallPromptEvent);
      track("pwa", { etape: "proposable" });
    };

    const onInstalled = () => {
      setPrompt(null);
      track("pwa", { etape: "installee" });
    };

    window.addEventListener("beforeinstallprompt", onPromptable);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onPromptable);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  // Le navigateur ne propose rien : déjà installée, ou pas installable ici.
  if (!prompt) return null;

  return (
    <button
      type="button"
      className="bar__install"
      // Sur petit écran, seul le chevron reste visible : sans ce libellé, le
      // bouton n'aurait plus de nom pour un lecteur d'écran.
      aria-label="Installer l’application"
      onClick={async () => {
        track("pwa", { etape: "cliquee" });
        await prompt.prompt();
        const { outcome } = await prompt.userChoice;
        track("pwa", {
          etape: outcome === "accepted" ? "acceptee" : "refusee",
        });
        // Une invite ne se rejoue pas : le navigateur en émettra une nouvelle
        // s'il le juge bon.
        setPrompt(null);
      }}
    >
      <span aria-hidden="true">↓</span>
      <span className="bar__install-label">Installer</span>
    </button>
  );
}
