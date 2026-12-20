// Éprouve le suivi de partition (web/suivi.js) sur un MIDI produit par LilyPond (bloc \midi).
// Sans prise : joue le morceau avec des défauts simulés (tirage reproductible), dont on connaît la vraie position.
// Avec une prise : suit le vrai jeu et montre le parcours ; il n'y a pas de vérité à comparer.
// Usage : node tools/eprouver-suivi.mjs partition.midi [prise.mid] [--tirages 5] [--graine 1] [--couts '{"ailleurs":9}']
import fs from 'node:fs';
import { performance } from 'node:perf_hooks';
import { lireSmf, notesDe } from '../web/midi-fichier.js';
import { creerSuivi, instantsDe } from '../web/suivi.js';

const args = process.argv.slice(2);
const opt = (nom, defaut) => { const i = args.indexOf(nom); return i >= 0 ? JSON.parse(args.splice(i, 2)[1]) : defaut; };
const tirages = opt('--tirages', 5), graine = opt('--graine', 1), couts = opt('--couts', {});
if (!args[0]) { console.error('Usage : node tools/eprouver-suivi.mjs partition.midi [prise.mid] [--tirages 5] [--graine 1]'); process.exit(2); }

const lu = lireSmf(fs.readFileSync(args[0]));
const notes = notesDe(lu.evenements).notes;
const instants = instantsDe(lu, notes);
const pc = (a, b) => `${((100 * a) / (b || 1)).toFixed(1)} %`.padStart(8);
console.log(`${args[0]} : ${instants.length} instants, ${instants[instants.length - 1].mesure} mesures`);

if (args[1]) {
  const jeu = notesDe(lireSmf(fs.readFileSync(args[1])).evenements).notes;
  const s = creerSuivi(instants, couts);
  const exactes = (p, n) => instants[p.instant].notes.includes(n);
  let justes = 0, avant = null;
  const parcours = [], sauts = [];
  for (const n of jeu) {
    const p = s.jouer(n.note, n.debut), s1 = (n.debut / 1000).toFixed(1);
    if (exactes(p, n.note)) justes++;
    if (p.affichee === avant) continue;
    if (avant !== null && p.affichee !== avant + 1) sauts.push(`${s1} s : ${avant} -> ${p.affichee}`);
    parcours.push(`${p.affichee}@${s1}`);
    avant = p.affichee;
  }
  console.log(`prise : ${jeu.length} notes ; écrites à l'endroit suivi ${pc(justes, jeu.length)}`);
  console.log(`mesures affichées (mesure@seconde) : ${parcours.join(' ')}\nsauts (${sauts.length}) : ${sauts.join(' ; ') || 'aucun'}`);
  process.exit(0);
}

const hasard = (g) => () => { g = (g + 0x6D2B79F5) | 0; let x = Math.imul(g ^ (g >>> 15), 1 | g); x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x; return ((x ^ (x >>> 14)) >>> 0) / 4294967296; };
const main = (n) => n.canal;
const basse = Math.max(...notes.map(main)); // LilyPond : un canal par portée, dans l'ordre

// Un jeu simulé : [{ note, t, vrai (instant), saut (première note après un saut) }]
function simuler({ faux = 0, oubli = 0, trop = 0, etale = 8, tempo = 1, rubato = 0, arrets = 0, sauts = 0, canal = null }, h) {
  const parInstant = instants.map(() => []);
  let k = 0;
  for (const n of notes) { while (k + 1 < instants.length && instants[k + 1].t <= n.debut) k++; parInstant[k].push(n); }
  const gauss = () => Math.sqrt(-2 * Math.log(1 - h())) * Math.cos(2 * Math.PI * h());
  const jeu = [];
  const departs = new Set(Array.from({ length: sauts }, () => Math.floor(h() * instants.length)));
  let t = 0, i = 0, derive = 0, saut = false, gardefou = instants.length * 3;
  while (i < instants.length && gardefou--) {
    for (const n of parInstant[i]) {
      if ((canal !== null && main(n) !== canal) || h() < oubli) continue;
      let note = n.note;
      if (h() < faux) note += [-2, -1, 1, 2][Math.floor(h() * 4)];
      jeu.push({ note, t: t + gauss() * etale, vrai: i, saut }); saut = false;
      if (h() < trop) jeu.push({ note: n.note + Math.floor(h() * 25) - 12, t: t + h() * 120, vrai: i });
    }
    derive = 0.9 * derive + gauss() * rubato;
    if (h() < arrets) t += 1000 + h() * 4000;
    let j = i + 1;
    if (departs.delete(i)) { j = Math.floor(h() * instants.length * 0.9); t += 400 + h() * 1500; saut = true; }
    else if (j < instants.length) t += (instants[j].t - instants[i].t) * tempo * Math.exp(derive);
    i = j;
  }
  return jeu.sort((a, b) => a.t - b.t);
}

const CAS = {
  'sans défaut': {},
  'tempo moitié': { tempo: 2 },
  'tempo × 1,5': { tempo: 0.67 },
  'rubato, mains décalées': { rubato: 0.1, etale: 25 },
  'arrêts': { arrets: 0.03, rubato: 0.05 },
  'fausses notes 10 %': { faux: 0.1 },
  'oublis 20 %': { oubli: 0.2 },
  'notes en trop 10 %': { trop: 0.1 },
  'déchiffrage (tout à la fois)': { faux: 0.08, oubli: 0.1, trop: 0.05, etale: 25, tempo: 1.7, rubato: 0.12, arrets: 0.03 },
  'main droite seule': { canal: 0, rubato: 0.05, faux: 0.03 },
  'main gauche seule': { canal: basse, rubato: 0.05, faux: 0.03 },
  'droite, sa portée suivie': { canal: 0, rubato: 0.05, faux: 0.03, portee: true },
  'gauche, sa portée suivie': { canal: basse, rubato: 0.05, faux: 0.03, portee: true },
  'sauts': { sauts: 6, rubato: 0.05, faux: 0.03, oubli: 0.03 },
};
// affichée : mesure montrée à ±1 de la vraie. Après un saut, l'affichage attend d'être sûr : c'est compté comme faux.
console.log(`${'cas'.padEnd(30)}   suivi ±1  affichée ±1   notes avant de se retrouver après un saut`);
let duree = 0, coups = 0, pire = 0;
for (const [nom, defauts] of Object.entries(CAS)) {
  let n = 0, pres = 0, vues = 0, perdus = 0;
  const retours = [];
  const suivis = defauts.portee ? instantsDe(lu, notes.filter((x) => main(x) === defauts.canal)) : instants;
  for (let g = 0; g < tirages; g++) {
    const s = creerSuivi(suivis, couts);
    let attente = null;
    for (const c of simuler(defauts, hasard(graine * 1000 + g))) {
      const t0 = performance.now(), p = s.jouer(c.note, c.t), d = performance.now() - t0;
      duree += d; coups++; pire = Math.max(pire, d);
      const vrai = instants[c.vrai].mesure, vue = Math.abs(p.affichee - vrai) <= 1;
      n++; if (Math.abs(p.mesure - vrai) <= 1) pres++; if (vue) vues++;
      if (c.saut) { if (attente !== null) perdus++; attente = 0; }
      if (attente !== null) { attente++; if (vue) { retours.push(attente); attente = null; } }
    }
    if (attente !== null) perdus++;
  }
  retours.sort((a, b) => a - b);
  console.log(`${nom.padEnd(30)}   ${pc(pres, n)}     ${pc(vues, n)}${defauts.sauts ? `   médiane ${retours[retours.length >> 1]}, max ${retours[retours.length - 1]} ; jamais : ${perdus} sur ${retours.length + perdus}` : ''}`);
}
console.log(`calcul : ${(duree / coups).toFixed(3)} ms par note en moyenne, ${pire.toFixed(1)} ms au pire`);
