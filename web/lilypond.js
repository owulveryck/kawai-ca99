// Partition lissée (web/lissage.js) -> texte LilyPond : un système de piano, deux portées.
// Les durées sont découpées aux barres de mesure et aux temps, puis liées ; les tatums partagés
// en trois deviennent des triolets ; les notes sont nommées selon la tonalité (armure, sensible).
import { UNITES_RONDE } from './lissage.js';

const LETTRES = ['c', 'd', 'e', 'f', 'g', 'a', 'b'], PC = [0, 2, 4, 5, 7, 9, 11];
const ORDRE_DIESES = ['f', 'c', 'g', 'd', 'a', 'e', 'b'];
// Valeurs écrites, en unités de 1/96 de ronde, de la plus longue à la plus courte.
const VALEURS = [[144, '1.'], [96, '1'], [72, '2.'], [48, '2'], [36, '4.'], [24, '4'], [18, '8.'], [12, '8'], [9, '16.'], [6, '16'], [3, '32']];
const VALEUR = new Map(VALEURS);
const pointee = (v) => VALEUR.get(v)?.endsWith('.');

// ---------- Noms des notes ----------
function armure(quintes) {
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
const nomLy = ({ lettre, alt }) => lettre + (alt === 1 ? 'is' : alt === -1 ? (lettre === 'e' || lettre === 'a' ? 's' : 'es') : '');
function hauteur(midi, noms) {
  const n = noms[midi % 12];
  const octave = (midi - n.alt - PC[LETTRES.indexOf(n.lettre)]) / 12 - 1;
  const marques = octave - 3;
  return nomLy(n) + (marques > 0 ? "'".repeat(marques) : ','.repeat(-marques));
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
    const v = VALEURS.find(([v]) => v <= limite && o % (pointee(v) ? v / 3 : v / 2) === 0)?.[0]
      ?? VALEURS.find(([v]) => v <= limite)?.[0];
    if (!v) throw new Error(`durée impossible à écrire (${d} unités, à ${o} dans la mesure)`);
    out.push(v); o += v; d -= v;
  }
  return out;
}

// ---------- Partition ----------
export function versLilypond(partition, { titre = '', compositeur = '' } = {}) {
  const { portees, tonalite, T, valeur, tempo } = partition;
  const noms = orthographe(tonalite);
  const toutes = Object.values(portees).flatMap((p) => [...p.voix, ...p.tenues]);
  const finU = Math.max(...toutes.map((a) => a.fin));
  // Mesures : [début, fin) en unités, avec leur chiffrage ; la première est l'anacrouse s'il y en a une.
  const avecDuree = (m) => ({ ...m, duree: (m.num * UNITES_RONDE) / m.den, temps: m.den === 8 && m.num % 3 === 0 ? 36 : UNITES_RONDE / m.den });
  const barres = partition.mesures.map(avecDuree);
  const mesures = [];
  if (barres[0].debut > 0) mesures.push({ ...barres[0], debut: 0, fin: barres[0].debut, anacrouse: true });
  barres.forEach((b, i) => mesures.push({ ...b, fin: barres[i + 1]?.debut ?? b.debut + b.duree }));
  while (mesures[mesures.length - 1].fin < finU) { const d = mesures[mesures.length - 1]; mesures.push({ ...d, debut: d.fin, fin: d.fin + d.duree }); }
  const totalU = mesures[mesures.length - 1].fin;
  const anacrouse = mesures[0].anacrouse ? mesures[0].fin : 0;
  const mesureDe = (u) => mesures.findIndex((m) => u >= m.debut && u < m.fin);

  // Une voix -> un texte par mesure. Les silences d'une voix secondaire sont invisibles (s).
  const ecrireVoix = (accords, { espaces = false } = {}) => {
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
    const texte = (m, d, lie, premier) => {
      const val = VALEUR.get(d);
      if (!val) throw new Error(`valeur impossible à écrire (${d} unités)`);
      if (!m.notes) return (espaces ? 's' : 'r') + val;
      const h = m.notes.map((n) => hauteur(n, noms));
      return (h.length > 1 ? `<${h.join(' ')}>` : h[0]) + val + (lie ? '~' : '') + (m.staccato && premier ? '-.' : '');
    };
    const parMesure = mesures.map(() => []);
    for (let i = 0; i < morceaux.length; i++) {
      const m = morceaux[i], im = mesureDe(m.debut), sortie = parMesure[im];
      const k = Math.floor(m.debut / T);
      if (triolet.has(k)) {
        const groupe = [];
        while (i < morceaux.length && Math.floor(morceaux[i].debut / T) === k) {
          const x = morceaux[i++];
          groupe.push(texte(x, ((x.fin - x.debut) * 3) / 2, x.notes && x.lie, x.premier));
        }
        i--;
        sortie.push(`\\tuplet 3/2 { ${groupe.join(' ')} }`);
        continue;
      }
      // Décalage dans la mesure ; l'anacrouse est la fin d'une mesure complète.
      const me = mesures[im];
      const o = m.debut - me.debut + (me.anacrouse ? me.duree - anacrouse : 0);
      const parts = decouper(o, m.fin - m.debut, me.temps);
      parts.forEach((d, j) => sortie.push(texte(m, d, m.notes ? (j < parts.length - 1 || m.lie) : false, m.premier && j === 0)));
    }
    return parMesure.map((x) => x.join(' '));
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

  const ecrirePortee = (p, initiale) => {
    const cl = cles(p, initiale);
    const ot = ottavas(p, initiale === 'treble');
    const principale = ecrireVoix(p.voix);
    // Chiffrage à la première mesure et à chaque changement ; l'anacrouse suit le premier chiffrage.
    const chiffrage = (i) => { const m = mesures[i], p = mesures[i - 1]; return !p || (p.num !== m.num || p.den !== m.den) || (p.anacrouse && i === 1 && false) ? `\\time ${m.num}/${m.den} ` : ''; };
    const partial = anacrouse ? `\\partial ${valeur}*${anacrouse / T} ` : '';
    const avecCles = principale.map((m, i) => chiffrage(i) + (i === 0 ? partial : '') + (i === 0 || cl[i] !== cl[i - 1] ? `\\clef ${cl[i]} ` : '') + (ot[i] !== (ot[i - 1] ?? false) ? `\\ottava #${ot[i] ? 1 : 0} ` : '') + m + ' |');
    const lignes = (ms) => ms.reduce((acc, m, i) => { if (i % 4 === 0) acc.push([]); acc[acc.length - 1].push(m); return acc; }, []).map((l) => '      ' + l.join(' ')).join('\n');
    if (!p.tenues.length) return `  \\global\n${lignes(avecCles)}`;
    const tenues = ecrireVoix(p.tenues, { espaces: true }).map((m) => m + ' |');
    const [v1, v2] = p.tenuesEnHaut ? ['voiceTwo', 'voiceOne'] : ['voiceOne', 'voiceTwo'];
    return `  \\global
  <<
    \\new Voice { \\${v1}
${lignes(avecCles)}
    }
    \\new Voice { \\${v2}
${lignes(tenues)}
    }
  >>`;
  };

  const esc = (s) => String(s).replace(/\\/g, '\\\\').replace(/"/g, '\\"');
  const nomTonique = nomLy(noms[tonalite.tonique]);
  const compose = barres[0].temps === 36;
  const tempoTexte = compose ? `4. = ${Math.round((tempo * 2) / 3)}` : `4 = ${tempo}`;
  return `\\version "2.24.0"
\\language "nederlands"

\\header {
  title = "${esc(titre)}"${compositeur ? `\n  composer = "${esc(compositeur)}"` : ''}
  tagline = ##f
}

global = {
  \\key ${nomTonique} \\${tonalite.mode === 'majeur' ? 'major' : 'minor'}
}

droite = {
  \\tempo ${tempoTexte}
${ecrirePortee(portees.droite, 'treble')}
  \\bar "|."
}

gauche = {
${ecrirePortee(portees.gauche, 'bass')}
  \\bar "|."
}

\\score {
  \\new PianoStaff <<
    \\new Staff = "droite" \\droite
    \\new Staff = "gauche" \\gauche
  >>
  \\layout { }
  \\midi { }
}
% ${mesures.length} mesures ; tatum ${Math.round(partition.tatumMs)} ms à la ${valeur === 4 ? 'noire' : valeur === 8 ? 'croche' : 'double croche'}
`;
}
