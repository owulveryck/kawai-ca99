// Suivi de partition : où en est le jeu, note après note, dans un morceau connu d'avance.
// Module pur, sans DOM, partagé entre la page et tools/eprouver-suivi.mjs.
//
// La partition est une suite d'instants (les notes attaquées ensemble). Pour chaque instant, on garde
// le coût du meilleur chemin qui y mène, compte tenu de tout ce qui a été joué ; chaque note jouée met
// à jour ces coûts (Viterbi en ligne). Un chemin peut rester sur l'instant, avancer, sauter quelques
// instants (notes oubliées), ou repartir d'ailleurs (reprise, saut). Fausse note, note en trop et oubli
// coûtent un peu et ne bloquent rien. Le tempo propre à chaque chemin n'est qu'un indice : son coût est
// plafonné, si bien qu'on peut ralentir ou s'arrêter.

const COUTS = {
  voisine: 2.5,      // note de l'instant d'à côté : mains décalées, accord étalé
  proche: 4,         // à un ou deux demi-tons, ou à l'octave : doigt à côté
  fausse: 5,         // note sans rapport
  rejouee: 3,        // même note frappée deux fois dans le même instant
  saut: 0.6,         // par instant sauté
  oubli: 0.3,        // par note manquante dans l'instant quitté…
  oubliMax: 0.9,     // … au plus
  tempoMax: 2.5,     // écart au tempo, au plus
  attente: 1.5,      // rester longtemps sur un instant, au plus
  reprise: 7,        // repartir un peu plus haut
  ailleurs: 10,      // repartir n'importe où
};
const PORTEE = 8;         // instants que l'on peut avancer d'un coup
const REPRISE_MS = 15000; // ce que « un peu plus haut » veut dire, en temps de partition
const MEME_ACCORD_MS = 5;
const NEUF = 0x7FFFFFFF;  // premier pas d'un chemin, dans les retours arrière
const MEMOIRE = 600;      // notes dont l'instant peut encore être corrigé
const SUR = 0.8;          // confiance à partir de laquelle la mesure affichée peut reculer ou sauter
const SUITE = 0.3;        // confiance qui suffit pour passer à la mesure suivante
const CONFIRMER = 4;      // notes concordantes avant d'afficher un recul ou un saut

// Repères d'un fichier lu par lireSmf : noires(ms) = position en noires ; mesureDe(noires) = numéro de mesure, à partir de 1.
export function reperes({ chiffrages = [], tempos = [] }) {
  const tp = tempos.length ? tempos : [{ t: 0, noire: 120 }];
  const noires = (ms) => {
    let n = 0;
    for (let i = 0; i < tp.length && ms > tp[i].t; i++) n += ((Math.min(ms, tp[i + 1]?.t ?? Infinity) - tp[i].t) * tp[i].noire) / 60000;
    return n;
  };
  const ch = (chiffrages.length ? chiffrages : [{ t: 0, num: 4, den: 4 }]).map((c) => ({ u: noires(c.t), lg: (c.num * 4) / c.den }));
  let base = 1;
  ch.forEach((c, i) => { if (i) base += Math.ceil((c.u - ch[i - 1].u) / ch[i - 1].lg - 1e-3); c.base = base; });
  const mesureDe = (n) => {
    let c = ch[0];
    for (const x of ch) if (x.u <= n + 1e-3) c = x;
    return c.base + Math.floor((n + 1e-3 - c.u) / c.lg);
  };
  return { noires, mesureDe };
}

// Fichier lu par lireSmf + notes (notesDe) -> instants { t, notes, mesure, ecrites } ; ecrites : les notes reçues, telles quelles.
// On peut ne passer qu'une partie des notes (une main) : les mesures restent celles du morceau.
export function instantsDe(fichier, notes) {
  const { noires, mesureDe } = reperes(fichier);
  const instants = [];
  for (const n of [...notes].sort((a, b) => a.debut - b.debut)) {
    let d = instants[instants.length - 1];
    if (!d || n.debut - d.t > MEME_ACCORD_MS) instants.push(d = { t: n.debut, notes: [], mesure: mesureDe(noires(n.debut)), ecrites: [] });
    d.ecrites.push(n);
    if (!d.notes.includes(n.note)) d.notes.push(n.note);
  }
  return instants;
}

// creerSuivi(instants) -> { jouer(note, tMs), position(), repartir(i), fil }
// fil : pour chaque note jouée, { i (son instant), saut (le jeu repart d'ailleurs) }. Il est corrigé après coup :
// ce qui suit une note dit mieux qu'elle à quel endroit elle appartenait (web/justesse.js s'en sert).
// position : { instant, mesure, confiance, affichee }.
//   confiance (0 à 1) : poids des chemins qui mènent aux environs de cet endroit ; faible quand deux
//   passages se ressemblent trop pour trancher.
//   affichee : la mesure à montrer. Elle passe à la suivante sans attendre, même si un autre
//   passage se ressemble (continuer est le plus plausible), mais ne recule ou ne saute que si le suivi
//   est sûr, sur quelques notes de suite.
export function creerSuivi(instants, couts = {}) {
  const C = { ...COUTS, ...couts }, N = instants.length;
  if (!N) throw new Error('partition vide');
  const jeux = instants.map((x) => new Set(x.notes));
  const T = instants.map((x) => x.t);
  // La mesure « suivante » est la prochaine où l'on attaque une note : une tenue peut en couvrir plusieurs.
  const suivante = new Map();
  for (let i = 1; i < N; i++) if (instants[i].mesure !== instants[i - 1].mesure) suivante.set(instants[i - 1].mesure, instants[i].mesure);
  let cout, entree, allure, jouees; // par instant : coût, heure d'arrivée, ms jouées par ms écrite, notes justes
  let dernier, ici, confiance, affichee, ailleurs;
  const fil = [];
  let retours = []; // par note récente : d'où vient le meilleur chemin de chaque instant (-1 - i : par un saut)

  function repartir(i = 0) {
    cout = new Float64Array(N).fill(C.ailleurs); cout[i] = 0;
    entree = new Float64Array(N).fill(NaN); // NaN : aucun instant encore joué sur ce chemin
    allure = new Float64Array(N).fill(1);
    jouees = new Uint8Array(N);
    dernier = new Map(); ici = i; confiance = 1;
    affichee = instants[i].mesure; ailleurs = 0; retours = [];
  }

  const coutNote = (p, j) => {
    if (jeux[j].has(p)) return 0;
    if (jeux[j - 1]?.has(p) || jeux[j + 1]?.has(p)) return C.voisine;
    for (const d of [1, 2, 12]) if (jeux[j].has(p - d) || jeux[j].has(p + d)) return C.proche;
    return C.fausse;
  };

  function jouer(p, t) {
    const c2 = new Float64Array(N).fill(Infinity), e2 = new Float64Array(N), a2 = new Float64Array(N), j2 = new Uint8Array(N), d2 = new Int32Array(N);
    const note = new Float64Array(N);
    let mini = 0;
    for (let i = 0; i < N; i++) { note[i] = coutNote(p, i); if (cout[i] < cout[mini]) mini = i; }
    const pose = (j, c, e, a, n, d) => { if (c < c2[j]) { c2[j] = c; e2[j] = e; a2[j] = a; j2[j] = n; d2[j] = d; } };
    const avant = dernier.get(p) ?? -Infinity;

    for (let i = 0; i < N; i++) {
      const c = cout[i], neuf = Number.isNaN(entree[i]);
      if (neuf) { pose(i, c + note[i], t, allure[i], note[i] ? 0 : 1, NEUF); continue; }
      const dt = t - entree[i];
      // Rester : fin de l'accord, ou fausse note.
      const rejouee = !note[i] && avant >= entree[i] ? C.rejouee : 0;
      pose(i, c + note[i] + rejouee + (note[i] ? 0 : Math.min(C.attente, dt / 400)), entree[i], allure[i], jouees[i] + (note[i] || rejouee ? 0 : 1), i);
      // Avancer, au besoin par-dessus quelques instants.
      const manque = Math.min(C.oubliMax, C.oubli * Math.max(0, jeux[i].size - jouees[i]));
      for (let k = 1; k <= PORTEE && i + k < N; k++) {
        const j = i + k, ecrit = T[j] - T[i];
        const ecart = Math.log(Math.max(dt, 15) / (ecrit * allure[i]));
        const a = Math.min(4, Math.max(0.25, allure[i] * Math.exp(0.2 * Math.max(-0.7, Math.min(0.7, ecart)))));
        pose(j, c + note[j] + manque + C.saut * (k - 1) + Math.min(C.tempoMax, 2 * ecart * ecart), t, a, note[j] ? 0 : 1, i);
      }
    }
    // Repartir d'ailleurs, sur une note juste.
    for (let j = 0; j < N; j++) if (!note[j]) {
      const recul = T[ici] - T[j];
      pose(j, cout[mini] + (recul >= 0 && recul < REPRISE_MS ? C.reprise : C.ailleurs), t, allure[mini], 1, -1 - mini);
    }

    dernier.set(p, t);
    let m = 0;
    for (let i = 1; i < N; i++) if (c2[i] < c2[m]) m = i;
    const base = c2[m];
    let pres = 0, total = 0;
    for (let i = 0; i < N; i++) { c2[i] -= base; const w = Math.exp(-c2[i]); total += w; if (Math.abs(instants[i].mesure - instants[m].mesure) <= 1) pres += w; }
    cout = c2; entree = e2; allure = a2; jouees = j2; ici = m; confiance = pres / total;
    retracer(d2);
    const vue = instants[m].mesure;
    if (vue === suivante.get(affichee) && confiance >= SUITE) { affichee = vue; ailleurs = 0; }
    else if (confiance < SUR || vue === affichee) ailleurs = 0;
    else if (++ailleurs >= CONFIRMER) { affichee = vue; ailleurs = 0; }
    return position();
  }

  // Remonte le meilleur chemin, jusqu'à retrouver celui qu'on avait déjà.
  function retracer(d2) {
    retours.push(d2); fil.push({ i: ici, saut: false });
    if (retours.length > MEMOIRE) retours.splice(0, MEMOIRE / 3);
    const premier = fil.length - retours.length;
    for (let k = fil.length - 1, j = ici; k >= premier; k--) {
      const d = retours[k - premier][j], saut = d < 0 || d === NEUF;
      fil[k] = { i: j, saut };
      if (d === NEUF) break;
      j = d < 0 ? -1 - d : d;
      if (k > premier && fil[k - 1].i === j) break;
    }
  }

  const position = () => ({ instant: ici, mesure: instants[ici].mesure, confiance, affichee });
  repartir();
  return { jouer, position, repartir, fil };
}
