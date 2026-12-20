// Prépare une partition LilyPond pour la vue qui suit le jeu : un seul fichier, à ouvrir dans la page.
// Il contient un SVG par système, les mesures et leur place, et chaque note avec son instant, sa portée et sa place.
// Usage : node tools/preparer.mjs morceau.ly [-o sortie.partition.json]     (par défaut : partitions/<nom>.partition.json)
// LilyPond exécute le code Scheme du .ly : ne préparer que des fichiers de confiance.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { lireSmf, notesDe } from '../web/midi-fichier.js';
import { reperes } from '../web/suivi.js';

const args = process.argv.slice(2);
const io = args.indexOf('-o');
const demandee = io >= 0 ? args.splice(io, 2)[1] : null;
const arret = (m) => { console.error(m); process.exit(1); };
if (args.length !== 1 || (io >= 0 && !demandee)) arret('Usage : node tools/preparer.mjs morceau.ly [-o sortie.partition.json]');
if (!fs.existsSync(args[0])) arret(`fichier introuvable : ${args[0]}`);
const source = path.resolve(args[0]), nom = path.basename(source).replace(/\.i?ly$/, '');
const sortie = path.resolve(demandee || path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'partitions', `${nom}.partition.json`));

// Réglages chargés avant le morceau : un fichier par système, têtes de notes et barres étiquetées (instant en rondes).
const reglage = (midi) => `\\version "2.24.0"
#(define (toplevel-book-handler book)
${midi ? '   (for-each (lambda (s) (if (ly:score? s) (ly:score-add-output-def! s $defaultmidi))) (ly:book-scores book))\n' : ''}   (print-book-with-defaults-as-systems book))
#(define (instant-de g) (number->string (ly:moment-main (grob::when g))))
#(define (hauteur-de g)
   (let* ((c (ly:grob-property g 'cause)) (p (and (ly:stream-event? c) (ly:event-property c 'pitch))))
     (if (ly:pitch? p) (number->string (+ 60 (ly:pitch-semitones p))) "")))
\\layout { \\context { \\Score
  \\override NoteHead.output-attributes = #(lambda (g) (list (cons 'class "tete") (cons 'data-t (instant-de g)) (cons 'data-n (hauteur-de g))))
  \\override BarLine.output-attributes = #(lambda (g) (list (cons 'class "barre") (cons 'data-t (instant-de g))))
} }
% Les symboles d'accords ne sont pas à jouer : hors du MIDI.
\\midi { \\context { \\ChordNames \\remove "Note_performer" } }
`;

const dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'preparer-'));
process.on('exit', () => fs.rmSync(dossier, { recursive: true, force: true }));
// LilyPond n'a de glyphes SVG que pour Emmentaler : toute autre police de musique est remplacée, dans la copie.
let remplacee = null;
const texte = fs.readFileSync(source, 'utf8').replace(/(#:(?:music|brace)\s+)"([^"]+)"/g, (m, avant, police) => {
  if (police === 'emmentaler') return m;
  remplacee = police;
  return `${avant}"emmentaler"`;
});
function graver(midi) {
  const d = path.join(dossier, midi ? 'avec-midi' : 'tel-quel');
  fs.mkdirSync(d);
  fs.writeFileSync(path.join(d, 'reglage.ily'), reglage(midi));
  fs.writeFileSync(path.join(d, 'morceau.ly'), texte);
  try {
    execFileSync('lilypond', ['-l', 'ERROR', '-dbackend=svg', '-dno-point-and-click', `-dinclude-settings=${path.join(d, 'reglage.ily')}`, '-I', path.dirname(fs.realpathSync(source)), '-o', 'sortie', 'morceau.ly'],
      { cwd: d, timeout: 300000, stdio: ['ignore', 'ignore', 'pipe'] });
  } catch (e) {
    arret(e.code === 'ENOENT' ? 'LilyPond n’est pas installé (sudo apt install lilypond)' : `LilyPond a échoué :\n${e.stderr || e.message}`);
  }
  const f = fs.readdirSync(d), midis = f.filter((x) => /\.midi?$/.test(x));
  const svgs = f.map((x) => [x, x.match(/^sortie-(\d+)\.svg$/)]).filter(([, m]) => m).sort((a, b) => a[1][1] - b[1][1]).map(([x]) => fs.readFileSync(path.join(d, x), 'utf8'));
  return { midis: midis.map((x) => path.join(d, x)), svgs };
}
let grave = graver(false);
if (!grave.midis.length) grave = graver(true); // le morceau n'a pas de bloc \midi : on l'ajoute
if (grave.midis.length !== 1) arret(`un seul morceau par fichier : LilyPond a produit ${grave.midis.length} fichiers MIDI`);

const lu = lireSmf(fs.readFileSync(grave.midis[0]));
const { noires, mesureDe } = reperes(lu);
const fraction = (s) => { const [a, b = 1] = s.split('/'); return (4 * a) / b; }; // rondes -> noires
const arrondi = (x) => Math.round(x * 100) / 100;

// Systèmes : ceux qui portent des notes (les titres sont écartés).
const systemes = [], mesures = [], tetes = [];
let finPrec = -Infinity, debutPrec = null; // début de la dernière mesure posée
for (const svg of grave.svgs) {
  const objets = [...svg.matchAll(/<g class="(tete|barre)" data-t="([^"]+)"(?: data-n="(\d*)")?>\s*<g transform="translate\(([-\d.]+), ([-\d.]+)\)">/g)]
    .map(([, type, t, n, x]) => ({ type, t: fraction(t), n: +n, x: +x }));
  const ici = objets.filter((o) => o.type === 'tete');
  if (!ici.length) continue;
  const vb = svg.match(/viewBox="([^"]+)"/)[1].trim().split(/\s+/).map(Number);
  const s = systemes.length, debut = Math.min(...ici.map((o) => o.t));
  if (debut < finPrec - 1e-6) arret('le fichier grave plusieurs morceaux ou mouvements : en garder un seul');
  finPrec = Math.max(...ici.map((o) => o.t));
  systemes.push({ boite: vb, svg });
  tetes.push(...ici.map((o) => ({ ...o, s })));
  // Mesures du système, d'une barre à l'autre.
  const barres = new Map();
  for (const b of objets) if (b.type === 'barre') barres.set(b.t, Math.max(b.x, barres.get(b.t) ?? -Infinity));
  const bornes = [...barres].filter(([t]) => t > debut + 1e-6).sort((a, b) => a[0] - b[0]);
  let t0 = debut, x0 = Math.min(...ici.filter((o) => o.t === debut).map((o) => o.x)) - 1;
  for (const [t, x] of [...bornes, [Infinity, vb[0] + vb[2]]]) {
    if (t === Infinity && !ici.some((o) => o.x > x0)) break; // rien après la dernière barre
    const mesure = mesureDe(t0), avant = mesures[mesures.length - 1];
    if (avant && avant.mesure === mesure && avant.s === s) avant.x1 = arrondi(x); // barre au milieu d'une mesure
    else {
      // Petites notes gravées en bout de ligne, avant la mesure qu'elles ornent : la mesure est à la ligne suivante.
      if (avant && avant.mesure === mesure && Math.abs(debutPrec - t0) < 1e-6) mesures.pop();
      mesures.push({ mesure, s, x0: arrondi(x0), x1: arrondi(x) });
      debutPrec = t0;
    }
    t0 = t; x0 = x;
  }
}
if (!systemes.length) arret('aucune note gravée');

// Chaque note du MIDI retrouve sa tête : même hauteur, au même instant (une petite note s'en écarte un peu).
const parHauteur = new Map();
for (const t of tetes) { if (!parHauteur.has(t.n)) parHauteur.set(t.n, []); parHauteur.get(t.n).push(t); }
let exactes = 0, voisines = 0;
const notes = notesDe(lu.evenements).notes.map((n) => {
  const u = noires(n.debut);
  const memes = parHauteur.get(n.note) || [];
  let tete = null, ecart = 1;
  for (const t of memes) if (Math.abs(t.t - u) < ecart) { ecart = Math.abs(t.t - u); tete = t; }
  // Trémolo : une tête vaut pour plusieurs notes de la mesure.
  if (!tete) tete = memes.filter((t) => mesureDe(t.t) === mesureDe(u)).sort((a, b) => Math.abs(a.t - u) - Math.abs(b.t - u))[0] || null;
  if (tete) { if (ecart < 0.02) exactes++; else voisines++; }
  return [n.note, Math.round(n.debut), n.canal, tete ? tete.s : null, tete ? arrondi(tete.x) : null];
});
const sansPlace = notes.length - exactes - voisines;
if (exactes < 0.8 * notes.length) arret(`le MIDI ne correspond pas à la gravure (${exactes} notes sur ${notes.length} à leur place). Reprises déroulées dans le bloc \\midi ?`);
const jouees = new Set(notes.map(([, d]) => mesureDe(noires(d)))), gravees = new Set(mesures.map((m) => m.mesure));
const absentes = [...jouees].filter((m) => !gravees.has(m));
if (absentes.length) arret(`mesures jouées mais introuvables dans la gravure : ${absentes.join(', ')}`);

fs.mkdirSync(path.dirname(sortie), { recursive: true });
fs.writeFileSync(sortie, JSON.stringify({
  format: 'partition-suivie', version: 1, titre: lu.titre || nom,
  chiffrages: lu.chiffrages, tempos: lu.tempos,
  mesures,  // { mesure, s (système), x0, x1 } en unités du SVG
  notes,    // [hauteur, début (ms), portée, système, x]
  systemes, // { boite (viewBox), svg }
}));
console.log(`${sortie}
  ${systemes.length} systèmes, ${new Set(mesures.map((m) => m.mesure)).size} mesures, ${notes.length} notes, ${(fs.statSync(sortie).size / 1024).toFixed(0)} Ko
  notes à leur place sur la gravure : ${exactes} exactement, ${voisines} à côté (petites notes, trémolos), ${sansPlace} sans place`);
if (remplacee) console.log(`  police « ${remplacee} » remplacée par Emmentaler : LilyPond ne sait pas la graver en SVG`);
