// Vérifie le lissage sur un MIDI dont on connaît la partition : celui que produit LilyPond (bloc \midi).
// Ce MIDI porte ses chiffrages et ses tempos : on en déduit les vraies barres et la vraie position de
// chaque note, puis on compare à ce que retrouve web/lissage.js à partir des seuls temps de jeu.
// Usage : node tools/verifier.mjs partition.midi [--mesure "3/4 4/4"] [--hesitation 2]
import fs from 'node:fs';
import { lireSmf, notesDe } from '../web/midi-fichier.js';
import { lisser } from '../web/lissage.js';

const args = process.argv.slice(2);
const opt = (nom) => { const i = args.indexOf(nom); return i >= 0 ? args[i + 1] : undefined; };
const lu = lireSmf(fs.readFileSync(args[0]));
if (!lu.chiffrages.length) console.warn('Attention : ce fichier ne porte aucun chiffrage ; 4/4 supposé.');
const options = {};
if (opt('--mesure')) options.mesure = opt('--mesure');
if (opt('--hesitation')) options.hesitation = +opt('--hesitation');

// Temps (ms) -> position en 1/96 de ronde, d'après les tempos du fichier.
const tempos = lu.tempos.length ? lu.tempos : [{ t: 0, noire: 120 }];
const enUnites = (ms) => {
  let u = 0;
  for (let i = 0; i < tempos.length && ms > tempos[i].t; i++) u += ((Math.min(ms, tempos[i + 1]?.t ?? Infinity) - tempos[i].t) * tempos[i].noire) / 60000 * 24;
  return Math.round(u);
};
const chiffrageEn = (u) => { let c = lu.chiffrages[0] || { num: 4, den: 4 }; for (const x of lu.chiffrages) if (enUnites(x.t) <= u) c = x; return c; };

// Vraies barres, en unités.
const finU = enUnites(lu.dureeMs);
const vraies = [];
for (let u = 0; u < finU; ) { const c = chiffrageEn(u); vraies.push({ u, c: `${c.num}/${c.den}` }); u += (c.num * 96) / c.den; }

const p = lisser(lu.evenements, options);
const ref = notesDe(lu.evenements).notes.map((n) => ({ note: n.note, debut: enUnites(n.debut), fin: enUnites(n.fin) }));
const nous = Object.values(p.portees).flatMap((x) => [...x.voix, ...x.tenues]).flatMap((a) => a.notes.map((note) => ({ note, debut: a.debut, fin: a.fin })));
// Les deux partitions commencent à la première note.
const decal = Math.min(...ref.map((n) => n.debut)) - Math.min(...nous.map((n) => n.debut));
// Le tatum retrouvé peut être une autre valeur que celle de la partition (noire pour croche) : on ramène à l'échelle.
const echelle = Math.round(((p.tatumMs * p.valeur) / 4 / (60000 / tempos[0].noire)) * 2) / 2 || 1;
const nosBarres = p.mesures.map((m) => ({ u: m.debut * echelle + decal, c: `${m.num}/${m.den}` }));
const trouvees = vraies.filter((v) => nosBarres.some((b) => b.u === v.u)).length;
const justes = nosBarres.filter((b) => vraies.some((v) => v.u === b.u)).length;
const cle = new Map(nous.map((n) => [`${n.note}@${n.debut * echelle + decal}`, n]));
let attaques = 0, durees = 0;
for (const r of ref) { const n = cle.get(`${r.note}@${r.debut}`); if (n) { attaques++; if (n.fin * echelle + decal === r.fin) durees++; } }
const suite = (xs) => xs.reduce((acc, x) => { if (acc.length && acc[acc.length - 1][0] === x.c) acc[acc.length - 1][1]++; else acc.push([x.c, 1]); return acc; }, []).map(([c, n]) => `${c}×${n}`).join(' ');
const pc = (a, b) => `${((a / b) * 100).toFixed(1)} %`;
console.log(`barres : ${pc(trouvees, vraies.length)} retrouvées, ${pc(justes, nosBarres.length)} justes
  partition : ${suite(vraies)}
  lissage   : ${suite(nosBarres)}
notes (${ref.length}) : attaque exacte ${pc(attaques, ref.length)}, attaque et durée exactes ${pc(durees, ref.length)}`);
