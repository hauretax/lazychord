# Harmonia

Une boîte à outils pour composer, utilisable hors-ligne et installable sur
téléphone. Cinq vues, qu'on échange en haut à droite :

- **Cercle** — le cercle des quintes. Choisis une tonalité : la roue s'aligne
  dessus, et les sept accords de la tonalité viennent toujours se ranger aux
  mêmes endroits (les trois majeurs en haut, les mineurs relatifs en dessous, le
  diminué au centre). La gamme s'affiche en une ligne, en triades ou en
  septièmes, avec une légende dépliable des degrés.
- **Instrument** — les diagrammes de manche. D'abord les sept accords de la
  tonalité choisie sur le cercle, puis tous les accords, par type. Le menu de
  gauche change d'instrument.
- **Accord** — la question à l'envers : « j'ai un Ré maj7, quoi jouer avec ? »
  Elle répond qu'il est le `I` de ré majeur et le `IV` de la majeur, montre les
  six autres accords de chacune, et les progressions où il a un rôle.
- **Créer** — l'atelier. On pose un accord, l'app dit **où aller et pourquoi**,
  on empile ce qu'on choisit en une grille à temps, on écrit des paroles et une
  ou plusieurs lignes de mélodie par-dessus, et on écoute.

Deux boutons dans la barre, à côté des onglets : **le son** (tout se joue, et
tout se coupe d'un geste) et **l'accordeur**.

## Démarrer

```sh
npm install
npm run dev        # http://localhost:3000
```

## Les commandes

| Commande | Effet |
|---|---|
| `npm run dev` | serveur de développement |
| `npm run build` | site statique dans `out/` |
| `npm start` | sert le `out/` déjà construit |
| `npm test` | les tests de la théorie et des doigtés |
| `npm run typecheck` | `tsc --noEmit` |
| `npm run icons` | regénère les icônes de la PWA |
| `npm run shapes` | regénère les doigtés depuis chords-db |

## Comment c'est fait

100 % front : `next build` produit un dossier `out/` en HTML/CSS/JS, sans
serveur. Il se déploie tel quel sur GitHub Pages, Netlify ou Vercel.

### La théorie — `lib/theory.ts`

Sans React ni dépendance. Tout se dérive de l'**index de quinte** d'une note (le
nombre de quintes qui la séparent de Do : Fa = −1, Do = 0, Sol = 1, chaque dièse
valant +7). Cet index donne à lui seul l'armure, l'ordre du cercle et le mineur
relatif. Aucune gamme n'est écrite en dur, ce qui fait tomber juste les
orthographes pénibles : le **Mi♯** de Fa♯ majeur, le **Do♭** de Sol♭ majeur.

`keysContaining` fait le trajet inverse : « cet accord, où vit-il ? ». Il passe
les douze tonalités en revue et retient celles qui produisent *exactement* cet
accord, sur *exactement* cette fondamentale. Exiger la fondamentale est ce qui
empêche un Ré6 (ré fa♯ la si) de se faire passer pour le `vi` de ré majeur : il
en a les notes, mais c'est un Sim7.

La règle qui rend tout ça utile : le **type** d'un accord trahit son degré. Un
maj7 ne peut être que `I` ou `IV`, un m7 que `ii`, `iii` ou `vi`, un 7 que `V`,
un m7♭5 que `vii`. Les autres types (sus, augmenté, sixte, diminué 7) ne sortent
d'aucune gamme majeure — la recherche revient vide, et c'est la bonne réponse.

### Le cercle — `components/CircleOfFifths.tsx`

Trois anneaux (majeurs, mineurs relatifs, diminués). La roue pivote par le
chemin le plus court, les libellés se dévissent d'autant pour rester lisibles.

Un cran qui entre dans la tonalité en épouse l'orthographe : en Fa♯ majeur, la
dominante s'écrit **Do♯** et non Ré♭. Sans ça, la roue contredirait la gamme
affichée juste en dessous.

### Les instruments — `lib/instruments.ts`

Sept instruments, en quatre familles. Aucun doigté n'est inventé :

- **Ukulélé** — sol aigu, sol grave, baryton. Les deux premiers partagent les
  mêmes doigtés (seule la hauteur de la corde de sol change). Le **baryton** est
  accordé exactement cinq demi-tons sous le sol grave, corde par corde : un
  doigté de ukulélé y donne donc le même accord une quarte plus bas. Pour y jouer
  un Do, on lit le doigté du Fa. Ce n'est pas une approximation — c'est la même
  main, sur un instrument transposé.
- **Guitare** — standard, et le **guitalélé**, accordé une quarte au-dessus, qui
  emprunte les doigtés de la guitare par le même mécanisme.
- **Piano** — il ne consulte aucune grille. Un accord au piano, ce sont ses
  notes : le clavier se déduit entièrement de la théorie, ce qui lui permet de
  dessiner les trente-neuf types sans la moindre donnée.
- **Saxophone alto** — il casse les deux hypothèses du modèle, et c'est tout
  l'intérêt. Il est **monophonique** : il ne peut pas plaquer un accord, donc on
  ne lui en dessine pas — on montre l'**arpège**, la suite des doigtés, et le son
  l'arpège aussi. Et il est **transpositeur** : un do écrit y sonne un mi♭. Chaque
  doigté porte donc ses deux hauteurs, « écrit » et « réel », séparément. Une app
  qui confond les deux est pire qu'inutile à un vent.

Mandoline, banjo et basse sont absents faute de données fiables. Les générer
donnerait des positions justes mais que personne ne joue — mieux vaut ne rien
montrer. Le **suraigu** du saxophone est absent pour la même raison : ses doigtés
changent d'un bec, d'une anche et d'un joueur à l'autre. La tessiture s'arrête au
fa♯6 écrit, et un test l'y tient.

### Les doigtés — `lib/chord-shapes.ts`

On a d'abord essayé de les *déduire* de l'accordage : énumérer les cases qui
donnent une note de l'accord, garder les combinaisons jouables, les classer. Ça
marchait, et un instrument nouveau n'aurait coûté qu'une ligne d'accordage —
mais ça sortait des positions justes que personne ne joue (un Do mineur en 0036
plutôt qu'en 0333). Un outil de référence doit montrer les formes que les
musiciens ont réellement sous les doigts.

Les doigtés viennent donc de [chords-db](https://github.com/tombatossals/chords-db)
(licence MIT) — **trente-neuf types d'accords**, trois positions chacun, indexés
par **hauteur** et non par nom : le Mi♯ de la sensible de Fa♯ majeur retombe ainsi
sur les formes de Fa, c'est la même note sous les doigts.

**Mais la base ment, parfois.** Son Si♭m7 de guitare joue un La m7 ; son Si m(add9)
de ukulélé est une copie du La m(add9). Un diagramme faux ressemble en tout point
à un diagramme juste — on ne peut pas le voir.

`npm run shapes` calcule donc, pour chaque doigté, les notes qu'il fait
réellement sonner, et **écarte tout ce qui joue une note étrangère à l'accord**.
Sur 2 800 doigtés, 29 ont été rejetés, et 4 accords se retrouvent sans aucun
doigté valide (l'app dit alors « pas de doigté connu »). Un accord manquant vaut
mieux qu'un accord faux.

### Les doigtés du saxophone — `lib/saxophone.ts`

Ils viennent de trois sources croisées (le *Woodwind Fingering Guide*, les
doigtés de Rémi Biet, la tablature de l'école A2M), qui s'accordent sur les
doigtés principaux. La table n'est saisie qu'**une fois** : le registre grave et
les clés de paume. Tout le medium en est *dérivé* par la règle d'octave — au
dessus du ré, c'est le doigté du dessous plus la clé d'octave —, ce qui supprime
la moitié des occasions de se tromper.

Le test qui compte suit la physique : sur la portion diatonique du grave, chaque
note plus aiguë emploie **exactement** les doigts de la précédente moins un. Une
faute de saisie ne peut pas passer au travers.

La transposition passe par l'**index de quinte**, jamais par les demi-tons : un
ré♭ réel s'écrit si♭ et non la♯. C'est la même mécanique que le reste de la
théorie, et c'est ce qui fait tomber juste les orthographes pénibles.

### Le son — `lib/audio.ts`

Aucune dépendance, aucun échantillon : une banque de sons donnerait un plus beau
timbre mais coûterait des mégaoctets, inacceptable pour une app qui doit
s'installer et tourner hors-ligne. Une `PeriodicWave` de douze partiels porte
donc tout le spectre dans **un seul** oscillateur par note — sinon six cordes en
réclameraient soixante-douze.

Tout sort par un bus commun et un limiteur : c'est le seul endroit d'où l'on
puisse tenir le niveau quand deux accords se chevauchent. Le volume par note
suit `1/√n` et non `1/n` — des voix indépendantes s'additionnent en *puissance*,
pas en amplitude, et un accord de six cordes doit rester aussi présent qu'une
note seule.

`playChord` choisit le voicing lui-même, parce que c'est lui qui fait qu'un
accord sonne *comme il se joue* : sur un manche, le vrai doigté, gratté corde
après corde ; au clavier, les notes plaquées ; sur un vent, l'arpège.

### Hors-ligne — `public/sw.js`

Un service worker écrit à la main, sans dépendance. Les fichiers de
`/_next/static/` portent un hachage dans leur nom, donc le cache fait autorité ;
les navigations passent par le réseau d'abord et retombent sur le cache.

**Après un déploiement**, incrémente `CACHE` (`harmonia-v3` → `harmonia-v4`)
pour purger l'ancien cache des visiteurs.

## Les tests

`npm test` — Node lit le TypeScript nativement, rien à compiler.

La théorie : les douze gammes majeures n'utilisent chacune les sept lettres
qu'une fois, suivent le motif ton-ton-demi-ton, et donnent partout la même suite
de degrés `I ii iii IV V vi vii°`.

Les doigtés : les formes d'usage tombent juste (Do au ukulélé = 0003, Fa = 2010,
Do à la guitare = x32010), les douze fondamentales sont couvertes pour chaque
type — ce filet a déjà rattrapé un jeu de données où la guitare nommait ses
altérations `Fsharp` là où le ukulélé écrivait `Gb`, laissant deux fondamentales
sur douze sans le moindre accord.

Les accords : chaque note porte une lettre différente, et chaque type a autant
de lettres que de notes — ce dernier test a rattrapé un accord de sixte défini à
trois sons, sans sa quinte, dont la quatrième note sortait en « la double
dièse ». `diatonicChords` (qui orthographie par l'armure) et `chordNotes` (qui
orthographie par les lettres) doivent toujours aboutir au même endroit.

## Mise en production et mesure d'audience

`next build` produit un `out/` statique : n'importe quel hébergeur le sert tel
quel. Sur **Vercel**, il suffit d'importer le dépôt — chaque push redéploie.

La mesure passe par **Umami**, auto-hébergé : pas de cookie, pas d'identifiant
persistant, pas de traçage d'un site à l'autre. C'est ce qui dispense de bandeau
de consentement — Google Analytics, lui, l'impose, et la CNIL a déjà sanctionné
son usage en France.

**Sans les deux variables d'environnement, rien n'est chargé et aucune requête
n'est envoyée.** L'app tourne en local et en test sans rien mesurer.

| Variable | Exemple |
|---|---|
| `NEXT_PUBLIC_UMAMI_SRC` | `https://mon-umami.vercel.app/script.js` |
| `NEXT_PUBLIC_UMAMI_ID` | l'identifiant du site, donné par Umami |

### Ce qui est mesuré

L'app n'a **qu'une seule page**. Un compteur de pages vues dirait donc « une
visite » et rien de plus. Chaque vue est donc déclarée comme une page à part
entière (`/circle`, `/scale`, `/instrument`, `/chord`, `/create`) : c'est ce qui
donne l'enchaînement des vues et le **temps passé sur chacune**.

- `session` — `standalone` ou `browser` : l'app est-elle lancée depuis l'icône
  installée, ou depuis le navigateur ? C'est la mesure qui dit si la PWA sert
  vraiment une fois installée.
- `instrument` — le passage d'un instrument à l'autre.
- `son` — `coupe` ou `actif` : le son sert-il, ou l'éteint-on aussitôt ?
- `accordeur` — son ouverture, et le sort de la demande de micro
  (`accepte`, `refuse`, `indisponible`, `non-securise`).
- `creer` — le geste posé dans l'atelier : `accord`, `ligne`, `nouvelle`,
  `supprimer`, `vider`.
- `pwa` — `proposable`, `cliquee`, `acceptee`, `refusee`, `installee`. On
  intercepte la bannière du navigateur pour la proposer nous-mêmes : c'est la
  seule façon de savoir si l'installation est **acceptée ou refusée** — le
  navigateur ne le dit pas quand il s'en charge seul. `installee` reste écouté
  à part, car l'installation peut aussi passer par son menu.

Les sources de trafic, les pays et les appareils viennent d'Umami sans rien
faire.

## La suite

Transposer une grille quand on change de tonalité (aujourd'hui les accords
restent en place et ce qui sort de la tonalité est signalé — honnête, mais on
voudra le bouton). Les notes tenues dans la mélodie : une case y vaut une note,
et la durée ne se règle que par la subdivision. L'accordeur au micro pour les
vents, qui réclame une cible chromatique au lieu de la corde la plus proche. Le
reste de la famille des saxophones, qui ne coûterait que trois lignes — le
doigté est le même, seule la transposition change.
