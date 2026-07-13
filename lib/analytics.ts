/**
 * La mesure d'audience.
 *
 * Umami, auto-hébergé : pas de cookie, pas d'identifiant persistant, pas de
 * traçage d'un site à l'autre. C'est ce qui dispense de bandeau de consentement
 * — et c'est une raison de ne pas y renoncer par confort.
 *
 * Sans les variables d'environnement, tout ici ne fait rien : l'app tourne en
 * local et en test sans envoyer quoi que ce soit.
 */

/** Ce qu'on accepte d'attacher à un événement : des faits, jamais des identités. */
type Payload = Record<string, string | number | boolean>;

declare global {
  interface Window {
    umami?: {
      track: (
        nameOrProps: string | ((props: Payload) => Payload),
        data?: Payload,
      ) => void;
    };
  }
}

/**
 * Le garde-fou : **la mesure ne doit jamais faire tomber ce qu'elle mesure.**
 *
 * Ces appels partent depuis des gestionnaires d'événements et des effets React.
 * Si la base de données se suspend, si le script se charge à moitié, si un
 * bloqueur de publicité l'ampute — bref, à la moindre exception, l'erreur
 * remonterait dans l'app et pourrait la casser. Un compteur d'audience n'est pas
 * une raison d'empêcher quelqu'un de jouer un accord.
 *
 * On avale donc tout, en silence.
 */
function send(call: (umami: NonNullable<Window["umami"]>) => void): void {
  if (typeof window === "undefined" || !window.umami) return;
  try {
    call(window.umami);
  } catch {
    // Tant pis pour la statistique. L'app, elle, continue.
  }
}

/** Un événement : « il a changé d'instrument », « il a installé l'app ». */
export function track(event: string, data?: Payload): void {
  send((umami) => umami.track(event, data));
}

/**
 * L'app n'a qu'une seule page : sans ça, la mesure verrait une visite unique et
 * ne saurait rien dire de ce qu'on y fait. On déclare donc chaque vue comme une
 * page à part entière — c'est ce qui donne l'enchaînement des vues et le temps
 * passé sur chacune.
 */
export function trackView(path: string, title: string): void {
  send((umami) => umami.track((props) => ({ ...props, url: path, title })));
}

/** L'app est-elle lancée depuis l'icône installée, ou depuis le navigateur ? */
export function launchMode(): "standalone" | "browser" {
  if (typeof window === "undefined") return "browser";
  return window.matchMedia("(display-mode: standalone)").matches
    ? "standalone"
    : "browser";
}
