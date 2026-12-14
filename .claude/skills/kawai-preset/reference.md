# Référence musicale : CA99

Sources : le manuel du CA99 (chapitre Virtual Technician) et les presets d'usine de l'application Kawai. Pour les noms exacts et les plages, la commande `params` de `scripts/preset.mjs` fait foi.

## Sons de piano

| Son | Caractère |
|---|---|
| SK-EX Rendering | Shigeru Kawai de concert modélisé, le plus réaliste. Pas de réglages de résonance séparés : on règle `RenderingCharacter` (Classic, Classic2, Romantic, Full, Jazz, Brilliant, Rich, Ballad, Vintage, Boogie) et `ResonanceDepth`. |
| SK-EX Concert | Shigeru Kawai de concert, clair, basses riches. Le choix par défaut pour le classique. |
| SK-EX Jazz Clean | Même piano, plus net et direct, pour le jazz. |
| SK-EX Warm | Même piano, plus chaud et rond. |
| EX Concert, EX Warm, EX Standard | Grand de concert Kawai EX, d'un caractère un peu différent du Shigeru. |
| EX Pop Grand, EX Pop Piano | Brillant, qui passe bien dans un mix pop. |
| EX New Age | Doux, avec une attaque adoucie. |
| EX Modern | Brillant et moderne. |
| SK-5 Classical, SK-5 Jazz Old School, SK-5 Pop | Shigeru Kawai demi-queue : plus intime qu'un grand de concert. |
| Upright Classical | Piano droit. |
| Upright Boogie, Upright Honky Tonk | Piano droit de bar, désaccordé pour le Honky Tonk. |

Le Shigeru Kawai (SK-EX, SK-5) est le haut de gamme de Kawai, fabriqué au Japon. C'est la référence quand on demande un piano « japonais ».

## Paramètres du Virtual Technician

Les niveaux vont de 0 (Off) à 10, sauf mention contraire.

**Toucher**
- `TouchCurve` : Light4 (le plus léger) … Light1, Normal, Heavy1 … Heavy4 (le plus lourd), Off (volume constant, pour orgue ou clavecin). Léger : petites mains, toucher délicat, pièces douces, travail de la vélocité sans fatigue. Lourd : doigts puissants, travail de la force, éviter que le forte vienne trop facilement.
- `MinimumTouch` (1 à 20) : 1 = le moindre effleurement sonne, comme un grand de concert. Monter vers 5 à 10 pour imiter un petit piano ou un piano droit, ou pour éviter les notes fantômes.

**Timbre**
- `Voicing` : Normal ; Mellow1 et Mellow2 (doux, romantique, jeu nocturne) ; Dynamic (doux en piano, brillant en forte, donc très expressif) ; Bright1 et Bright2 (pop, moderne, ou pour percer dans un ensemble).
- `TopboardSimulation` : Open3 (grand ouvert, projection maximale), Open2, Open1, Closed2, Closed1 (le plus sombre et feutré). Fermer pour une pièce, un salon, le soir ; ouvrir pour une salle de concert.
- `DecayTime` (1 à 10) : extinction des notes tenues. Haut = grand de concert aux longues cordes ; bas = petit piano, son plus sec.
- `DCAReleaseTime` (1 à 10) : extinction après le relâchement de la touche. Haut = son qui traîne ; bas = détaché net.

**Résonances** (absentes sur SK-EX Rendering)
- `DamperResonance` : résonance de tout le piano quand la pédale forte est enfoncée. Haut = son large et romantique ; bas = clarté, pédale « propre ».
- `StringResonance` : résonance sympathique entre notes harmoniques. Donne de la richesse ; baisser pour un son plus sec ou pour le jazz.
- `UndampedStringResonance` : résonance des aigus sans étouffoirs, qui ajoute de la brillance et de l'air.
- `CabinetResonance` : vibration du meuble, pour un son plus « boisé » et vivant. Usine : 1.

**Bruits de mécanique**
- `DamperNoise` : bruit des étouffoirs quand on actionne la pédale.
- `KeyOffEffect` : petit bruit de l'étouffoir au relâchement, surtout dans les graves.
- `FallbackNoise` : retour de la mécanique. À baisser (1 à 2) pour les pièces très douces et le jeu au casque la nuit.
- `KeyAttackNoise` : choc des marteaux et des touches, qui marque l'attaque.
- `HammerDelay` : retard en pianissimo, comme une mécanique usée. Usine : 0. Monter un peu (2 à 4) pour le charme d'un vieux piano.
- Pour un son « studio », sans bruit : tout à 0, comme le preset Kawai Noiseless. Pour un réalisme d'instrument acoustique : laisser vers 5.

**Accord**
- `StretchTuning` : Off, Normal, Wide. Wide = accord étiré plus marqué, qui rend les aigus brillants comme sur un grand de concert.
- `Temperament` : `{ "type", "key" }`. Equal pour tout jouer. Pour la musique baroque : Werckmeister ou Kirnberger, avec `key` = la tonalité de la pièce. Pure Major et Pure Minor donnent des accords parfaitement justes, mais seulement dans la tonalité choisie. Meantone convient à la Renaissance et au premier baroque, avec des tierces pures ; Pythagorean donne des quintes pures et convient surtout aux mélodies. Les tonalités possibles sont C, C#, D, D#, E, F, F#, G, G#, A, A#, B.
- `KeyVolume` : Normal, High Damping (aigus atténués), Low Damping, High & Low Damping, Center Damping.

**Pédales**
- `HalfPedalAdjust` (1 à 10) : 1 = la pédale forte agit dès le début de sa course ; 7 = très tard, pour qui laisse le pied posé dessus. 8 à 10 : réservé à l'usage de la pédale comme contrôleur MIDI, à éviter.
- `SoftPedalDepth` (1 à 10) : intensité de l'una corda.

## Réverbération

`reverb.type` : Room (pièce), Lounge (salon), Small Hall (petite salle), Concert Hall (salle de concert), Live Hall (salle vivante), Cathedral (cathédrale). `depth` va de 0 à 127 : les sons d'usine sont à 38, ou à 50 pour les sons jazz. Rester entre 20 et 60 ; au-delà de 70, le son devient noyé. Pour un son intime ou pour enregistrer « sec » : `"on": false`, ou Room avec une faible profondeur.

## Pièce, volume et casque (clé `system`)

Ces réglages valent pour le piano entier et ne sont modifiés que s'ils figurent dans le preset.
- `WallEQ` : Off (piano loin d'un mur), Wall1 (dos à un mur lourd : brique, béton), Wall2 (mur léger : placo). Réglage lié à la pièce, presque jamais musical.
- `ToneControl` : Flat, Brilliance (avec `Brilliance` de -10 à +10), Bass Boost, Bass Cut, Mid Boost, Loudness (graves et aigus renforcés à faible volume, utile le soir), Bright, Mellow.
- `EqualizeMasterVolume` (équilibre à faible volume) : Off, Type 1 … Type 5. Réduit l'écart entre pp et ff pour jouer doucement sans perdre les pianissimos. Type 2 à 3 pour jouer le soir sur les haut-parleurs.
- `SpeakerVolume` : Normal ou Low, qui limite le volume maximal des haut-parleurs (enfants, voisins).
- `SHSMode` (son spatial au casque) : Off, Forward, Normal, Wide. Normal convient à la plupart des usages ; Wide donne une sensation de salle.
- `PhonesType` : Normal, Open, Semi-open, Closed, Inner-Ear, Canal, selon le casque. Ne pas deviner : le mettre seulement si l'utilisateur a précisé son casque.
- `PhonesVolume` : Normal ou High (casques à forte impédance).

## Presets d'usine Kawai, comme repères

| Preset | Toucher | Voicing | Couvercle | Decay | MinTouch | DampRes | StrRes | UndRes | Cab | DampN | KeyOff | Fallback | Hammer | HDelay | Stretch | KeyVol | Soft | HalfP |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Réglage d'usine | Normal | Normal | Open3 | 5 | 1 | 5 | 5 | 5 | 1 | 5 | 5 | 5 | 5 | 0 | Normal | Normal | 5 | 5 |
| Sans bruits | Normal | Normal | Open1 | 5 | 1 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 5 | 0 | Normal | Normal | 3 | 5 |
| Résonance profonde | Normal | Normal | Open2 | 6 | 1 | 10 | 10 | 10 | 10 | 5 | 7 | 5 | 5 | 3 | Wide | Normal | 3 | 1 |
| Résonance légère | Normal | Normal | Open3 | 7 | 1 | 1 | 1 | 0 | 0 | 1 | 1 | 5 | 5 | 1 | Normal | Normal | 3 | 5 |
| Feutré (Kawai « Soft ») | Heavy3 | Bright2 | Open1 | 5 | 1 | 10 | 2 | 2 | 10 | 5 | 5 | 5 | 5 | 0 | Wide | Normal | 9 | 7 |
| Brillant | Light3 | Bright2 | Open3 | 8 | 4 | 4 | 2 | 3 | 8 | 5 | 2 | 1 | 5 | 4 | Wide | High Damping | 3 | 5 |
| Net (Kawai « Clean ») | Normal | Bright1 | Open3 | 6 | 4 | 7 | 7 | 9 | 7 | 5 | 2 | 1 | 5 | 5 | Wide | Normal | 3 | 5 |
| Ample (Kawai « Full ») | Light3 | Dynamic | Open3 | 8 | 9 | 10 | 10 | 10 | 1 | 5 | 9 | 8 | 5 | 5 | Wide | Normal | 3 | 5 |
| Sombre (Kawai « Dark ») | Heavy3 | Mellow1 | Open1 | 7 | 3 | 8 | 5 | 4 | 7 | 5 | 3 | 7 | 5 | 4 | Normal | Normal | 7 | 5 |
| Riche | Light3 | Dynamic | Open3 | 7 | 2 | 8 | 10 | 8 | 2 | 5 | 7 | 8 | 5 | 2 | Wide | Normal | 6 | 6 |
| Historique | Light4 | Bright2 | Closed1 | 3 | 1 | 1 | 1 | 1 | 1 | 5 | 1 | 8 | 5 | 4 | Normal | Center Damping | 3 | 5 |

Le preset Historique utilise en plus le tempérament Werckmeister en Do. Dans les données Kawai, les descriptions de « Soft » et de « Dark » semblent inversées : se fier aux valeurs plutôt qu'aux noms.

## Traduire des mots en réglages : quelques pistes

- **Feutré, intime, tard le soir** : Voicing Mellow1 ou Mellow2, couvercle Open1 ou Closed1, FallbackNoise et DamperNoise bas, réverbération Room ou Lounge peu profonde, toucher Light1 ou Light2 pour jouer doucement sans effort.
- **Brillant, pop, qui perce** : Voicing Bright1 ou Bright2, Open3, StretchTuning Wide, son EX Pop Grand ou EX Modern.
- **Grand de concert, romantique** : SK-EX Concert ou Rendering (Romantic), Open3, DecayTime 7 à 8, DamperResonance 7 à 8, Concert Hall.
- **Jazz** : SK-EX Jazz Clean ou SK-5 Jazz Old School, Voicing Dynamic ou Normal, StringResonance plus basse, Lounge ou Small Hall.
- **Baroque** : Werckmeister ou Kirnberger dans la tonalité de la pièce, couvercle fermé, DecayTime bas, DamperResonance basse, toucher Light.
- **Travail technique** : toucher Heavy1 ou Heavy2, réverbération faible ou coupée, pour entendre chaque note.
- **Vieux piano, nostalgique** : SK-5 ou Upright, HammerDelay 3 à 4, KeyAttackNoise et FallbackNoise un peu hauts, DecayTime bas, MinimumTouch 4 à 6.
