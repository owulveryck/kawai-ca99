# Faire une partition qui suit le jeu, avec LilyPond

Le lecteur du Studio affiche une partition en plein écran et avance pendant que vous jouez. Ce guide explique comment lui donner un morceau écrit en LilyPond.

## En bref

1. Installer LilyPond (2.24 ou plus) et Node.js : `sudo apt install lilypond nodejs`.
2. Lancer l'interface sur son ordinateur : `node server.js`, puis ouvrir <http://localhost:8000>.
3. Déposer le fichier `.ly` dans le dossier `partitions/` (à créer au besoin).
4. Dans **Studio > Mes partitions**, cliquer sur le morceau. Il est gravé, puis s'ouvre.

Après une correction du `.ly`, revenir à la page et cliquer de nouveau : la partition est refaite. Pour garder le fichier ailleurs, mettre un lien dans le dossier : `ln -s ~/Musique/morceau.ly partitions/`.

LilyPond exécute le code que contient un `.ly` : ne préparer que des fichiers de confiance.

## Un exemple à copier

```lilypond
\version "2.24.0"

\header { title = "Petit exemple" }

droite = \relative c'' {
  \key g \major \time 3/4 \tempo 4 = 96
  d4 g,8 a b c | d4 g, g | e'4 c8 d e fis | g4 g, g | \break
  c4 d8 c b a | b4 c8 b a g | a4 b8 a g fis | g2. | \bar "|."
}
gauche = \relative c {
  \clef bass \key g \major \time 3/4
  <g' b d>2 a4 | b2. | c2. | b2. | \break
  a2. | g2. | d'4 b g | g2. |
}

\score {
  \new PianoStaff <<
    \new Staff \droite
    \new Staff \gauche
  >>
  \layout { }
  \midi { }
}
```

## Ce qu'il faut savoir

- **Deux portées, main droite en haut.** Le choix « Gauche » ou « Droite » du lecteur suit l'ordre des portées.
- **Les sauts de ligne sont les vôtres.** Trois ou quatre mesures par ligne se lisent bien sur un écran large ; `\break` les fixe.
- **Le tempo sert de repère.** Donnez un `\tempo` proche du vôtre. On peut jouer plus lentement ou s'arrêter.
- **`\midi { }` est facultatif** : il est ajouté s'il manque.
- **Un seul morceau par fichier.** Plusieurs `\score` gravés, ou plusieurs mouvements, sont refusés.
- **Reprises** : `\repeat volta` convient ; au moment de reprendre, le suivi met quelques notes à revenir en arrière. `\unfoldRepeats` n'est pas géré.
- **Symboles d'accords** (`ChordNames`) : affichés, mais pas attendus par le suivi.
- **Police de musique** : toujours Emmentaler, la seule que LilyPond sache graver en SVG. Votre fichier n'est pas modifié.

## Sur un autre appareil, ou sur le site en ligne

Le site publié ne peut pas lancer LilyPond. Il lit en revanche une partition déjà préparée :

1. Sur l'ordinateur, préparer le morceau (clic dans la page, ou ligne de commande ci-dessous).
2. Copier `partitions/morceau.partition.json` sur l'autre appareil.
3. Y ouvrir le site, puis **Studio > Mes partitions > Ouvrir une partition…**.

La partition reste dans le navigateur de cet appareil. Elle n'est envoyée nulle part.

## En ligne de commande

```sh
node tools/preparer.mjs morceau.ly                        # -> partitions/morceau.partition.json
node tools/preparer.mjs morceau.ly -o autre.partition.json
```

La commande indique combien de notes ont trouvé leur place sur la gravure.

## Si ça ne marche pas

| Message | Que faire |
|---|---|
| LilyPond n'est pas installé | `sudo apt install lilypond` |
| LilyPond a échoué | Le message donne la ligne et la colonne de l'erreur dans le `.ly`. |
| Un seul morceau par fichier | Ne garder qu'un `\score` avec `\midi`, un fichier par mouvement. |
| Le MIDI ne correspond pas à la gravure | Retirer `\unfoldRepeats`, ou vérifier que le `\score` du MIDI joue bien la même musique que celui qui est gravé. |

## Sans LilyPond

« Ouvrir une partition… » accepte aussi un fichier MIDI, et « Suivre en jouant », dans la vue Partition d'une prise, en fait autant avec votre jeu. La page devine alors l'écriture : c'est immédiat, mais moins fidèle.
