// Lissage : du jeu enregistré (temps en millisecondes) à une partition (temps en valeurs de notes).
// Module pur, sans DOM : utilisé par la page et par tools/partition.mjs.
//
// Étapes :
//  1. nettoyage : notes muettes (vélocité infime) et accrocs trop brefs écartés ;
//  2. accords : les attaques à quelques dizaines de ms d'écart forment une seule attaque ;
//  3. pulsation et mesure : le « tatum » (la plus petite unité régulière du jeu, souvent la croche)
//     est suivi au fil du morceau en même temps que la place dans la mesure, par programmation
//     dynamique : les accents (accords, basses, notes longues) tirent les barres de mesure à eux,
//     ce qui empêche un ralenti d'ajouter un tatum. On essaie chaque mesure courante, on garde celle
//     dont les premiers temps portent le plus d'accents ;
//  4. attaques : chaque attaque est placée sur la grille du tatum, divisée en 1, 2, 3 ou 4 selon
//     ce qui l'explique le mieux sans compliquer l'écriture ;
//  5. mains : partage dynamique entre main droite et main gauche, qui suit la position des mains et
//     l'écart des notes tenues ;
//  6. voix et durées : dans chaque main, les notes tenues pendant que la main joue autre chose
//     forment une seconde voix ; une note se raccorde à l'attaque suivante de sa voix si elle
//     s'arrête un peu avant ou déborde dessus (la « croche en trop ») ; un silence n'est écrit que
//     s'il est vraiment là ;
//  7. tonalité (profils de Krumhansl), sauf si on l'impose.
//
// Les positions de la partition sont en unités de 1/96 de ronde (une croche = 12, un triolet de
// doubles croches = 4) : tout ce que produit la grille y tombe sur des entiers.
import { notesDe } from './midi-fichier.js';

export const UNITES_RONDE = 96;

export const OPTIONS_LISSAGE = {
  velociteMin: 4,       // en dessous : touche effleurée, aucun son
  dureeMinMs: 35,       // en dessous : accroc
  accordMs: 45,         // attaques plus proches : un seul accord
  souplesse: 12,        // pénalité des écarts de tempo (plus haut : tempo plus régulier)
  coutTatum: 0.3,       // coût de chaque tatum : évite d'en glisser un de trop
  accent: 1,            // attraction des accents vers les premiers temps
  changementMesure: 10, // coût d'un changement de mesure en cours de morceau
  poidsBasse: 2,        // poids des basses graves dans les accents
  hesitation: Infinity, // coût d'un tatum qui s'étire jusqu'à 2,6 fois la période (hésitation, point d'orgue).
                        // Désactivé : le suivi s'en sert aussi pour avaler un temps devant une syncope. Essayer 2 ou 3
                        // sur une prise avec des hésitations, et une mesure imposée.
  recalage: Infinity,   // coût d'une mesure écourtée (hésitation, temps sauté) pour retrouver les barres
  secondaires: 0.5,     // poids des temps secondaires par rapport au premier temps
  subdivisions: [1, 2, 3, 4],
  complexite: { 1: 0, 2: 0.006, 3: 0.02, 4: 0.016 }, // coût d'écriture d'une subdivision du tatum
  legato: 0.75,         // trou (en tatums) en dessous duquel une note va jusqu'à la suivante
  tenue: 1,             // une note qui dure ce nombre de tatums après l'attaque suivante de sa main est « tenue »
  mesure: null,         // imposée : '3/4', ou une suite dans l'ordre du morceau, '3/4 4/4' ; sinon estimée
  tatum: null,          // valeur imposée du tatum : 4 (noire), 8 (croche) ou 16 (double croche)
  tonalite: null,       // imposée, ex. 'es mineur' ou { tonique: 3, mode: 'mineur' } ; sinon estimée
  partage: null,        // note MIDI fixe de partage des mains ; sinon partage dynamique
};

// Mesures essayées, selon la valeur du tatum : nom, poids de chaque tatum de la mesure (1 = premier
// temps, puis temps secondaires), et préférence a priori.
const MESURES = {
  8: [['4/4', [1, 0, .3, 0, .6, 0, .3, 0], 1.05], ['3/4', [1, 0, .4, 0, .4, 0], 1.02], ['2/4', [1, 0, .4, 0], 0.97],
    ['6/8', [1, 0, 0, .5, 0, 0], 1], ['12/8', [1, 0, 0, .3, 0, 0, .6, 0, 0, .3, 0, 0], 1], ['3/8', [1, 0, 0], 0.85]],
  4: [['4/4', [1, .3, .6, .3], 1.05], ['3/4', [1, .4, .4], 1.03], ['2/4', [1, .4], 0.97]],
  16: [['4/4', [1, 0, 0, 0, .3, 0, 0, 0, .6, 0, 0, 0, .3, 0, 0, 0], 1.05], ['3/4', [1, 0, 0, 0, .4, 0, 0, 0, .4, 0, 0, 0], 1],
    ['2/4', [1, 0, 0, 0, .4, 0, 0, 0], 0.97], ['6/8', [1, 0, 0, 0, 0, 0, .5, 0, 0, 0, 0, 0], 1]],
};

const AUTO = ['4/4', '3/4', '6/8'];
const median = (xs) => { const s = [...xs].sort((a, b) => a - b); return s.length ? s[Math.floor(s.length / 2)] : 0; };
const moyenne = (xs) => xs.reduce((a, b) => a + b, 0) / (xs.length || 1);

export function lisser(evenements, opts = {}) {
  const o = { ...OPTIONS_LISSAGE, ...opts, complexite: { ...OPTIONS_LISSAGE.complexite, ...(opts.complexite || {}) } };
  const brutes = notesDe(evenements).notes;

  // 1. Nettoyage.
  const notes = brutes.filter((n) => n.velocite >= o.velociteMin && n.fin - n.debut >= o.dureeMinMs);
  const ecartees = brutes.length - notes.length;
  if (notes.length < 2) throw new Error('trop peu de notes pour écrire une partition');

  // 2. Accords : attaques groupées.
  const groupes = [];
  for (const n of notes) {
    const g = groupes[groupes.length - 1];
    if (g && n.debut - g.premier <= o.accordMs) g.notes.push(n);
    else groupes.push({ premier: n.debut, notes: [n] });
  }
  for (const g of groupes) {
    g.t = moyenne(g.notes.map((n) => n.debut));
    g.poids = g.notes.reduce((s, n) => s + 0.4 + n.velocite / 127, 0);
  }

  // 3. Pulsation et mesure.
  const puls = pulsation(groupes, o);
  const { battues, places, signatures, valeur, tatumMs, score } = puls;
  const pos = positionneur(battues);
  const T = UNITES_RONDE / valeur; // unités par tatum : 24, 12 ou 6
  const subdivisions = valeur === 16 ? o.subdivisions.filter((S) => S <= 2) : o.subdivisions; // pas plus fin que la triple croche

  // 4. Attaques sur la grille : une subdivision par tatum, choisie par coût (écart + complexité).
  for (const g of groupes) { g.p = pos(g.t); g.k = Math.floor(g.p + 0.125); }
  const parTatum = new Map();
  for (const g of groupes) { if (!parTatum.has(g.k)) parTatum.set(g.k, []); parTatum.get(g.k).push(g); }
  const subdivision = new Map();
  let ecartTotal = 0;
  for (const [k, gs] of parTatum) {
    let meilleur = null;
    for (const S of subdivisions) {
      let cout = 0;
      for (const g of gs) { const q = Math.round((g.p - k) * S) / S; cout += (g.p - k - q) ** 2 + (q % 1 ? o.complexite[S] : 0); }
      // Deux attaques distinctes ne doivent pas tomber au même point de la grille.
      const points = new Set(gs.map((g) => Math.round((g.p - k) * S)));
      if (points.size < gs.length) cout += 0.05 * (gs.length - points.size);
      if (!meilleur || cout < meilleur.cout) meilleur = { S, cout };
    }
    subdivision.set(k, meilleur.S);
    for (const g of gs) {
      g.q = k + Math.min(meilleur.S, Math.max(0, Math.round((g.p - k) * meilleur.S))) / meilleur.S; // en tatums
      ecartTotal += Math.abs(g.p - g.q);
    }
  }
  const origine = Math.floor(Math.min(...groupes.map((g) => g.q)));
  // Mesures : une par barre, de la première barre (après une éventuelle anacrouse) à la fin.
  const mesures = [];
  for (let k = origine; k < battues.length; k++) if (places[k] === 0) mesures.push({ debut: (k - origine) * T, num: signatures[k].num, den: signatures[k].den });
  if (!mesures.length) mesures.push({ debut: 0, num: signatures[origine].num, den: signatures[origine].den });

  // 5. Mains.
  const parPosition = new Map();
  for (const g of groupes) for (const n of g.notes) {
    const cle = Math.round(g.q * 12);
    if (!parPosition.has(cle)) parPosition.set(cle, { q: g.q, notes: [] });
    parPosition.get(cle).notes.push({ ...n, pFin: pos(n.fin) });
  }
  const positions = [...parPosition.values()].sort((a, b) => a.q - b.q);
  const mains = partagerMains(positions, o);

  // 6. Voix et durées.
  const portees = {};
  for (const [main, accords] of Object.entries(mains)) {
    const { haut, bas } = voixEtDurees(accords, subdivision, o);
    const enUnites = (v) => v.map((a) => ({ ...a, debut: Math.round((a.debut - origine) * T), fin: Math.round((a.fin - origine) * T) }));
    portees[main] = { voix: enUnites(haut), tenues: enUnites(bas.voix), tenuesEnHaut: bas.enHaut };
  }

  // Une main gauche libre reprend les accords que la main droite tenait sous sa mélodie.
  const g = portees.gauche, d = portees.droite;
  if (!d.tenuesEnHaut) {
    const occupe = (a) => [...g.voix, ...g.tenues].some((b) => b.debut < a.fin && b.fin > a.debut);
    const rendues = d.tenues.filter((a) => !occupe(a));
    if (rendues.length) {
      d.tenues = d.tenues.filter((a) => !rendues.includes(a));
      g.voix = [...g.voix, ...rendues].sort((x, y) => x.debut - y.debut);
    }
  }

  // 7. Tonalité.
  const tonalite = o.tonalite ? lireTonalite(o.tonalite) : estimerTonalite(notes);

  return {
    tatumMs, valeur, T, battues,
    tempo: Math.round(60000 / (tatumMs * valeur / 4)),
    mesures,
    tonalite, portees,
    stats: { notes: notes.length, ecartees, attaques: groupes.length, ecartMoyen: ecartTotal / groupes.length, tatums: battues.length, score: Math.round(score) },
  };
}

// ---------- Pulsation et mesure ----------
function pulsation(groupes, o) {
  const PAS = 10;
  // Tatum de départ : l'écart le plus fréquent entre attaques successives.
  const histo = new Float64Array(121);
  for (let i = 1; i < groupes.length; i++) {
    const b = Math.round((groupes[i].t - groupes[i - 1].t) / PAS);
    if (b >= 10 && b <= 120) for (let j = -2; j <= 2; j++) if (b + j <= 120) histo[b + j] += 1 - Math.abs(j) / 3;
  }
  let T0 = 0, max = -1;
  for (let b = 10; b <= 120; b++) if (histo[b] > max) { max = histo[b]; T0 = b * PAS; }

  // Période locale : médiane des écarts proches du tatum dans une fenêtre de ±4 s.
  const localeEn = (t) => {
    const proches = [];
    for (let i = 1; i < groupes.length; i++) {
      if (Math.abs(groupes[i].t - t) > 4000) continue;
      const d = groupes[i].t - groupes[i - 1].t;
      if (d > 0.65 * T0 && d < 1.5 * T0) proches.push(d);
      else if (d > 1.7 * T0 && d < 2.4 * T0) proches.push(d / 2);
    }
    return proches.length >= 3 ? median(proches) : T0;
  };

  // Enveloppes : toutes les attaques (env), et les accents (fort) : accords, basses, notes longues,
  // et notes jouées plus fort que leurs voisines.
  const derniere = groupes[groupes.length - 1].t;
  const N = Math.ceil(derniere / PAS) + 2;
  const env = new Float64Array(N), fort = new Float64Array(N);
  const crete = median(groupes.map((g) => g.poids)) || 1;
  const velMax = groupes.map((g) => Math.max(...g.notes.map((n) => n.velocite)));
  groupes.forEach((g, i) => {
    const duree = Math.max(...g.notes.map((n) => n.fin)) - g.t;
    const voisins = velMax.slice(Math.max(0, i - 6), i + 7);
    const appui = Math.max(0, Math.min(1, (velMax[i] - median(voisins)) / 15));
    const basse = Math.max(0, Math.min(2, (60 - Math.min(...g.notes.map((n) => n.note))) / 12)); // plus la basse est grave, plus elle marque le temps
    const accent = (g.notes.length >= 3 ? 1 : 0) + o.poidsBasse * basse + Math.min(1.5, duree / (4 * T0)) + appui;
    for (let j = -3; j <= 3; j++) {
      const b = Math.round(g.t / PAS) + j;
      if (b >= 0 && b < N) { const w = Math.exp(-(j * j) / 4); env[b] += (g.poids / crete) * w; fort[b] += accent * w; }
    }
  });
  const periode = new Float64Array(N);
  for (let i = 0, maj = -Infinity, P = T0; i < N; i++) { if (i * PAS - maj >= 250) { P = localeEn(i * PAS); maj = i * PAS; } periode[i] = P / PAS; }

  // Valeur du tatum : celle qui met la noire le plus près de 90 à la minute.
  const noireA = (v) => 60000 / (T0 * v / 4);
  const valeur = o.tatum || [4, 8, 16].reduce((m, v) => (Math.abs(Math.log(noireA(v) / 90)) < Math.abs(Math.log(noireA(m) / 90)) ? v : m), 8);
  // Sans mesure imposée : 4/4, 3/4 et 6/8 seulement. 2/4 contre 4/4, ou 12/8 contre 6/8, ne se
  // distinguent pas aux accents (deux mesures de l'une font une mesure de l'autre) : à imposer.
  // Mesure imposée : une seule (« 3/4 ») ou une suite (« 3/4 4/4 »), parcourue dans l'ordre ; le suivi
  // cherche alors seulement où passer de l'une à la suivante.
  const table = MESURES[valeur] || MESURES[8];
  const suite = o.mesure ? String(o.mesure).trim().split(/[\s,]+/) : null;
  const candidats = suite ? suite.map((nom) => table.find(([n]) => n === nom) || (() => { throw new Error(`mesure ${nom} non prise en charge avec un tatum à la ${valeur} (possibles : ${table.map(([n]) => n).join(', ')})`); })())
    : table.filter(([nom]) => AUTO.includes(nom));
  o = { ...o, enSuite: !!suite };

  const { battues: b, places, mesures: im, score } = suivre(env, fort, periode, candidats, o);
  let battues = b.map((t) => t * PAS);
  const L = (i) => candidats[im[i]][1].length;
  // Prolonge la grille d'une période de chaque côté, pour couvrir toutes les notes.
  const P0 = battues[1] - battues[0], P1 = battues[battues.length - 1] - battues[battues.length - 2];
  while (battues[0] > groupes[0].t - P0) { battues.unshift(battues[0] - P0); places.unshift((places[0] - 1 + L(0)) % L(0)); im.unshift(im[0]); }
  const fin = Math.max(...groupes.flatMap((g) => g.notes.map((n) => n.fin)));
  while (battues[battues.length - 1] < fin + P1) { const k = battues.length - 1; battues.push(battues[k] + P1); places.push((places[k] + 1) % L(k)); im.push(im[k]); }
  const ecarts = battues.slice(1).map((t, i) => t - battues[i]);
  const signatures = im.map((m) => { const [num, den] = candidats[m][0].split('/').map(Number); return { num, den, tatums: candidats[m][1].length }; });
  return { battues, places, signatures, valeur, tatumMs: median(ecarts), score };
}

// Programmation dynamique sur (instant, mesure, place dans la mesure). Chaque tatum gagne l'enveloppe
// des attaques à son instant, plus les accents pondérés par le poids de sa place dans la mesure
// (poids centrés : un accent sur une place faible coûte) ; il paie son écart à la période locale et
// un petit coût fixe. On peut changer de mesure à une barre, moyennant un coût.
// Renvoie les instants (en pas), les places et l'indice de la mesure de chaque tatum.
function suivre(env, fort, periode, candidats, o) {
  const N = env.length;
  const etats = []; // { m, j, poids }
  const premier = [], dernier = [];
  candidats.forEach(([, profil, prior], m) => {
    premier[m] = etats.length;
    const p = profil.map((w, j) => (j === 0 ? w : w * o.secondaires)), moyP = moyenne(p);
    p.forEach((w, j) => etats.push({ m, j, poids: w - moyP, bonus: j === 0 ? Math.log(prior) * 4 : 0 }));
    dernier[m] = etats.length - 1;
  });
  const E = etats.length;
  const C = new Float64Array(N * E).fill(-Infinity), precT = new Int32Array(N * E).fill(-1), precE = new Int32Array(N * E).fill(-1);
  // Pour chaque instant : les deux meilleures fins de mesure (pour changer de mesure).
  const fin1 = new Float64Array(N).fill(-Infinity), fin1m = new Int32Array(N).fill(-1), fin2 = new Float64Array(N).fill(-Infinity), fin2m = new Int32Array(N).fill(-1);
  // Pour chaque instant et chaque mesure : le meilleur état, quelle que soit la place (mesure écourtée).
  const M = candidats.length, partout = new Float64Array(N * M).fill(-Infinity), partoutE = new Int32Array(N * M).fill(-1);
  const penalite = new Float64Array(400);
  for (let t = 0; t < N; t++) {
    // Un tatum dure de 0,6 à 1,6 période (écart pénalisé), ou jusqu'à 2,6 périodes : une hésitation,
    // au coût fixe, que le suivi n'emploie que si les barres l'exigent.
    const P = periode[t], lo = Math.max(0, Math.floor(t - (o.hesitation < Infinity ? 2.6 : 1.6) * P)), hi = Math.floor(t - 0.6 * P);
    for (let d = t - hi; d <= t - lo; d++) penalite[d] = (d > 1.6 * P ? o.hesitation : o.souplesse * Math.log(d / P) ** 2) + o.coutTatum;
    for (let e = 0; e < E; e++) {
      const { m, j } = etats[e];
      const ep = j === 0 ? dernier[m] : e - 1;
      let best = o.enSuite && m > 0 ? -Infinity : 0, bt = -1, be = -1; // 0 : la grille peut commencer ici (au début d'une suite imposée)
      for (let tau = lo; tau <= hi; tau++) {
        const pen = penalite[t - tau];
        const c = C[tau * E + ep] - pen;
        if (c > best) { best = c; bt = tau; be = ep; }
        if (j === 0) { // mesure écourtée : on repart au premier temps depuis n'importe quelle place
          const c3 = partout[tau * M + m] - pen - o.recalage;
          if (c3 > best && partoutE[tau * M + m] !== dernier[m]) { best = c3; bt = tau; be = partoutE[tau * M + m]; }
        }
        if (j === 0 && o.enSuite) { // suite imposée : on ne peut venir que de la mesure précédente, sans coût
          if (m > 0) { const c2 = C[tau * E + dernier[m - 1]] - pen; if (c2 > best) { best = c2; bt = tau; be = dernier[m - 1]; } }
        } else if (j === 0) { // changement de mesure
          const [v, vm] = fin1m[tau] !== m ? [fin1[tau], fin1m[tau]] : [fin2[tau], fin2m[tau]];
          if (vm >= 0 && v - pen - o.changementMesure > best) { best = v - pen - o.changementMesure; bt = tau; be = dernier[vm]; }
        }
      }
      const i = t * E + e;
      C[i] = env[t] + o.accent * etats[e].poids * fort[t] + etats[e].bonus + best;
      precT[i] = bt; precE[i] = be;
      if (C[i] > partout[t * M + m]) { partout[t * M + m] = C[i]; partoutE[t * M + m] = e; }
      if (e === dernier[m]) {
        if (C[i] > fin1[t]) { if (fin1m[t] !== m) { fin2[t] = fin1[t]; fin2m[t] = fin1m[t]; } fin1[t] = C[i]; fin1m[t] = m; }
        else if (C[i] > fin2[t] && fin1m[t] !== m) { fin2[t] = C[i]; fin2m[t] = m; }
      }
    }
  }
  let bt = -1, be = 0;
  for (let t = Math.max(0, Math.floor(N - 1 - periode[N - 1])); t < N; t++) for (let e = 0; e < E; e++) if (bt < 0 || C[t * E + e] > C[bt * E + be]) { bt = t; be = e; }
  const battues = [], places = [], mesures = [];
  for (let t = bt, e = be; t >= 0; ) { battues.unshift(t); places.unshift(etats[e].j); mesures.unshift(etats[e].m); const i = t * E + e; t = precT[i]; e = precE[i]; }
  return { battues, places, mesures, score: C[bt * E + be] };
}

// Temps (ms) -> position en tatums, par interpolation entre les battues.
function positionneur(b) {
  return (t) => {
    let lo = 0, hi = b.length - 1;
    if (t <= b[0]) return (t - b[0]) / (b[1] - b[0]);
    if (t >= b[hi]) return hi + (t - b[hi]) / (b[hi] - b[hi - 1]);
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (b[m] <= t) lo = m; else hi = m; }
    return lo + (t - b[lo]) / (b[hi] - b[lo]);
  };
}

// ---------- Mains ----------
// À chaque attaque, on cherche la coupure (entre deux hauteurs) qui laisse chaque main près de sa
// position récente, sans lui demander un écart impossible avec les notes qu'elle tient encore.
function partagerMains(positions, o) {
  const mains = { droite: [], gauche: [] };
  let cD = 67, cG = 48, qPrec = 0;
  const tenues = { droite: [], gauche: [] };
  for (const { q, notes: ns } of positions) {
    ns.sort((a, b) => a.note - b.note);
    // Une main au repos revient peu à peu vers sa place habituelle.
    const repos = Math.min(1, (q - qPrec) / 16); qPrec = q;
    cD += (67 - cD) * repos * 0.5; cG += (48 - cG) * repos * 0.5;
    for (const m of ['droite', 'gauche']) tenues[m] = tenues[m].filter((n) => n.pFin > q + 0.5);
    let coupe;
    if (o.partage != null) { coupe = ns.findIndex((n) => n.note >= o.partage); if (coupe < 0) coupe = ns.length; }
    else {
      let meilleur = Infinity;
      for (let s = 0; s <= ns.length; s++) {
        const g = ns.slice(0, s), d = ns.slice(s);
        let c = g.reduce((x, n) => x + Math.abs(n.note - cG), 0) + d.reduce((x, n) => x + Math.abs(n.note - cD), 0);
        for (const [m, nouvelles] of [['gauche', g], ['droite', d]]) {
          if (!nouvelles.length) continue;
          const toutes = [...tenues[m], ...nouvelles].map((n) => n.note);
          const ecart = Math.max(...toutes) - Math.min(...toutes);
          if (ecart > 14) c += 6 * (ecart - 14);
          if (nouvelles.length > 5) c += 50;
        }
        if (c < meilleur) { meilleur = c; coupe = s; }
      }
    }
    const g = ns.slice(0, coupe), d = ns.slice(coupe);
    if (g.length) { mains.gauche.push({ q, notes: g }); tenues.gauche.push(...g); cG = 0.6 * cG + 0.4 * moyenne(g.map((n) => n.note)); }
    if (d.length) { mains.droite.push({ q, notes: d }); tenues.droite.push(...d); cD = 0.6 * cD + 0.4 * moyenne(d.map((n) => n.note)); }
    if (cD < cG + 7) { const m = (cD + cG) / 2; cD = m + 3.5; cG = m - 3.5; }
  }
  return mains;
}

// ---------- Voix et durées ----------
// Dans une main : une note encore enfoncée bien après l'attaque suivante de cette main est tenue
// (seconde voix) ; les autres forment la voix principale. Dans chaque voix, la fin d'une note se
// raccorde à l'attaque suivante (legato, débordement), sinon elle est arrondie au demi-tatum.
function voixEtDurees(accords, subdivision, o) {
  const principale = [], tenue = [];
  accords.forEach((a, i) => {
    const suivant = accords[i + 1]?.q;
    const tenues = suivant === undefined ? [] : a.notes.filter((n) => n.pFin >= suivant + o.tenue);
    const autres = a.notes.filter((n) => !tenues.includes(n));
    if (autres.length) principale.push({ q: a.q, notes: autres });
    if (tenues.length) tenue.push({ q: a.q, notes: tenues });
  });
  const durees = (voix) => voix.map((a, i) => {
    const suivant = voix[i + 1]?.q;
    const pFin = Math.max(...a.notes.map((n) => n.pFin));
    const S = subdivision.get(Math.floor(a.q + 1e-9)) || 1;
    const min = 1 / Math.max(S, 2);
    let fin, staccato = false;
    if (suivant !== undefined && suivant - pFin < o.legato) {
      fin = suivant;
      staccato = (pFin - a.q) / (suivant - a.q) < 0.45 && suivant - a.q <= 1;
    } else {
      fin = a.q + Math.max(min, Math.floor((pFin - a.q) * 2 + 0.3) / 2);
      // La fin tombe sur la grille du tatum où elle arrive (une attaque en triolet + un demi-tatum n'y est pas).
      const Sf = subdivision.get(Math.floor(fin + 1e-9)) || 2;
      fin = Math.round(fin * Sf) / Sf;
      if (fin <= a.q) fin = a.q + min;
      if (suivant !== undefined) fin = Math.min(fin, suivant);
    }
    return { debut: a.q, fin, notes: [...new Set(a.notes.map((n) => n.note))].sort((x, y) => x - y), staccato };
  });
  const haut = durees(principale), bas = durees(tenue);
  const moy = (v) => moyenne(v.flatMap((a) => a.notes));
  return { haut, bas: { voix: bas, enHaut: bas.length > 0 && haut.length > 0 && moy(bas) > moy(haut) } };
}

// ---------- Tonalité ----------
const PROFILS = {
  majeur: [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88],
  mineur: [6.33, 2.68, 3.52, 5.38, 2.6, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17],
};
// Nombre d'altérations à la clé (dièses positifs, bémols négatifs) des tonalités majeures, par tonique.
const QUINTES_MAJEUR = [0, -5, 2, -3, 4, -1, -6, 1, -4, 3, -2, 5];
export function estimerTonalite(notes) {
  const h = new Array(12).fill(0);
  for (const n of notes) h[n.note % 12] += Math.min(n.fin - n.debut, 2000) * (0.5 + n.velocite / 254);
  const corr = (p, r) => {
    const y = p.map((_, i) => p[(i - r + 12) % 12]);
    const mx = moyenne(h), my = moyenne(y);
    let sxy = 0, sx = 0, sy = 0;
    for (let i = 0; i < 12; i++) { sxy += (h[i] - mx) * (y[i] - my); sx += (h[i] - mx) ** 2; sy += (y[i] - my) ** 2; }
    return sxy / Math.sqrt(sx * sy || 1);
  };
  let best = null;
  for (const mode of ['majeur', 'mineur']) for (let r = 0; r < 12; r++) { const c = corr(PROFILS[mode], r); if (!best || c > best.c) best = { c, tonique: r, mode }; }
  // Majeur et relatif mineur partagent l'armure et se confondent souvent : les basses départagent
  // (la tonique y revient plus que la sixte ou la tierce).
  const relatif = best.mode === 'majeur' ? { tonique: (best.tonique + 9) % 12, mode: 'mineur' } : { tonique: (best.tonique + 3) % 12, mode: 'majeur' };
  relatif.c = corr(PROFILS[relatif.mode], relatif.tonique);
  if (best.c - relatif.c < 0.15) {
    const basses = new Array(12).fill(0);
    const parDebut = new Map();
    for (const n of notes) { const k = Math.round(n.debut / 50); if (!parDebut.has(k) || parDebut.get(k).note > n.note) parDebut.set(k, n); }
    for (const n of parDebut.values()) if (n.note < 60) basses[n.note % 12] += Math.min(n.fin - n.debut, 3000);
    if (basses[relatif.tonique] > basses[best.tonique]) best = relatif;
  }
  return tonaliteDe(best.tonique, best.mode);
}
function tonaliteDe(tonique, mode) {
  const quintes = mode === 'majeur' ? QUINTES_MAJEUR[tonique] : QUINTES_MAJEUR[(tonique + 3) % 12];
  return { tonique, mode, quintes };
}
const NOMS_LY = { c: 0, d: 2, e: 4, f: 5, g: 7, a: 9, b: 11 };
function lireTonalite(t) {
  if (typeof t === 'object') return tonaliteDe(t.tonique, t.mode);
  const m = String(t).trim().toLowerCase().match(/^([a-g])(is|es|s)?\s+(majeur|mineur|major|minor)$/);
  if (!m) throw new Error(`tonalité « ${t} » : écrire par exemple « es mineur » ou « g majeur » (noms LilyPond)`);
  const alt = m[2] === 'is' ? 1 : m[2] ? -1 : 0;
  return tonaliteDe((NOMS_LY[m[1]] + alt + 12) % 12, /^maj/.test(m[3]) ? 'majeur' : 'mineur');
}
