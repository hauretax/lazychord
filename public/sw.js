/**
 * Service worker de Harmonia.
 *
 * Objectif : l'app s'ouvre et fonctionne sans réseau une fois visitée. Pas de
 * dépendance, pas de génération à la compilation — le cache se remplit à
 * l'usage, ce qui suffit pour un site statique de quelques fichiers.
 *
 * Changer CACHE invalide tout l'ancien cache : c'est le bouton "je viens de
 * déployer une nouvelle version".
 */
const CACHE = "harmonia-v4";

/** Le strict nécessaire pour afficher quelque chose hors-ligne dès la 1re visite. */
const SHELL = ["/", "/manifest.webmanifest"];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll(SHELL))
      // Ne pas attendre la fermeture des onglets ouverts pour prendre le relais.
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys.filter((key) => key !== CACHE).map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const { request } = event;

  if (request.method !== "GET") return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  // Une navigation : on tente le réseau pour attraper un éventuel déploiement
  // récent, et on retombe sur la page en cache si on est hors-ligne.
  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request)
        .then((response) => {
          cachePut(request, response.clone());
          return response;
        })
        .catch(async () => (await caches.match(request)) ?? caches.match("/")),
    );
    return;
  }

  // Les fichiers de /_next/static/ portent un hachage dans leur nom : leur
  // contenu ne change jamais, donc le cache fait autorité et évite un aller-retour.
  const immutable = url.pathname.startsWith("/_next/static/");

  event.respondWith(
    caches.match(request).then((cached) => {
      if (cached && immutable) return cached;

      const network = fetch(request)
        .then((response) => {
          cachePut(request, response.clone());
          return response;
        })
        .catch(() => cached);

      // Pour tout le reste (icônes, manifeste…) : on sert le cache tout de
      // suite et on le rafraîchit en arrière-plan.
      return cached ?? network;
    }),
  );
});

/** N'archive que les réponses saines : une 404 en cache est un piège. */
function cachePut(request, response) {
  if (!response.ok || response.type === "opaque") return;
  caches.open(CACHE).then((cache) => cache.put(request, response));
}
