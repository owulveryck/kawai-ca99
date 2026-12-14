---
name: kawai-preset
description: Crée ou modifie un preset de réglage pour le piano numérique Kawai CA99 (son, Virtual Technician, réverbération) à partir d'une description en langage courant, par exemple « un piano feutré pour jouer tard le soir » ou « un toucher plus lourd pour travailler ». Utiliser dès qu'on demande un preset, un réglage, un son ou une ambiance pour le piano, ou qu'on veut ajuster un preset existant.
---

# Créer un preset pour le Kawai CA99

Un preset est un fichier JSON au format `kawai-ca99-preset/1`. On l'applique au piano avec l'interface de réglage Web MIDI : https://owulveryck.github.io/kawai-ca99/ (dans Chrome ou Edge, piano relié en USB), ou sa version locale `node server.js` si l'on travaille dans le dépôt kawai-ca99.

## Où écrire le preset

- **Dans le dépôt kawai-ca99** (il y a un dossier `presets/` et un fichier `server.js`) : écrire `presets/<nom-en-kebab-case>.json`. L'interface locale (http://localhost:8000/) relit ce dossier toutes les 3 secondes : le preset apparaît sous « Mes presets », et un clic l'envoie au piano.
- **Ailleurs** : écrire `<nom-en-kebab-case>.json` dans le dossier de travail (ou le dossier de sortie prévu pour les fichiers) et le donner à l'utilisateur. Il l'ouvre sur le site avec « Importer » > « Ouvrir un fichier… », ou le colle dans un gist sur gist.github.com et colle le lien du gist dans « Importer ». Le lien `https://owulveryck.github.io/kawai-ca99/?preset=<lien du gist>` ouvre directement le site avec ce preset.

## L'outil

`scripts/preset.mjs`, dans le dossier de ce skill, avec Node.js 18 ou plus. Dans le dépôt, `node tools/preset.mjs` est un raccourci vers le même outil.

- `node <skill>/scripts/preset.mjs params` : noms exacts, valeurs possibles et valeur d'usine de chaque paramètre.
- `node <skill>/scripts/preset.mjs complete <fichier>` : ajoute au preset tous les paramètres absents, à leur valeur d'usine, et la réverbération par défaut du son si elle manque.
- `node <skill>/scripts/preset.mjs validate <fichier>` : vérifie le preset.

Sans Node.js, suivre `reference.md` et le format ci-dessous, en écrivant soi-même tous les paramètres.

## Étapes

1. Comprendre l'intention musicale : répertoire, lieu, heure, sensation au clavier, ce qui gêne dans le son actuel. Si la demande est vague, choisir une interprétation raisonnable et la dire, au lieu de poser des questions.
2. Choisir les valeurs avec `reference.md`, qui donne l'effet musical de chaque paramètre et des repères tirés des presets d'usine Kawai.
3. Pour les noms exacts et les plages, lancer `params`. Ne jamais inventer une valeur.
4. Écrire le fichier avec les valeurs choisies, puis lancer `complete` pour qu'il contienne tous les paramètres.
5. Lancer `validate` et corriger jusqu'à obtenir ✓.
6. Répondre en quelques lignes : le nom du preset et les 3 à 5 choix qui s'écartent de l'usine, avec leur raison. Ne pas recopier le JSON en entier.
7. Terminer en proposant les deux façons de récupérer le preset, puis expliquer comment l'utiliser sur le site (voir « Livrer le preset »).

## Livrer le preset

Dans le dépôt kawai-ca99 avec l'interface locale lancée, le preset est déjà sous « Mes presets » : il suffit de le dire. Sinon, proposer :

- **Un fichier JSON** : le fichier écrit à l'étape 4, à télécharger ou à garder.
- **Un gist sur gist.github.com**, pratique pour partager le réglage ou l'ouvrir sur un autre ordinateur. Si l'outil `gh` est disponible et connecté (`gh auth status`), proposer de le créer et ne le faire qu'avec l'accord de l'utilisateur : `gh gist create <fichier>.json -d "Kawai CA99 – <nom du preset>"` (secret par défaut : seuls ceux qui ont le lien le voient ; `--public` pour le rendre visible sur le profil). Sinon, expliquer : aller sur gist.github.com, nommer le fichier `<nom>.json`, coller le JSON, cliquer sur « Create secret gist », puis copier l'adresse de la page. Un gist peut contenir plusieurs presets, un par fichier `.json`.

Puis expliquer l'utilisation sur le site, en peu de mots :

1. Ouvrir https://owulveryck.github.io/kawai-ca99/ dans Chrome ou Edge (Web MIDI ne marche pas dans Firefox ni Safari), le piano relié à l'ordinateur en USB.
2. Cliquer sur « Connecter le piano » et autoriser l'accès MIDI et SysEx que le navigateur demande.
3. Dans « Partager » > « Importer » : coller l'adresse du gist, ou choisir le fichier avec « Ouvrir un fichier… ». Avec un gist, le lien direct `https://owulveryck.github.io/kawai-ca99/?preset=<adresse du gist>` fait la même chose en un clic.
4. Le preset s'affiche. Importé depuis « Importer », il part au piano si « Réglage en direct » est activé ; ouvert par le lien direct, ou si « Réglage en direct » est désactivé, cliquer sur « Appliquer au piano ».
5. « Enregistrer le preset » le garde dans le navigateur, sous « Mes presets ».

Pour modifier un preset existant, le lire, changer seulement ce qui est demandé, garder le nom de fichier et revalider.

## Format

```json
{
  "format": "kawai-ca99-preset/1",
  "name": "Nocturne feutré",
  "description": "Une phrase en français, du point de vue du pianiste.",
  "author": "claude",
  "sound": "SK-EX Warm",
  "vt": {
    "TouchCurve": "Light1",
    "MinimumTouch": 1,
    "Voicing": "Mellow1",
    "TopboardSimulation": "Open1",
    "…": "tous les autres paramètres de `params`, dans cet ordre",
    "FallbackNoise": 2,
    "Temperament": { "type": "Equal", "key": "C" }
  },
  "reverb": { "on": true, "type": "Lounge", "depth": 40 }
}
```

- Les valeurs sont celles qu'affiche l'écran du piano : niveaux de 0 (Off) à 10, Minimum Touch de 1 à 20, et les noms anglais des options (`Light2`, `Mellow1`, `Open3`…).
- **Un preset est complet** : `sound`, `reverb` et, dans `vt`, tous les paramètres qui s'appliquent au son choisi. Ceux qu'on ne change pas gardent leur valeur d'usine (`complete` s'en charge). Le fichier se suffit ainsi à lui-même quand on le partage. Dans la réponse, citer seulement les valeurs qui s'écartent de l'usine.
- Avec `"sound": "SK-EX Rendering"`, les résonances (DamperResonance, StringResonance, UndampedStringResonance, CabinetResonance) n'existent pas. On utilise à la place `RenderingCharacter` et `ResonanceDepth`, qui n'existent que sur ce son. Le validateur le signale.
- `system` (facultatif) regroupe les réglages du piano entier : WallEQ, ToneControl, Brilliance, EqualizeMasterVolume, SpeakerVolume, SHSMode, PhonesType, PhonesVolume. Contrairement à `vt`, **un réglage absent de `system` n'est pas modifié**. Ne les mettre que si la demande porte sur la pièce, le volume ou le casque (« pour jouer au casque la nuit », « le piano est contre un mur en placo »). Exemple : `"system": { "SHSMode": "Normal", "EqualizeMasterVolume": "Type 3" }`.

## Ce qu'il ne faut pas faire

- Ne pas modifier `kawai-ca99.js` pour faire passer un preset : les encodages ont été vérifiés sur le piano.
- Ne pas écraser un preset créé par l'utilisateur (`"author": "moi"`) sans qu'il le demande. Créer plutôt une variante sous un autre nom.
