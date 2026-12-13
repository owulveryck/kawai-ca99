# Réglage du Kawai CA99

Pilotage du Kawai CA99 en USB depuis Chrome (Web MIDI) : son, Virtual Technician, réverbération, réglages de la pièce et du casque, et presets.

```sh
node server.js   # puis ouvrir http://localhost:8000/ dans Chrome
```

- `/` : interface de réglage. `/lab` : journal MIDI brut (Kawai MIDI Lab).
- `presets/` : presets au format `kawai-ca99-preset/1`, relus toutes les 3 s par l'interface.
- `node tools/preset.mjs params | validate <f> | sysex <f>` : liste, vérification et SysEx d'un preset.
- `.claude/skills/kawai-preset/` : skill Claude Code pour créer des presets à partir d'une description.

## Protocole (relevé dans l'application PianoRemote 1.1.12, vérifié sur le piano)

- Réglage : `F0 40 7F 10 08 02 v1 v2 partie données F7`. Partie `00` = Main1, `7F` = System (piano entier).
- Le Virtual Technician n'est accepté qu'après `F0 40 7F 7E 08 02 01 01 F7` (Sync). Le piano répond par `F0 40 7F 7E 04 1E …` et accuse réception de chaque réglage par `F0 40 7F 07 04 1E v1 v2 partie F7`.
- `F0 40 7F 7E 08 02 01 00 F7` (Async) rend la main au piano ; les réglages sont conservés.
- Encodages : `web/kawai-ca99.js`.

## Régénérer les données

`tools/KwmDecrypt.java` déchiffre `assets/appUI.xxx` de l'APK (`java tools/KwmDecrypt.java <dossier assets> appUI.kwm`, contrôle MD5 inclus). L'archive obtenue contient `lib/kawaipianojs/json/sysex.json`, `vt.json`, etc.
