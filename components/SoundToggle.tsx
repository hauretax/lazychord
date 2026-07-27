"use client";

import { useEffect, useState } from "react";

import { track } from "@/lib/analytics.ts";
import { isMuted, setMuted, unlock } from "@/lib/audio.ts";

/**
 * Le bouton qui coupe et rétablit le son.
 *
 * Il porte deux rôles que rien d'autre ne peut tenir. Le premier est évident :
 * une app qui joue des accords doit pouvoir se taire d'un geste, sans qu'on
 * cherche où. Le second l'est moins — c'est souvent lui qu'on touche en
 * premier, et un navigateur mobile n'accepte de créer un contexte audio que
 * pendant un geste. Rétablir le son est donc aussi ce qui le débloque.
 */
export function SoundToggle() {
  /*
   * Le serveur ne sait rien de `localStorage` : il rend toujours le son actif.
   * Lire `isMuted()` pendant le rendu ferait donc diverger l'arbre du serveur
   * de celui du premier rendu client, et React se plaindrait de l'hydratation.
   * Le vrai état arrive juste après, dans l'effet — le temps d'un battement de
   * cil, pendant lequel personne n'a encore rien joué.
   */
  const [muted, setMutedHere] = useState(false);

  useEffect(() => {
    setMutedHere(isMuted());
  }, []);

  return (
    <button
      type="button"
      className="sound"
      /*
       * Le libellé ne change pas d'un clic à l'autre : c'est `aria-pressed` qui
       * dit où en est le bouton. Un nom qui bascule en même temps que l'état
       * fait annoncer deux informations contradictoires au moment précis où
       * l'utilisateur appuie — il ne sait plus s'il vient de couper le son ou
       * s'il s'apprête à le faire.
       */
      aria-label="Couper le son"
      aria-pressed={muted}
      onClick={() => {
        const next = !muted;
        setMutedHere(next);
        setMuted(next);
        // Ce clic est peut-être le premier geste de la session : la seule
        // occasion où un navigateur mobile laisse naître un contexte audio.
        if (!next) unlock();
        track("son", { etat: next ? "coupe" : "actif" });
      }}
    >
      <svg
        className="sound__icon"
        viewBox="0 0 20 20"
        aria-hidden="true"
        focusable="false"
      >
        <path className="sound__cone" d="M3 7.5h2.6L9.5 4v12L5.6 12.5H3z" />
        {muted ? (
          <path className="sound__wave" d="M12.8 7.6l4.2 4.8M17 7.6l-4.2 4.8" />
        ) : (
          <path className="sound__wave" d="M12.6 7a4 4 0 0 1 0 6" />
        )}
      </svg>
    </button>
  );
}
