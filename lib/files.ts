/**
 * Faire sortir un fichier du navigateur, et en faire entrer un.
 *
 * Une page web n'écrit pas sur le disque : elle propose un téléchargement, et
 * c'est l'utilisateur qui décide où il tombe. On fabrique donc un objet en
 * mémoire, on crée un lien vers lui, on le clique nous-mêmes, et on le libère —
 * l'oubli de cette dernière étape retient le fichier entier en mémoire tant que
 * l'onglet vit.
 *
 * Tout est enveloppé : un téléchargement refusé, un navigateur qui n'en veut
 * pas, un mode privé restrictif — rien de tout ça ne doit emporter l'app.
 */

/** Propose un fichier au téléchargement. Rend `false` si ça n'a pas marché. */
export function download(
  name: string,
  data: string | Uint8Array,
  mime: string,
): boolean {
  try {
    if (typeof document === "undefined") return false;

    const blob =
      typeof data === "string"
        ? new Blob([data], { type: mime })
        : // La copie n'est pas superflue : un `Uint8Array` peut être une vue
          // sur un tampon plus grand, dont on emporterait tout le contenu.
          new Blob([data.slice()], { type: mime });

    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = name;
    link.rel = "noopener";
    document.body.append(link);
    link.click();
    link.remove();

    // Révoquer tout de suite couperait le téléchargement sur certains
    // navigateurs, qui lisent le lien après le clic. Une seconde suffit.
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    return true;
  } catch {
    return false;
  }
}

/** Lit un fichier choisi par l'utilisateur, en texte. */
export async function readText(file: File): Promise<string | null> {
  try {
    return await file.text();
  } catch {
    return null;
  }
}

/** Lit un fichier choisi par l'utilisateur, en octets. */
export async function readBytes(file: File): Promise<Uint8Array | null> {
  try {
    return new Uint8Array(await file.arrayBuffer());
  } catch {
    return null;
  }
}
