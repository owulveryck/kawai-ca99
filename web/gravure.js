// Partition lissée (web/lissage.js) -> mise en page commune aux rédacteurs (web/lilypond.js, web/mei.js) :
// mesures, et pour chaque portée et chaque voix, la suite des éléments de chaque mesure, durées déjà
// découpées aux barres et aux temps (liées), tatums partagés en trois groupés en triolets ; clés et 8va
// mesure par mesure ; orthographe des notes selon la tonalité (armure, sensible).
import { UNITES_RONDE } from './lissage.js';

export const LETTRES = ['c', 'd', 'e', 'f', 'g', 'a', 'b'];
export const PC = [0, 2, 4, 5, 7, 9, 11];
const ORDRE_DIESES = ['f', 'c', 'g', 'd', 'a', 'e', 'b'];
// Valeurs écrites, en unités de 1/96 de ronde, de la plus longue à la plus courte : [unités, figure, points].
export const VALEURS = [[144, 1, 1], [96, 1, 0], [72, 2, 1], [48, 2, 0], [36, 4, 1], [24, 4, 0], [18, 8, 1], [12, 8, 0], [9, 16, 1], [6, 16, 0], [3, 32, 0]];
export const VALEUR = new Map(VALEURS.map(([u, f, p]) => [u, { figure: f, points: p }]));

// ---------- Noms des notes ----------
export function armure(quintes) {
  const a = Object.fromEntries(LETTRES.map((l) => [l, 0]));
  if (quintes > 0) for (const l of ORDRE_DIESES.slice(0, quintes)) a[l] = 1;
  else for (const l of [...ORDRE_DIESES].reverse().slice(0, -quintes)) a[l] = -1;
  return a;
}
export function orthographe({ tonique, mode, quintes }) {
  const cle = armure(quintes);
  const diatonique = (pc) => LETTRES.find((l) => (PC[LETTRES.indexOf(l)] + cle[l] + 12) % 12 === pc);
  const lt = diatonique(tonique);
  return Array.from({ length: 12 }, (_, pc) => {
    const l = diatonique(pc);
    if (l) return { lettre: l, alt: cle[l] };
    if (mode === 'mineur' && pc === (tonique + 11) % 12) { // sensible du mineur harmonique
      const l7 = LETTRES[(LETTRES.indexOf(lt) + 6) % 7];
      return { lettre: l7, alt: ((pc - PC[LETTRES.indexOf(l7)] + 18) % 12) - 6 };
    }
    let meilleur = null;
    for (const [i, l] of LETTRES.entries()) {
      const alt = ((pc - PC[i] + 18) % 12) - 6;
      if (Math.abs(alt) > 1) continue;
      const cout = Math.abs(alt - cle[l]) * 10 + (quintes < 0 ? alt : -alt);
      if (!meilleur || cout < meilleur.cout) meilleur = { cout, lettre: l, alt };
    }
    return { lettre: meilleur.lettre, alt: meilleur.alt };
  });
}
// Note MIDI -> { lettre, alt, octave } (octave scientifique : do central = do 4).
export function epeler(midi, noms) {
  const n = noms[midi % 12];
  return { ...n, octave: (midi - n.alt - PC[LETTRES.indexOf(n.lettre)]) / 12 - 1 };
}

// ---------- Découpage des durées ----------
// Une durée qui commence sur un temps et couvre des temps entiers s'écrit d'un seul tenant si une
// valeur existe ; sinon elle est coupée au temps suivant, puis à la plus grande valeur bien placée.
function decouper(o, d, temps) {
  const out = [];
  while (d > 0) {
    if (o % temps === 0 && d >= temps) {
      let span = Math.floor(d / temps) * temps;
      while (span > 0 && !VALEUR.has(span)) span -= temps;
      if (span > 0) { out.push(span); o += span; d -= span; continue; }
    }
    const limite = Math.min(d, temps - (o % temps));
    const v = VALEURS.find(([v, , p]) => v <= limite && o % (p ? v / 3 : v / 2) === 0)?.[0]
      ?? VALEURS.find(([v]) => v <= limite)?.[0];
    if (!v) throw new Error(`durée impossible à écrire (${d} unités, à ${o} dans la mesure)`);
    out.push(v); o += v; d -= v;
  }
  return out;
}

// ---------- Mise en page ----------
// Élément : { notes: [midi] | null (silence), duree (unités écrites), lie (vers le suivant),
//             staccato, debut (unités, position réelle), position (dans la mesure, temps compris) }
// ou       { triolet: [éléments], debut, position }  (durées écrites : ×3/2 de la durée réelle).
export function mettreEnPage(partition) {
  const { portees, tonalite, T } = partition;
  const noms = orthographe(tonalite);
  const toutes = Object.values(portees).flatMap((p) => [...p.voix, ...p.tenues]);
  const finU = Math.max(...toutes.map((a) => a.fin));
  // Mesures : [début, fin) en unités, avec leur chiffrage ; la première est l'anacrouse s'il y en a une.
  const avecDuree = (m) => ({ ...m, duree: (m.num * UNITES_RONDE) / m.den, temps: m.den === 8 && m.num % 3 === 0 ? 36 : UNITES_RONDE / m.den });
  const barres = partition.mesures.map(avecDuree);
  const mesures = [];
  if (barres[0].debut > 0) mesures.push({ ...barres[0], debut: 0, fin: barres[0].debut, anacrouse: true });
  barres.forEach((b, i) => mesures.push({ ...b, fin: barres[i + 1]?.debut ?? b.debut + b.duree }));
  while (mesures[mesures.length - 1].fin < finU) { const d = mesures[mesures.length - 1]; mesures.push({ ...d, debut: d.fin, fin: d.fin + d.duree, anacrouse: false }); }
  const totalU = mesures[mesures.length - 1].fin;
  const anacrouse = mesures[0].anacrouse ? mesures[0].fin : 0;
  const mesureDe = (u) => mesures.findIndex((m) => u >= m.debut && u < m.fin);
  // Décalage dans la mesure ; l'anacrouse est la fin d'une mesure complète.
  const position = (u, im) => u - mesures[im].debut + (mesures[im].anacrouse ? mesures[im].duree - anacrouse : 0);

  // Une voix -> la liste des éléments de chaque mesure.
  const decouperVoix = (accords) => {
    const segs = [];
    let t = 0;
    for (const a of accords) {
      if (a.debut > t) segs.push({ debut: t, fin: a.debut });
      if (a.fin > a.debut) segs.push({ ...a });
      t = Math.max(t, a.fin);
    }
    if (t < totalU) segs.push({ debut: t, fin: totalU });
    // Tatums en triolet : une limite de note tombe au tiers ou aux deux tiers du tatum.
    const triolet = new Set();
    for (const s of segs) if (s.notes) for (const b of [s.debut, s.fin]) { const r = b % T; if (r && (r === T / 3 || r === (2 * T) / 3)) triolet.add(Math.floor(b / T)); }
    const coupures = new Set(mesures.map((m) => m.debut));
    for (const k of triolet) { coupures.add(k * T); coupures.add((k + 1) * T); }
    const morceaux = [];
    for (const s of segs) {
      const bornes = [s.debut, ...[...coupures].filter((c) => c > s.debut && c < s.fin).sort((a, b) => a - b), s.fin];
      for (let i = 0; i < bornes.length - 1; i++) morceaux.push({ ...s, debut: bornes[i], fin: bornes[i + 1], lie: i < bornes.length - 2, premier: i === 0 });
    }
    const element = (m, duree, lie, premier, debut) => {
      if (!VALEUR.has(duree)) throw new Error(`valeur impossible à écrire (${duree} unités)`);
      return m.notes ? { notes: m.notes, duree, lie, staccato: !!(m.staccato && premier), debut } : { notes: null, duree, debut };
    };
    const parMesure = mesures.map(() => []);
    for (let i = 0; i < morceaux.length; i++) {
      const m = morceaux[i], im = mesureDe(m.debut);
      const k = Math.floor(m.debut / T);
      if (triolet.has(k)) {
        const groupe = [];
        while (i < morceaux.length && Math.floor(morceaux[i].debut / T) === k) {
          const x = morceaux[i++];
          groupe.push(element(x, ((x.fin - x.debut) * 3) / 2, !!(x.notes && x.lie), x.premier, x.debut));
        }
        i--;
        parMesure[im].push({ triolet: groupe, debut: m.debut, position: position(m.debut, im), duree: T });
        continue;
      }
      const parts = decouper(position(m.debut, im), m.fin - m.debut, mesures[im].temps);
      let u = m.debut;
      parts.forEach((d, j) => {
        const e = element(m, d, m.notes ? (j < parts.length - 1 || m.lie) : false, m.premier && j === 0, u);
        e.position = position(u, im);
        parMesure[im].push(e); u += d;
      });
    }
    return parMesure;
  };

  // Clé de chaque mesure, selon la hauteur moyenne des notes (avec une marge pour ne pas osciller).
  const cles = (p, initiale) => {
    let cle = initiale;
    return mesures.map(({ debut: d, fin: f }) => {
      const h = [...p.voix, ...p.tenues].filter((a) => a.debut >= d && a.debut < f).flatMap((a) => a.notes);
      if (h.length) { const m = h.reduce((x, y) => x + y, 0) / h.length; if (cle === 'treble' && m < 56) cle = 'bass'; else if (cle === 'bass' && m > 65) cle = 'treble'; }
      return cle;
    });
  };
  // 8va : passages de main droite très aigus (hauteur moyenne au-dessus du do 6, avec une marge).
  const ottavas = (p, actif) => {
    let o = false;
    return mesures.map(({ debut: d, fin: f }) => {
      if (!actif) return false;
      const h = p.voix.filter((a) => a.debut >= d && a.debut < f).flatMap((a) => a.notes);
      if (h.length) { const m = h.reduce((x, y) => x + y, 0) / h.length; if (!o && m >= 84) o = true; else if (o && m < 79) o = false; }
      return o;
    });
  };
  const portee = (p, initiale) => ({
    cles: cles(p, initiale),
    ottavas: ottavas(p, initiale === 'treble'),
    voix: decouperVoix(p.voix),
    tenues: p.tenues.length ? decouperVoix(p.tenues) : null,
    tenuesEnHaut: !!p.tenuesEnHaut,
  });

  return {
    noms, mesures, anacrouse, T, valeur: partition.valeur, tempo: partition.tempo, tonalite,
    compose: barres[0].temps === 36, tatumMs: partition.tatumMs,
    portees: { droite: portee(portees.droite, 'treble'), gauche: portee(portees.gauche, 'bass') },
  };
}
