"use client";

import { useEffect } from "react";

/**
 * Branche le service worker qui rend l'app installable et utilisable hors-ligne.
 *
 * Uniquement en production : en développement, un cache traînant renvoie
 * l'ancienne version du code à chaque rechargement.
 */
export function RegisterSW() {
  useEffect(() => {
    if (process.env.NODE_ENV !== "production") return;
    if (!("serviceWorker" in navigator)) return;

    const register = () => {
      navigator.serviceWorker.register("/sw.js").catch((error) => {
        console.error("Service worker non enregistré :", error);
      });
    };

    // On attend la fin du chargement pour ne pas disputer la bande passante
    // au premier rendu.
    if (document.readyState === "complete") register();
    else window.addEventListener("load", register, { once: true });
  }, []);

  return null;
}
