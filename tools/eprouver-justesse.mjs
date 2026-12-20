// Éprouve web/justesse.js : joue une partition préparée avec des fautes connues, et compare avec ce qui est signalé.
// Avec une prise : ce qui est signalé dans un vrai jeu (sans vérité à comparer).
// Usage : node tools/eprouver-justesse.mjs morceau.partition.json [prise.mid] [--tirages 6] [--graine 1] [--exigence normale]
import fs from 'node:fs';
import { performance } from 'node:perf_hooks';
import { lireSmf, notesDe } from '../web/midi-fichier.js';
import { creerSuivi, instantsDe } from '../web/suivi.js';
import { juger, bilan } from '../web/justesse.js';
import { notesPlacees } from '../web/tetes.js';

const args = process.argv.slice(2);
const opt = (nom, d) => { const i = args.indexOf(nom); return i >= 0 ? args.splice(i, 2)[1] : d; };
const tirages = +opt('--tirages', 6), graine = +opt('--graine', 1), exigence = opt('--exigence', 'normale');
if (!args[0]) { console.error('Usage : node tools/eprouver-justesse.mjs morceau.partition.json [prise.mid]'); process.exit(2); }
const p = JSON.parse(fs.readFileSync(args[0]));
const instants = instantsDe(p, notesPlacees(p));
const suivre = (jeu) => { const s = creerSuivi(instants); for (const x of jeu) s.jouer(x.note, x.t); return s.fil; };
const pc = (a, b) => (b ? `${((100 * a) / b).toFixed(1)} %` : '—').padStart(8);

if (args[1]) {
  const jeu = notesDe(lireSmf(fs.readFileSync(args[1])).evenements).notes.map((x) => ({ note: x.note, t: x.debut, v: x.velocite })).filter((x) => x.v >= 3);
  const fil = suivre(jeu);
  for (const e of ['souple', 'normale', 'stricte']) {
    const b = bilan(instants, juger(instants, jeu, fil, { fini: true, exigence: e }));
    console.log(`${e.padEnd(8)} : ${b.justes} justes (${pc(b.part, 1).trim()}), ${b.fausses} fausses ou en trop, ${b.oubliees} oubliées, ${b.tot} trop tôt, ${b.tard} trop tard ; à reprendre : ${b.mesures.map((m) => `m. ${m.mesure} (${m.fautes})`).join(', ')}`);
  }
  process.exit(0);
}

const hasard = (g) => () => { g = (g + 0x6D2B79F5) | 0; let x = Math.imul(g ^ (g >>> 15), 1 | g); x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x; return ((x ^ (x >>> 14)) >>> 0) / 4294967296; };
// Fautes espacées d'au moins 8 instants : chacune a une vérité claire. Le reste est un jeu humain : rubato, mains décalées.
const FAUTES = ['fausse', 'oubli', 'trop', 'tot', 'tard', 'duree'];
function simuler(h, { rubato, etale, fautes, tempo = 1 }) {
  const gauss = () => Math.sqrt(-2 * Math.log(1 - h())) * Math.cos(2 * Math.PI * h());
  const jeu = [], verite = [];
  let t = 1000, allure = 0, prochaine = 10;
  instants.forEach((x, i) => {
    const avant = i ? x.t - instants[i - 1].t : 500, apres = i + 1 < instants.length ? instants[i + 1].t - x.t : 500;
    allure = 0.92 * allure + gauss() * rubato;
    if (i) t += avant * tempo * Math.exp(allure);
    let faute = null, d = 0;
    if (fautes && i >= prochaine && i < instants.length - 6 && avant >= 120 && apres >= 120 && x.ecrites.every((e) => !e.libre)) {
      faute = FAUTES[Math.floor(h() * FAUTES.length)]; prochaine = i + 8 + Math.floor(h() * 8);
      const court = Math.min(avant, apres, 700) * tempo;
      if (faute === 'tot') d = -0.5 * court; if (faute === 'tard') d = 0.5 * court;
      if (faute === 'duree') t += Math.max(0.6 * Math.min(avant, 700) * tempo, 200);
      verite.push({ i, faute });
    }
    const cible = x.notes[Math.floor(h() * x.notes.length)], alentour = new Set([i - 2, i - 1, i, i + 1, i + 2].flatMap((j) => instants[j]?.notes || []));
    for (const note of x.notes) {
      const q = t + d + gauss() * etale;
      if (faute === 'oubli' && note === cible) continue;
      if (faute === 'fausse' && note === cible) { const f = [1, -1, 2, -2, 3, -3].map((k) => note + k).find((k) => !alentour.has(k)); if (f) { jeu.push({ note: f, t: q, v: 60 }); verite[verite.length - 1].note = f; } else { verite.pop(); jeu.push({ note, t: q, v: 60 }); } continue; }
      jeu.push({ note, t: q, v: 60 });
    }
    if (faute === 'trop') { const f = [3, 4, 5, -3, -4, -5, 6].map((k) => cible + k).find((k) => !alentour.has(k)); if (f) jeu.push({ note: f, t: t + 0.4 * apres * tempo, v: 60 }); else verite.pop(); }
  });
  return { jeu: jeu.sort((a, b) => a.t - b.t), verite };
}
const ATTENDU = { fausse: ['fausse'], oubli: ['oubliee'], trop: ['fausse'], tot: ['tot'], tard: ['tard'], duree: ['tard'] };
console.log(`${args[0]} : ${instants.length} instants, exigence ${exigence}`);
for (const [nom, o] of Object.entries({
  'jeu régulier': { rubato: 0.005, etale: 5 }, 'jeu expressif': { rubato: 0.03, etale: 14 }, 'expressif, lent': { rubato: 0.03, etale: 18, tempo: 1.6 },
})) {
  let signalees = 0, total = 0, duree = 0, tours = 0;
  for (let g = 0; g < tirages; g++) {
    const { jeu } = simuler(hasard(graine * 1000 + g), o), r = juger(instants, jeu, suivre(jeu), { fini: true, exigence }), b = bilan(instants, r);
    signalees += b.fausses + b.oubliees + b.tot + b.tard; total += jeu.length;
  }
  const vues = Object.fromEntries(FAUTES.map((f) => [f, [0, 0]]));
  let aTort = 0, notes = 0;
  for (let g = 0; g < tirages; g++) {
    const { jeu, verite } = simuler(hasard(graine * 2000 + g), { ...o, fautes: true }), fil = suivre(jeu), t0 = performance.now(), r = juger(instants, jeu, fil, { fini: true, exigence });
    duree += performance.now() - t0; tours++;
    const parInstant = new Map(), mettre = (i, e) => parInstant.set(i, [...(parInstant.get(i) || []), e]);
    instants.forEach((x, i) => { for (const e of x.ecrites) { const s = r.ecrites.get(e)?.etat; if (s && s !== 'juste' && s !== 'remplacee') mettre(i, s); } });
    for (const x of r.jouees) mettre(x.i, 'fausse');
    for (const v of verite) { vues[v.faute][1]++; if ([0, 1, -1].some((d) => (parInstant.get(v.i + d) || []).some((e) => ATTENDU[v.faute].includes(e)))) vues[v.faute][0]++; }
    const pres = new Set(verite.flatMap((v) => [v.i - 1, v.i, v.i + 1]));
    for (const [i, es] of parInstant) if (!pres.has(i)) aTort += es.length;
    notes += jeu.length;
  }
  console.log(`${nom.padEnd(16)} sans faute, signalées à tort ${pc(signalees, total)} | avec fautes, à tort ailleurs ${pc(aTort, notes)} | reconnues : ${FAUTES.map((f) => `${f} ${pc(...vues[f]).trim()}`).join(', ')} | ${(duree / tours).toFixed(1)} ms le morceau`);
}
