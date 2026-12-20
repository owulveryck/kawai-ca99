// Fichier MIDI ou prise -> partition qui suit le jeu, au même format que tools/preparer.mjs, sans LilyPond :
// lissage (web/lissage.js), MEI (web/mei.js), gravure par Verovio, une page par ligne.
// Module sans DOM : l'instance de Verovio est fournie (web/partition.js dans la page).
import { lireSmf, notesDe } from './midi-fichier.js';
import { lisser } from './lissage.js';
import { versMei } from './mei.js';
import { reperes } from './suivi.js';

const LARGEUR = 2200;

// Un MIDI tiré d'un logiciel de notation tombe sur la grille de ses propres temps, et porte ses vraies mesures.
// Un jeu enregistré, non : ses mesures sont conventionnelles, et le lissage les cherche.
function optionsDuFichier(lu) {
  if (!lu.chiffrages.length) return [{}];
  const { noires, mesureDe } = reperes(lu), { notes } = notesDe(lu.evenements);
  const surGrille = notes.filter((n) => { const u = noires(n.debut) * 12; return Math.abs(u - Math.round(u)) < 0.06; }).length;
  if (surGrille < 0.85 * notes.length) return [{}];
  const mesure = lu.chiffrages.map((c) => `${c.num}/${c.den}`).filter((x, i, a) => x !== a[i - 1]).join(' ');
  const vrai = mesureDe(noires(notes[notes.length - 1].debut));
  return [undefined, 4, 8, 16].map((tatum) => ({ mesure, ...(tatum ? { tatum } : {}), vrai }));
}

// options : celles de la vue Partition ; sans elles, on s'en remet au fichier.
export function partitionDepuisMidi(tk, smf, { titre = '', options } = {}) {
  const lu = lireSmf(smf);
  let part = null, ecart = Infinity, echec;
  for (const { vrai, ...o } of options && Object.keys(options).length ? [options] : optionsDuFichier(lu)) {
    try {
      const x = lisser(lu.evenements, o), e = vrai ? Math.abs(x.mesures.length - vrai) : 0;
      if (e < ecart) { part = x; ecart = e; }
    } catch (e) { echec = e; }
  }
  if (!part) throw echec;

  // Suites de liaisons : écrites, mais pas à rejouer. Verovio perd cette marque ; on les nomme avant de lui donner le MEI.
  const tenues = new Set();
  const mei = versMei(part, { titre }).replace(/<note [^>]*\btie="[mt]"[^>]*>/g, (n) => {
    const id = n.match(/xml:id="([^"]+)"/)?.[1] ?? `tenue${tenues.size + 1}`;
    tenues.add(id);
    return n.includes('xml:id=') ? n : n.replace('<note ', `<note xml:id="${id}" `);
  });

  tk.setOptions({ scale: 100, pageWidth: LARGEUR, pageHeight: 100, adjustPageHeight: true, pageMarginTop: 20, pageMarginBottom: 20, pageMarginLeft: 20, pageMarginRight: 20, justifyVertically: false, header: 'none', footer: 'none', svgViewBox: true });
  const svgs = [];
  let carte;
  try {
    if (!tk.loadData(mei)) throw new Error('gravure refusée par Verovio');
    for (let i = 1; i <= tk.getPageCount(); i++) svgs.push(tk.renderToSVG(i));
    carte = tk.renderToTimemap({ includeMeasures: true });
  } finally { tk.setOptions({ svgViewBox: false }); } // l'instance sert aussi à la vue Partition

  // Place des mesures et portée de chaque note, lues dans le SVG.
  let espace = 1; // entre deux lignes de portée
  const systemes = [], mesures = [], parId = new Map(), numero = new Map();
  for (const svg of svgs) {
    const boite = svg.match(/<svg viewBox="([^"]+)"/)[1].split(/\s+/).map(Number);
    const dedans = Number(svg.match(/class="definition-scale"[^>]*viewBox="0 0 ([\d.]+)/)?.[1] ?? svg.match(/viewBox="0 0 ([\d.]+) [\d.]+"[^>]*class="definition-scale"/)?.[1]);
    const marge = Number(svg.match(/class="page-margin"[^>]*translate\(([-\d.]+)/)?.[1] ?? 0);
    if (!dedans) throw new Error('gravure inattendue de Verovio');
    const X = (x) => Math.round(((+x + marge) * boite[2] * 100) / dedans) / 100, s = systemes.length;
    espace = (180 * boite[2]) / dedans;
    let portee = -1, m = null, note = null;
    for (const t of svg.matchAll(/<g id="([^"]+)" class="(measure|staff|note)\b[^"]*"|<path d="M([-\d.]+) [-\d.]+ L([-\d.]+) |<g class="notehead"[^>]*>\s*<use [^>]*translate\(([-\d.]+), ([-\d.]+)\)/g)) {
      if (t[2] === 'measure') { m = { mesure: mesures.length + 1, s, x0: null, x1: null }; mesures.push(m); numero.set(t[1], m.mesure); portee = -1; }
      else if (t[2] === 'staff') portee++;
      else if (t[2] === 'note') parId.set(t[1], note = { s, portee, x: null, y: null });
      else if (t[5]) { if (note && note.x === null) { note.x = X(t[5]); note.y = X(t[6]); } }
      else if (m && m.x0 === null) { m.x0 = X(t[3]); m.x1 = X(t[4]); } // première ligne de la première portée
    }
    systemes.push({ boite, svg });
  }

  // Temps réguliers, au tempo moyen : le suivi n'en fait qu'un indice.
  const noire = part.tempo > 0 ? part.tempo : 100, ms = (q) => (q * 60000) / noire;
  const debuts = carte.filter((x) => x.measureOn).map((x) => x.qstamp);
  const finale = part.mesures[part.mesures.length - 1];
  const chiffrages = [];
  debuts.forEach((q, i) => { // durée réelle de chaque mesure : une levée compte pour une mesure
    const num = i + 1 < debuts.length ? debuts[i + 1] - q : (finale.num * 4) / finale.den;
    if (chiffrages[chiffrages.length - 1]?.num !== num) chiffrages.push({ t: ms(q), num, den: 4 });
  });
  const notes = carte.flatMap((x) => (x.on || []).flatMap((id) => {
    if (tenues.has(id)) return [];
    const n = parId.get(id), v = tk.getMIDIValuesForElement(id);
    return n && Number.isFinite(v?.pitch) ? [[v.pitch, Math.round(ms(x.qstamp) * 100) / 100, n.portee, n.s, n.x, n.y]] : [];
  }));
  if (!notes.length || debuts.length !== mesures.length) throw new Error('gravure inattendue de Verovio');
  return { format: 'partition-suivie', version: 1, titre: titre || lu.titre || 'Partition', chiffrages, tempos: [{ t: 0, noire }], espace, mesures, notes, systemes };
}
