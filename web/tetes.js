// Place de chaque note sur la gravure : { note, debut, canal, s (système), x, y, libre }, x et y en unités du SVG,
// x au bord gauche de la tête. libre : petite note ou trémolo, dont l'heure écrite n'a pas de sens.
// Les partitions tirées d'un MIDI portent x et y dans leurs notes ; celles de LilyPond ont des têtes étiquetées.
// Partagé entre la page et tools/preparer.mjs.
import { reperes } from './suivi.js';

const fraction = (s) => { const [a, b = 1] = s.split('/'); return (4 * a) / b; }; // rondes -> noires
export function objetsDe(svg) {
  return [...svg.matchAll(/<g class="(tete|barre)" data-t="([^"]+)"(?: data-n="(\d*)")?>\s*<g transform="translate\(([-\d.]+), ([-\d.]+)\)">/g)]
    .map(([, type, t, n, x, y]) => ({ type, t: fraction(t), n: +n, x: +x, y: +y }));
}
// Rend, pour une hauteur et une position en noires, { tete, exacte } : même hauteur, au même instant (une petite note s'en écarte un peu).
export function chercheurDeTetes(tetes, mesureDe) {
  const parHauteur = new Map();
  for (const t of tetes) { if (!parHauteur.has(t.n)) parHauteur.set(t.n, []); parHauteur.get(t.n).push(t); }
  return (note, u) => {
    const memes = parHauteur.get(note) || [];
    let tete = null, ecart = 1;
    for (const t of memes) if (Math.abs(t.t - u) < ecart) { ecart = Math.abs(t.t - u); tete = t; }
    // Trémolo : une tête vaut pour plusieurs notes de la mesure.
    if (!tete) { tete = memes.filter((t) => mesureDe(t.t) === mesureDe(u)).sort((a, b) => Math.abs(a.t - u) - Math.abs(b.t - u))[0] || null; ecart = 1; }
    return { tete, exacte: !!tete && ecart < 0.02 };
  };
}
export function notesPlacees(p) {
  if (p.notes.some((n) => n.length > 5)) return p.notes.map(([note, debut, canal, s, x, y]) => ({ note, debut, canal, s, x, y, libre: false }));
  const tetes = p.systemes.flatMap(({ svg }, s) => objetsDe(svg).filter((o) => o.type === 'tete').map((o) => ({ ...o, s })));
  const { noires, mesureDe } = reperes(p), chercher = chercheurDeTetes(tetes, mesureDe);
  return p.notes.map(([note, debut, canal]) => {
    const { tete, exacte } = chercher(note, noires(debut));
    return { note, debut, canal, s: tete?.s ?? null, x: tete?.x ?? null, y: tete?.y ?? null, libre: tetes.length > 0 && !exacte };
  });
}
