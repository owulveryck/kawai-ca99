# Réglage du Kawai CA99

Pilotage du Kawai CA99 en USB (Web MIDI) ou par Bluetooth (Web Bluetooth) depuis Chrome : son, Virtual Technician, réverbération, réglages de la pièce et du casque, et presets.

```sh
node server.js   # puis ouvrir http://localhost:8000/ dans Chrome
```

- `/` : interface de réglage. `/lab` : journal MIDI brut (Kawai MIDI Lab).
- `presets/` : presets au format `kawai-ca99-preset/1`, relus toutes les 3 s par l'interface.
- Partage : « Exporter le réglage actuel » télécharge le réglage en JSON et le copie dans le presse-papiers. « Importer » accepte l'adresse d'un gist (`https://gist.github.com/…`), d'un fichier JSON en ligne, du JSON collé ou un fichier local.
- `node tools/preset.mjs params | complete <f> | validate <f> | sysex <f>` : liste des paramètres, preset complété avec les valeurs d'usine, vérification, SysEx. C'est un raccourci vers `.claude/skills/kawai-preset/scripts/preset.mjs`.
- `.claude/skills/kawai-preset/` : skill Claude pour créer des presets à partir d'une description. Le site le propose en téléchargement (`kawai-preset-skill.zip`, construit par `tools/build-static.mjs`, autonome : il contient l'outil et le module d'encodage). Sur claude.ai, l'importer dans les paramètres, rubrique Skills ; pour Claude Code, le décompresser dans `~/.claude/skills/`.

## Enregistreur

L'espace Studio enregistre ce qui est joué sur le piano et peut le faire rejouer par celui-ci. Sur un téléphone, les deux espaces sont dans la barre du bas, et « Mes prises » s'ouvre par le bouton à la note de musique.

- « Enregistrer », puis jouer : le chrono part à la première note, et les pédales déjà enfoncées sont reprises. « Arrêter » garde la prise.
- Format : **fichier MIDI standard** (`.mid`, format 0, 960 ticks par noire, tempo conventionnel de 120 à la noire). On y trouve les notes avec leur vélocité, les pédales (forte, douce, tonale) et le son choisi, aux temps exacts du jeu, sans quantification. La mise en mesure se fera à l'étape de lissage.
- Les prises sont gardées dans le navigateur (IndexedDB). Avec `node server.js`, chaque prise est aussi copiée dans `enregistrements/<date>.mid` (ignoré par git), pour la retravailler hors de la page.
- « Mes prises » : choisir une prise, puis la faire jouer par le piano (en pause, ou depuis un point du curseur), la renommer, la télécharger en `.mid`, la supprimer. « Ouvrir un fichier MIDI… » importe un `.mid` venu d'ailleurs (format 0 ou 1) pour le faire jouer par le piano. Toutes les pistes passent alors sur le canal 1 ; la batterie General MIDI (canal 10) est écartée.
- Code : `web/enregistreur.js` (enregistrement, lecture, stockage), `web/studio.js` (la vue : prises, notes au-dessus du clavier, commandes), `web/partition.js` (la vue Partition) et `web/midi-fichier.js` (lecture et écriture des fichiers MIDI, chiffrages et tempos compris ; utilisable aussi depuis Node).

## Bluetooth

Le choix « Bluetooth », dans le panneau du piano (bouton en haut à droite), relie le CA99 sans câble : réglages, enregistrement et lecture passent alors par là, et le câble éventuel est ignoré. Une fois relié, le bouton passe au vert et indique « Déconnecter » : un second clic délie, en Bluetooth comme en USB. Après cela, un réglage changé ici ne relie pas le piano de lui-même ; « Envoyer au piano », l'écoute ou l'enregistrement le font. Si la liaison tombe, elle reprend au prochain réglage, sans refaire le choix du piano ; après un rechargement de la page, il faut le refaire.

- Chrome ou Edge, sur ChromeOS, Windows, macOS et Android, en HTTPS ou sur localhost. Firefox et Safari (donc l'iPhone et l'iPad) n'ont pas Web Bluetooth : le bouton n'y paraît pas. Sans aucune liaison possible, le panneau l'explique ; sur iPhone et iPad, il propose Bluefy, un navigateur qui ajoute Web Bluetooth (non essayé avec le CA99).
- Si le piano n'apparaît pas dans la liste, fermer l'application Kawai sur les autres appareils et vérifier que le MIDI Bluetooth est activé dans les réglages du piano.
- `web/midi-bluetooth.js` code et décode les paquets BLE-MIDI, date les notes avec l'horloge du piano (pour que la latence variable du Bluetooth ne déforme pas une prise) et offre la même interface que la sortie Web MIDI.

## Partition

La vue « Partition » du Studio transforme la prise choisie en partition, montrée aussitôt et téléchargeable en LilyPond (`.ly`) ou en MEI (`.mei`, que lisent aussi MuseScore et Sibelius). Le traitement se fait dans la page : `web/lissage.js`, puis `web/gravure.js` (mise en page commune), puis `web/lilypond.js` ou `web/mei.js`.

1. **Nettoyage** : les notes muettes (vélocité infime, touche effleurée) et les accrocs trop brefs sont écartés.
2. **Accords** : des attaques séparées de quelques dizaines de millisecondes forment un seul accord.
3. **Pulsation et mesure** : le tatum (souvent la croche) est suivi au fil du morceau, en même temps que la place dans la mesure, par programmation dynamique. Les accents (accords, basses graves, notes longues ou appuyées) attirent les barres de mesure, si bien qu'un ralenti n'ajoute pas de temps. En automatique, le module choisit entre 4/4, 3/4 et 6/8 et peut changer de mesure en cours de morceau. On peut aussi imposer une mesure (`3/4`), ou la suite des mesures dans l'ordre (`3/4 4/4`) : le module ne cherche alors que l'endroit du changement.
4. **Attaques** : elles sont placées sur la grille du tatum, divisée en 1, 2, 3 (triolets) ou 4.
5. **Mains, voix et durées** : les mains sont partagées dynamiquement. Une note tenue pendant que la main joue autre chose forme une seconde voix, et une main gauche libre reprend les accords tenus. Une note qui s'arrête un peu avant la suivante, ou qui déborde dessus, s'y raccorde : pas de croche en trop ni de soupir parasite.
6. **Écriture** : armure, sensible du mineur, durées coupées aux barres et aux temps puis liées, triolets, clés et 8va selon le registre. Pour le MEI s'y ajoutent les altérations accidentelles, mesure par mesure, et les ligatures par temps.

Deux moteurs de gravure :

- **Verovio**, partout, GitHub Pages compris. C'est un graveur compilé en WebAssembly (LGPL-3.0) qui grave le MEI dans la page, en une fraction de seconde. Il n'est chargé (~8 Mo) qu'à la première partition. « Imprimer / PDF » regrave la partition en pages A4 et ouvre l'impression du navigateur : « Enregistrer au format PDF » en fait un PDF, sans serveur. `node tools/verovio.mjs` le récupère dans `vendor/` (paquet npm à version figée, empreinte vérifiée) ; `server.js` le fait au premier usage, et `tools/build-static.mjs` le copie dans `dist/`.
- **LilyPond**, avec `node server.js` et LilyPond installé (`sudo apt install lilypond`) : gravure plus soignée, plus lente (quelques secondes), et son propre PDF (bouton « PDF » quand LilyPond est choisi). Le serveur refait le `.ly` à partir de la prise et n'accepte jamais de `.ly` venu du navigateur, car LilyPond exécute le code Scheme qu'un `.ly` peut contenir.

LilyPond lui-même n'existe pas en WebAssembly, en dehors d'essais qui émulent tout un système Linux dans la page.

En ligne de commande :

```sh
node tools/partition.mjs prise.mid --mesure "3/4 4/4" --pdf    # options : --mei, --tonalite "des majeur", --tatum 8, --hesitation 2, --partage 60
node tools/verifier.mjs morceau.midi                            # justesse du lissage sur un MIDI produit par LilyPond
```

`tools/verifier.mjs` prend un MIDI dont on connaît la partition, celui que LilyPond produit avec son bloc `\midi`, qui porte les chiffrages et les tempos. Il compare les barres et les notes retrouvées à partir des seuls temps de jeu avec les vraies. Sur *Merry Christmas Mr. Lawrence* (2040 notes, 3/4 puis 4/4) : 100 % des barres retrouvées, 97,7 % justes ; 88,8 % des attaques et 86,8 % des durées exactes.

Limites : sans métronome, une hésitation (un temps qui s'étire bien au-delà du tempo) peut décaler les barres qui suivent. L'option « Tolérer les hésitations » aide sur une prise hésitante, avec une mesure imposée. Une syncope qui anticipe le temps fort peut attirer la barre à elle.

## Suivi de partition

Une partition en plein écran qui avance d'elle-même pendant le jeu : Studio > « Mes partitions ». Trois façons d'en créer une :

- **un fichier MIDI** : « Ouvrir une partition… ». La page le met en partition elle-même (lissage, puis Verovio : `web/partition-midi.js`), sans LilyPond ni serveur ;
- **une prise** : vue « Partition », régler la mesure et la tonalité au besoin, puis « Suivre en jouant » ;
- **LilyPond** : avec `node server.js`, déposer le `.ly` (ou un lien vers lui) dans `partitions/`. Il apparaît dans la liste ; un clic le prépare et l'ouvre, et le prépare à nouveau s'il a changé.

Elle reste dans le navigateur (IndexedDB), sans serveur.

L'écran montre autant de lignes qu'il en tient. Quand on entame la dernière, celles du haut laissent place à la suite. La mesure jouée est surlignée, plus pâle quand le suivi doute. Un clic sur une mesure, ou les flèches du clavier, replacent le suivi. « Gauche » et « Droite » ne suivent qu'une main. « Enregistrer » enregistre le jeu pendant que la partition avance. « Plus… » permet de suivre une prise déjà enregistrée, en silence. Code : `web/lecteur.js`.

**Corrections** (interrupteur dans la barre) : ce qui est joué à côté se marque sur la partition. Le noir est juste.

| Marque | Sens |
|---|---|
| tête rouge, avec son nom | note jouée à la place, ou en trop, à sa vraie hauteur |
| cercle rouge pointillé | note écrite, non jouée |
| flèche bleue vers la gauche | trop tôt |
| flèche orange vers la droite | trop tard |

Toucher une marque l'explique en une phrase. Après un silence, le bandeau propose les mesures à reprendre ; rejouer un passage remplace ses marques. Le rythme se compare au tempo du moment, donné par les notes voisines : ralentir n'est pas une faute. La tolérance se règle dans « Plus… ». Les petites notes et les trémolos ne sont pas jugés sur le rythme. Code : `web/justesse.js` (jugement, sans DOM), `web/corrections.js` (affichage), `web/tetes.js` (place des notes sur la gravure).

```sh
node tools/eprouver-justesse.mjs partitions/morceau.partition.json             # fautes simulées, connues d'avance
node tools/eprouver-justesse.mjs partitions/morceau.partition.json prise.mid   # ce qui est signalé dans une vraie prise
```

`web/suivi.js` cherche, à chaque note jouée, l'endroit le plus plausible d'un morceau connu d'avance (Viterbi en ligne sur les accords de la partition). Fausses notes, oublis, notes en trop et arrêts coûtent un peu sans rien bloquer, et un saut se rattrape en quelques notes. Il donne aussi la mesure à afficher, qui ne recule ou ne saute que si le suivi est sûr. Pour travailler une main, ne lui passer que les notes de sa portée.

```sh
node tools/eprouver-suivi.mjs morceau.midi              # jeux simulés, avec défauts, dont on connaît la vraie position
node tools/eprouver-suivi.mjs morceau.midi prise.mid    # parcours d'une vraie prise
```

Limite : entre deux passages identiques, rien ne permet de trancher après un saut tant que la suite ne diffère pas.

### Préparer une partition LilyPond

Mode d'emploi, avec un exemple : [`docs/partitions-lilypond.md`](docs/partitions-lilypond.md).

`tools/preparer.mjs` fait la gravure une fois, sur l'ordinateur, car LilyPond ne tourne pas dans la page. Le fichier produit contient un SVG par système, la place de chaque mesure et de chaque note, et les notes du MIDI. `partitions/` est ignoré par git et n'est jamais publié.

## Version statique (GitHub Pages)

`node tools/build-static.mjs` construit dans `dist/` une version de l'interface qui fonctionne sans `server.js` : les presets de `presets/` et ceux de Kawai y sont figés dans `presets.json`. La partition y est gravée par Verovio, que la construction télécharge (accès au registre npm nécessaire). Les presets enregistrés depuis la page vont dans le stockage local du navigateur ; on les partage avec « Exporter ». Le workflow `.github/workflows/pages.yml` la publie à chaque push sur `main` (à activer une fois : Settings > Pages > Source : « GitHub Actions »).

Lien de partage : `https://<utilisateur>.github.io/<dépôt>/?preset=<adresse d'un gist>` ouvre la page avec ce preset chargé. Un gist peut contenir plusieurs presets (un par fichier `.json`, ou un fichier qui contient une liste) : la page les propose au choix, et `…#file-<nom>-json` désigne directement l'un d'eux. Il n'est envoyé au piano qu'avec « Envoyer au piano ».

Web MIDI exige Chrome (ou Edge) et une page en HTTPS, ce que GitHub Pages fournit. Le navigateur demande l'autorisation MIDI et SysEx à la première connexion.

## Protocole (relevé dans l'application PianoRemote 1.1.12, vérifié sur le piano)

- Réglage : `F0 40 7F 10 08 02 v1 v2 partie données F7`. Partie `00` = Main1, `7F` = System (piano entier).
- Le Virtual Technician n'est accepté qu'après `F0 40 7F 7E 08 02 01 01 F7` (Sync). Le piano répond par `F0 40 7F 7E 04 1E …` et accuse réception de chaque réglage par `F0 40 7F 07 04 1E v1 v2 partie F7`.
- `F0 40 7F 7E 08 02 01 00 F7` (Async) rend la main au piano ; les réglages sont conservés.
- Encodages : `web/kawai-ca99.js`.
- Page : `web/index.html` (structure, espaces Réglages et Studio, envoi), `web/style.css`, `web/reglages.js` (pages de réglages et leurs contrôles), `web/presets.js` (liste, enregistrement, import, export), `web/etat.js` (valeurs affichées et écarts au réglage d'usine), `web/planches.js` (dessins qui suivent les réglages), `web/piano.js` (liaison USB ou Bluetooth, envoi et lecture), `web/outils.js`. Un nouveau fichier doit être ajouté à `STATIC` dans `server.js` et à `MODULES` dans `tools/build-static.mjs`.

## Licence et marques

Le code de ce dépôt est sous licence MIT (voir `LICENSE`). Les polices de `web/fonts/` (Inter) sont sous licence SIL Open Font License 1.1 (`web/fonts/OFL-*.txt`).

Projet indépendant, non affilié à Kawai ni approuvé par Kawai. Kawai, Shigeru Kawai, CA99 et Virtual Technician sont des marques de Kawai Musical Instruments Mfg. Co., Ltd. Les encodages du protocole MIDI ont été relevés à des fins d'interopérabilité, pour piloter un piano dont on est propriétaire.
