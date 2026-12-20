# Réglage du Kawai CA99

Pilotage du Kawai CA99 en USB depuis Chrome (Web MIDI) : son, Virtual Technician, réverbération, réglages de la pièce et du casque, et presets.

```sh
node server.js   # puis ouvrir http://localhost:8000/ dans Chrome
```

- `/` : interface de réglage. `/lab` : journal MIDI brut (Kawai MIDI Lab).
- `presets/` : presets au format `kawai-ca99-preset/1`, relus toutes les 3 s par l'interface.
- Partage : « Exporter le réglage actuel » télécharge le réglage en JSON et le copie dans le presse-papiers. « Importer » accepte l'adresse d'un gist (`https://gist.github.com/…`), d'un fichier JSON en ligne, du JSON collé ou un fichier local.
- `node tools/preset.mjs params | complete <f> | validate <f> | sysex <f>` : liste des paramètres, preset complété avec les valeurs d'usine, vérification, SysEx. C'est un raccourci vers `.claude/skills/kawai-preset/scripts/preset.mjs`.
- `.claude/skills/kawai-preset/` : skill Claude pour créer des presets à partir d'une description. Le site le propose en téléchargement (`kawai-preset-skill.zip`, construit par `tools/build-static.mjs`, autonome : il contient l'outil et le module d'encodage). Sur claude.ai, l'importer dans les paramètres, rubrique Skills ; pour Claude Code, le décompresser dans `~/.claude/skills/`.

## Enregistreur

La barre en bas de la page enregistre ce qui est joué sur le piano et peut le faire rejouer par celui-ci.

- « Enregistrer », puis jouer : le chrono part à la première note, et les pédales déjà enfoncées sont reprises. « Arrêter » garde la prise.
- Format : **fichier MIDI standard** (`.mid`, format 0, 960 ticks par noire, tempo conventionnel de 120 à la noire). On y trouve les notes avec leur vélocité, les pédales (forte, douce, tonale) et le son choisi, aux temps exacts du jeu, sans quantification. La mise en mesure se fera à l'étape de lissage.
- Les prises sont gardées dans le navigateur (IndexedDB). Avec `node server.js`, chaque prise est aussi copiée dans `enregistrements/<date>.mid` (ignoré par git), pour la retravailler hors de la page.
- « Enregistrements » : écouter une prise sur le piano, la renommer, la télécharger en `.mid`, la supprimer. « Ouvrir un fichier MIDI… » importe un `.mid` venu d'ailleurs (format 0 ou 1) pour le faire jouer par le piano. Toutes les pistes passent alors sur le canal 1 ; la batterie General MIDI (canal 10) est écartée.
- Code : `web/platine.js` (composant) et `web/midi-fichier.js` (lecture et écriture des fichiers MIDI, utilisable aussi depuis Node).

## Version statique (GitHub Pages)

`node tools/build-static.mjs` construit dans `dist/` une version de l'interface qui fonctionne sans `server.js` : les presets de `presets/` et ceux de Kawai y sont figés dans `presets.json`. Les presets enregistrés depuis la page vont dans le stockage local du navigateur ; on les partage avec « Exporter ». Le workflow `.github/workflows/pages.yml` la publie à chaque push sur `main` (à activer une fois : Settings > Pages > Source : « GitHub Actions »).

Lien de partage : `https://<utilisateur>.github.io/<dépôt>/?preset=<adresse d'un gist>` ouvre la page avec ce preset chargé. Un gist peut contenir plusieurs presets (un par fichier `.json`, ou un fichier qui contient une liste) : la page les propose au choix, et `…#file-<nom>-json` désigne directement l'un d'eux. Il n'est envoyé au piano qu'avec « Appliquer au piano ».

Web MIDI exige Chrome (ou Edge) et une page en HTTPS, ce que GitHub Pages fournit. Le navigateur demande l'autorisation MIDI et SysEx à la première connexion.

## Protocole (relevé dans l'application PianoRemote 1.1.12, vérifié sur le piano)

- Réglage : `F0 40 7F 10 08 02 v1 v2 partie données F7`. Partie `00` = Main1, `7F` = System (piano entier).
- Le Virtual Technician n'est accepté qu'après `F0 40 7F 7E 08 02 01 01 F7` (Sync). Le piano répond par `F0 40 7F 7E 04 1E …` et accuse réception de chaque réglage par `F0 40 7F 07 04 1E v1 v2 partie F7`.
- `F0 40 7F 7E 08 02 01 00 F7` (Async) rend la main au piano ; les réglages sont conservés.
- Encodages : `web/kawai-ca99.js`.

## Licence et marques

Le code de ce dépôt est sous licence MIT (voir `LICENSE`). Les polices de `web/fonts/` (Bricolage Grotesque, Spectral) sont sous licence SIL Open Font License 1.1 (`web/fonts/OFL-*.txt`).

Projet indépendant, non affilié à Kawai ni approuvé par Kawai. Kawai, Shigeru Kawai, CA99 et Virtual Technician sont des marques de Kawai Musical Instruments Mfg. Co., Ltd. Les encodages du protocole MIDI ont été relevés à des fins d'interopérabilité, pour piloter un piano dont on est propriétaire.
