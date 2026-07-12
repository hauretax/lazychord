import { DEGREES, ROLES, type DegreeRole } from "@/lib/theory.ts";

/** Les trois familles, dans l'ordre où une progression les traverse. */
const ORDER: DegreeRole[] = ["repos", "depart", "tension"];

/**
 * La légende des degrés : ce que I, ii ou vii° veulent dire, et surtout ce
 * qu'ils *font*. Repliée par défaut — elle est là quand on en a besoin.
 */
export function DegreeLegend({ open = false }: { open?: boolean }) {
  return (
    <details className="legend" open={open}>
      <summary className="legend__summary">
        Que veulent dire I, ii, vii° ?
      </summary>

      <div className="legend__body">
        <p className="legend__lead">
          Le chiffre dit <strong>sur quelle note de la gamme</strong> l’accord est
          bâti : le I sur la 1<sup>re</sup>, le ii sur la 2<sup>e</sup>… La{" "}
          <strong>casse</strong> dit sa nature : majuscule pour un accord majeur,
          minuscule pour un mineur, et le <code>°</code> pour un diminué.
        </p>
        <p className="legend__lead">
          Cette suite ne change <em>jamais</em> : dans n’importe quelle tonalité
          majeure, tu obtiens toujours majeur, mineur, mineur, majeur, majeur,
          mineur, diminué. C’est pour ça que la roue tourne au lieu de déplacer
          les repères — et c’est pour ça qu’on note les accords en chiffres
          plutôt qu’en noms : <code>ii–V–I</code> décrit le même mouvement dans
          les douze tonalités.
        </p>

        <ol className="legend__degrees">
          {DEGREES.map((degree) => (
            <li key={degree.roman} className="legend__degree">
              <span className="legend__roman" data-role={degree.role}>
                {degree.roman}
              </span>
              <span className="legend__text">
                <strong>{degree.name}</strong> — {degree.what}
              </span>
            </li>
          ))}
        </ol>

        <h4 className="legend__heading">Les trois familles</h4>
        <p className="legend__lead">
          C’est le point qui débloque tout : une progression n’est qu’un
          aller-retour entre ces trois-là.
        </p>
        <ul className="legend__roles">
          {ORDER.map((role) => (
            <li key={role} className="legend__role">
              <span className="legend__badge" data-role={role}>
                {ROLES[role].label}
              </span>
              <span className="legend__text">
                {DEGREES.filter((degree) => degree.role === role)
                  .map((degree) => degree.roman)
                  .join(", ")}{" "}
                — {ROLES[role].what}
              </span>
            </li>
          ))}
        </ul>
        <p className="legend__lead">
          Le <code>V → I</code> est l’attraction la plus forte de toute la
          musique tonale : le V contient la <strong>sensible</strong>, la note
          située un demi-ton sous la tonique, qui démange d’y retomber.
        </p>
      </div>
    </details>
  );
}
