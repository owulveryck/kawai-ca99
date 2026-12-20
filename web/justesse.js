// Ce qui, dans le jeu, est à côté de la partition : fausses notes, oublis, notes trop tôt ou trop tard.
// Module pur, sans DOM : web/lecteur.js montre le résultat, tools/eprouver-justesse.mjs l'éprouve.
//
// Le suivi (web/suivi.js) dit à quel instant de la partition appartient chaque note jouée. Ici, chaque note
// jouée est rattachée à une note écrite, puis les rythmes sont comparés au tempo du moment : celui des
// notes voisines, jamais un métronome. Ralentir n'est donc pas une faute ; trébucher sur une note en est une.

// Écart toléré : une part de la durée attendue depuis la note précédente, avec un plancher en ms.
export const EXIGENCES = { souple: { part: 0.45, plancher: 110 }, normale: { part: 0.3, plancher: 75 }, stricte: { part: 0.18, plancher: 45 } };
const LONGUE = 700;        // au-delà, une durée ne donne pas plus de marge (ms)
const VOISINS = 5;         // durées regardées de chaque côté pour connaître le tempo du moment
const ETALE = 140;         // retard d'une note sur le reste de son accord, au moins (ms)
const EFFLEUREE = 12;      // vélocité en dessous de laquelle une touche en trop n'est pas une faute
const PERDU = 0.45;        // part de notes justes, alentour, sous laquelle on ne juge plus : on ne joue pas ce morceau

const mediane = (xs) => { const s = [...xs].sort((a, b) => a - b), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
function medianePonderee(xs) { // [valeur, poids]
  const s = [...xs].sort((a, b) => a[0] - b[0]), total = s.reduce((a, x) => a + x[1], 0);
  let c = 0;
  for (const [v, p] of s) if ((c += p) >= total / 2) return v;
  return s[s.length - 1][0];
}

// instants : instantsDe() ; une note écrite marquée « libre » (petite note, trémolo) n'est jugée ni sur le rythme ni sur l'oubli.
// jeu : [{ note, t, v }], fil : celui du suivi, même longueur. fini : plus rien ne suit, on juge aussi les dernières notes.
// Rend { ecrites, jouees } :
//   ecrites : Map(note écrite -> { etat: 'juste' | 'tot' | 'tard' | 'oubliee' | 'remplacee', ecart (ms), part, decale, jouee })
//     decale : la suite a suivi le décalage (une durée trop longue ou trop courte, plutôt qu'une note déplacée)
//   jouees : les notes à côté, [{ note, i (instant), part (place jusqu'au suivant), voulue (note écrite) ou null }]
export function juger(instants, jeu, fil, { fini = false, exigence = 'normale' } = {}) {
  const seuil = EXIGENCES[exigence] || EXIGENCES.normale;
  const ecrites = new Map();
  let jouees = [];
  const n = Math.min(jeu.length, fil.length);
  for (let a = 0; a < n; ) {
    let b = a + 1;
    while (b < n && !fil[b].saut) b++;
    passage(a, b);
    a = b;
  }
  return { ecrites, jouees };

  // Un passage : des notes jouées à la suite, sans saut. Rejoué, il remplace ce qu'on en disait.
  function passage(a, b) {
    const dernierPassage = b === n, i0 = fil[a].i, i1 = fil[b - 1].i, tFin = jeu[n - 1].t;
    const prises = new Map(), temps = new Map(), enTrop = [], juste = [];
    const prendre = (i, p, t) => {
      const x = instants[i]; if (!x || !x.notes.includes(p)) return false;
      const cle = i * 128 + p; if (prises.has(cle)) return false;
      prises.set(cle, t);
      if (!temps.has(i)) temps.set(i, []);
      temps.get(i).push({ p, t });
      return true;
    };
    const libre = (i, p) => instants[i]?.ecrites.some((e) => e.libre && e.note === p);
    for (let k = a; k < b; k++) {
      const { note: p, t, v = 64 } = jeu[k], i = fil[k].i;
      const ok = prendre(i, p, t) || prendre(i - 1, p, t) || prendre(i + 1, p, t) || [i - 2, i - 1, i, i + 1, i + 2].some((j) => libre(j, p));
      juste.push(ok);
      if (!ok && v >= EFFLEUREE) enTrop.push({ k, note: p, t, i });
    }
    const bonnes = juste.filter(Boolean).length;
    if (bonnes < 4 || bonnes < PERDU * (b - a)) return;
    // Alentours d'une note jouée : est-on bien en train de jouer la partition ?
    const suivi = (k) => { const g = Math.max(0, k - a - 6), x = juste.slice(g, k - a + 7); return x.filter(Boolean).length >= PERDU * x.length; };
    const perdu = new Set();
    for (let k = a; k < b; k++) if (!suivi(k)) perdu.add(fil[k].i);

    for (let i = i0; i <= i1; i++) for (const e of instants[i].ecrites) ecrites.delete(e);
    jouees = jouees.filter((x) => x.i < i0 || x.i > i1);

    // Oublis. Le dernier instant attend la suite ; le premier d'une reprise a pu être pris en route.
    const manquees = [];
    for (let i = i0; i <= i1; i++) {
      const clos = i < i1 && (fini || !dernierPassage || i1 >= i + 2 || tFin - Math.min(...(temps.get(i + 1) || [{ t: tFin }]).map((x) => x.t)) > 250);
      for (const e of instants[i].ecrites) {
        if (prises.has(i * 128 + e.note)) ecrites.set(e, { etat: 'juste', ecart: 0 });
        else if (clos && !e.libre && !perdu.has(i) && !(i === i0 && a > 0)) manquees.push({ i, e });
      }
    }
    // Une fausse note remplace la note manquée la plus proche, au même endroit.
    const couples = [];
    for (const x of enTrop) for (const m of manquees) {
      const di = Math.abs(m.i - x.i), dp = Math.abs(m.e.note - x.note);
      if (di <= 1 && dp <= 12) couples.push({ x, m, cout: dp + 3 * di });
    }
    couples.sort((p, q) => p.cout - q.cout);
    for (const { x, m } of couples) if (!x.voulue && !m.jouee) { x.voulue = m.e; x.i = m.i; m.jouee = x.note; }
    for (const m of manquees) {
      // La même hauteur écrite aux deux mains ne fait qu'une touche.
      const memes = m.jouee === undefined ? manquees.find((o) => o.i === m.i && o.e.note === m.e.note && o.jouee !== undefined) : m;
      ecrites.set(m.e, memes ? { etat: 'remplacee', jouee: memes.jouee } : { etat: 'oubliee' });
    }

    // Rythme : heure de chaque instant joué, petites notes et trémolos exclus.
    const suite = [];
    for (let i = i0; i <= i1; i++) {
      const ts = (temps.get(i) || []).filter((x) => !libre(i, x.p));
      if (ts.length) suite.push({ i, t: mediane(ts.map((x) => x.t)), ts });
    }
    const pas = suite.slice(1).map((x, j) => ({ ecrit: instants[x.i].t - instants[suite[j].i].t, joue: x.t - suite[j].t }));
    const ecarts = pas.map((p, j) => {
      const autour = [];
      for (let k = Math.max(0, j - VOISINS); k <= Math.min(pas.length - 1, j + VOISINS); k++) if (k !== j && pas[k].ecrit >= 40 && pas[k].joue > 0) autour.push([pas[k].joue / pas[k].ecrit, pas[k].ecrit]);
      if (autour.length < 3 || p.ecrit < 40) return null;
      const attendu = medianePonderee(autour) * p.ecrit;
      return { e: p.joue - attendu, attendu, marge: Math.max(seuil.plancher, seuil.part * Math.min(attendu, LONGUE)) };
    });
    const noter = (x, notes, ecart, attendu, decale) => {
      if (perdu.has(x.i)) return;
      for (const e of instants[x.i].ecrites) if (notes.some((y) => y.p === e.note) && ecrites.get(e)?.etat === 'juste') ecrites.set(e, { etat: ecart < 0 ? 'tot' : 'tard', ecart, part: Math.abs(ecart) / attendu, decale });
    };
    for (let j = 0; j < ecarts.length; j++) {
      const x = ecarts[j]; if (!x || Math.abs(x.e) <= x.marge) continue;
      const y = ecarts[j + 1];
      if (!y && j + 1 >= ecarts.length && dernierPassage && !fini) break; // la suite dira si la note seule est déplacée
      // Rattrapé aussitôt : la note seule était déplacée. Sinon, tout ce qui suit est décalé.
      const seule = y && y.e * x.e < 0 && Math.abs(y.e) >= 0.5 * Math.abs(x.e);
      noter(suite[j + 1], suite[j + 1].ts, seule ? (x.e - y.e) / 2 : x.e, x.attendu, !seule);
      if (seule) j++;
    }
    // Une note à la traîne de son accord. Un accord égrené dans l'ordre est un arpège, pas une faute.
    for (const x of suite) {
      if (x.ts.length < 2) continue;
      const parTemps = [...x.ts].sort((p, q) => p.t - q.t);
      if (x.ts.length > 2 && (parTemps.every((p, j) => !j || p.p > parTemps[j - 1].p) || parTemps.every((p, j) => !j || p.p < parTemps[j - 1].p))) continue;
      const ref = x.ts.length === 2 ? parTemps[0].t : x.t;
      for (const y of x.ts) if (Math.abs(y.t - ref) > Math.max(ETALE, seuil.plancher * 1.5)) noter(x, [y], y.t - ref, LONGUE, false);
    }

    const heure = new Map(suite.map((x) => [x.i, x.t]));
    for (const x of enTrop) {
      if (!suivi(x.k)) continue;
      const t0 = heure.get(x.i), t1 = heure.get(x.i + 1);
      jouees.push({ note: x.note, i: x.i, voulue: x.voulue || null, part: x.voulue || t0 === undefined || !(t1 > t0) ? 0 : Math.max(0, Math.min(0.8, (x.t - t0) / (t1 - t0))) });
    }
  }
}

// Comptes, et mesures où il y a le plus à reprendre.
export function bilan(instants, { ecrites, jouees }) {
  const b = { justes: 0, fausses: jouees.length, oubliees: 0, tot: 0, tard: 0, mesures: [] }, parMesure = new Map();
  const faute = (m) => parMesure.set(m, (parMesure.get(m) || 0) + 1);
  for (const x of instants) for (const e of x.ecrites) {
    const r = ecrites.get(e); if (!r) continue;
    if (r.etat === 'juste') b.justes++;
    else if (r.etat === 'oubliee') { b.oubliees++; faute(x.mesure); }
    else if (r.etat !== 'remplacee') { b[r.etat]++; faute(x.mesure); }
  }
  for (const x of jouees) faute(instants[x.i].mesure);
  b.mesures = [...parMesure].filter(([, k]) => k > 1).sort((p, q) => q[1] - p[1] || p[0] - q[0]).slice(0, 5).map(([mesure, fautes]) => ({ mesure, fautes }));
  const jugees = b.justes + b.tot + b.tard + b.oubliees + jouees.filter((x) => x.voulue).length;
  b.part = jugees ? b.justes / jugees : null;
  return b;
}
