---
name: kawai-preset
description: Crée ou modifie un preset de réglage pour le piano numérique Kawai CA99 (son, Virtual Technician, réverbération) à partir d'une description en langage courant, par exemple « un piano feutré pour jouer tard le soir » ou « un toucher plus lourd pour travailler ». Utiliser dès qu'on demande un preset, un réglage, un son ou une ambiance pour le piano, ou qu'on veut ajuster un preset existant.
---

# Créer un preset pour le Kawai CA99

Un preset est un fichier JSON dans `presets/`. L'interface de réglage (http://localhost:8000/, servie par `node server.js`) relit ce dossier toutes les 3 secondes : le preset apparaît sous « Mes presets » sans recharger la page. Un clic dessus l'envoie au piano.

## Étapes

1. Comprendre l'intention musicale : répertoire, lieu, heure, sensation au clavier, ce qui gêne dans le son actuel. Si la demande est vague, choisir une interprétation raisonnable et la dire, au lieu de poser des questions.
2. Choisir les valeurs avec `reference.md`, qui donne l'effet musical de chaque paramètre et des repères tirés des presets d'usine Kawai.
3. Pour les noms exacts et les plages, lancer `node tools/preset.mjs params`. Ne jamais inventer une valeur.
4. Écrire `presets/<nom-en-kebab-case>.json`, au format ci-dessous.
5. Valider avec `node tools/preset.mjs validate presets/<fichier>.json`, et corriger jusqu'à obtenir ✓.
6. Répondre en quelques lignes : le nom du preset, les 3 à 5 choix qui comptent et pourquoi, et rappeler de cliquer dessus dans l'interface. Ne pas recopier le JSON en entier.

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
    "Voicing": "Mellow1",
    "TopboardSimulation": "Open1",
    "FallbackNoise": 2,
    "Temperament": { "type": "Equal", "key": "C" }
  },
  "reverb": { "on": true, "type": "Lounge", "depth": 40 }
}
```

- Les valeurs sont celles qu'affiche l'écran du piano : niveaux de 0 (Off) à 10, Minimum Touch de 1 à 20, et les noms anglais des options (`Light2`, `Mellow1`, `Open3`…).
- **Un preset est complet** : `sound`, `reverb` et, dans `vt`, tous les paramètres qui s'appliquent au son choisi, dans l'ordre de `node tools/preset.mjs params`. Ceux qu'on ne change pas gardent leur valeur d'usine (preset « Réglage d'usine » de `data/kawai-vt-presets.json`). Le fichier se suffit ainsi à lui-même quand on le partage (gist, export) ou qu'on l'envoie avec `tools/preset.mjs sysex`. Dans la réponse, citer seulement les valeurs qui s'écartent de l'usine.
- Avec `"sound": "SK-EX Rendering"`, les résonances (DamperResonance, StringResonance, UndampedStringResonance, CabinetResonance) n'existent pas. On utilise à la place `RenderingCharacter` et `ResonanceDepth`, qui n'existent que sur ce son. Le validateur le signale.
- Sans `reverb`, le preset garde la réverbération par défaut du son choisi.
- `system` (facultatif) regroupe les réglages du piano entier : WallEQ, ToneControl, Brilliance, EqualizeMasterVolume, SpeakerVolume, SHSMode, PhonesType, PhonesVolume. Contrairement à `vt`, **un réglage absent de `system` n'est pas modifié**. Ne les mettre que si la demande porte sur la pièce, le volume ou le casque (« pour jouer au casque la nuit », « le piano est contre un mur en placo »). Exemple : `"system": { "SHSMode": "Normal", "EqualizeMasterVolume": "Type 3" }`.

## Ce qu'il ne faut pas faire

- Ne pas modifier `web/kawai-ca99.js` pour faire passer un preset : les encodages ont été vérifiés sur le piano.
- Ne pas écraser un preset créé par l'utilisateur (`"author": "moi"`) sans qu'il le demande. Créer plutôt une variante sous un autre nom.
