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

function umami() {
  return typeof window === "undefined" ? undefined : window.umami;
}

/** Un événement : « il a changé d'instrument », « il a installé l'app ». */
export function track(event: string, data?: Payload): void {
  umami()?.track(event, data);
}

/**
 * L'app n'a qu'une seule page : sans ça, la mesure verrait une visite unique et
 * ne saurait rien dire de ce qu'on y fait. On déclare donc chaque vue comme une
 * page à part entière — c'est ce qui donne l'enchaînement des vues et le temps
 * passé sur chacune.
 */
export function trackView(path: string, title: string): void {
  umami()?.track((props) => ({ ...props, url: path, title }));
}

/** L'app est-elle lancée depuis l'icône installée, ou depuis le navigateur ? */
export function launchMode(): "standalone" | "browser" {
  if (typeof window === "undefined") return "browser";
  return window.matchMedia("(display-mode: standalone)").matches
    ? "standalone"
    : "browser";
}
