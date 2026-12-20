// Prise MIDI -> partition LilyPond (et PDF ou PNG si lilypond est installé).
// Usage : node tools/partition.mjs prise.mid [options]
//   -o fichier.ly        sortie (par défaut : à côté de la prise)
//   --mesure 3/4         mesure imposée (sinon estimée) ; ou la suite des mesures dans l'ordre : --mesure "3/4 4/4"
//   --hesitation 2       tolère les hésitations (un tatum qui s'étire) : utile sur une prise hésitante
//   --tatum 8            valeur de la plus petite unité régulière : 4, 8 ou 16 (sinon estimée)
//   --tonalite "es mineur"   tonalité imposée, noms LilyPond (sinon estimée)
//   --partage 60         note MIDI fixe de partage des mains (sinon partage dynamique)
//   --souplesse 12       pénalité des écarts de tempo
//   --titre "…"          titre (par défaut : celui de la prise)
//   --pdf | --png        compile avec lilypond
//   --mei                écrit aussi la partition en MEI (Verovio, MuseScore…), à côté du .ly
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { lireSmf } from '../web/midi-fichier.js';
import { lisser } from '../web/lissage.js';
import { versLilypond } from '../web/lilypond.js';
import { versMei } from '../web/mei.js';

const args = process.argv.slice(2);
const entree = args.find((a, i) => !a.startsWith('-') && !(i > 0 && args[i - 1].startsWith('-') && !['--pdf', '--png', '--mei'].includes(args[i - 1])));
if (!entree) { console.error('Usage : node tools/partition.mjs prise.mid [-o sortie.ly] [--mesure 3/4] [--tatum 8] [--tonalite "es mineur"] [--partage 60] [--pdf|--png]'); process.exit(1); }
const opt = (nom) => { const i = args.indexOf(nom); return i >= 0 ? args[i + 1] : undefined; };

const lu = lireSmf(fs.readFileSync(entree));
const options = {};
if (opt('--mesure')) options.mesure = opt('--mesure');
if (opt('--tatum')) options.tatum = +opt('--tatum');
if (opt('--tonalite')) options.tonalite = opt('--tonalite');
if (opt('--partage')) options.partage = +opt('--partage');
if (opt('--souplesse')) options.souplesse = +opt('--souplesse');
if (opt('--hesitation')) options.hesitation = +opt('--hesitation');
const partition = lisser(lu.evenements, options);
const ly = versLilypond(partition, { titre: opt('--titre') ?? lu.titre ?? '' });
const sortie = opt('-o') || entree.replace(/\.midi?$/i, '') + '.ly';
fs.writeFileSync(sortie, ly);
if (args.includes('--mei')) fs.writeFileSync(sortie.replace(/\.ly$/, '') + '.mei', versMei(partition, { titre: opt('--titre') ?? lu.titre ?? '' }));

const { stats, mesures, tonalite, tempo, valeur, tatumMs, T } = partition;
const chiffrages = mesures.reduce((acc, m, i) => { const c = `${m.num}/${m.den}`; if (!acc.length || acc[acc.length - 1].c !== c) acc.push({ c, i: i + 1 }); return acc; }, []);
const NOMS = ['do', 'do♯', 'ré', 'mi♭', 'mi', 'fa', 'fa♯', 'sol', 'la♭', 'la', 'si♭', 'si'];
console.log(`${sortie}
  ${stats.notes} notes (${stats.ecartees} écartées : muettes ou trop brèves), ${stats.attaques} attaques
  tatum ${Math.round(tatumMs)} ms à la ${{ 4: 'noire', 8: 'croche', 16: 'double croche' }[valeur]}, noire ≈ ${tempo}
  ${mesures.length} mesures : ${chiffrages.map((x) => `${x.c} (m${x.i})`).join(', ')}${mesures[0].debut ? `, anacrouse de ${mesures[0].debut / T} tatum(s)` : ''}
  ${NOMS[tonalite.tonique]} ${tonalite.mode} (${tonalite.quintes} à la clé)
  écart moyen à la grille : ${(stats.ecartMoyen * 100).toFixed(1)} % du tatum`);

const format = args.includes('--png') ? 'png' : args.includes('--pdf') ? 'pdf' : null;
if (format) {
  const dossier = path.dirname(path.resolve(sortie));
  execFileSync('lilypond', ['-l', 'WARNING', `--${format}`, ...(format === 'png' ? ['-dresolution=110'] : []), '-o', path.join(dossier, path.basename(sortie, '.ly')), sortie], { stdio: 'inherit' });
}
