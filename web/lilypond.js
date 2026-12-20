// Partition lissée (web/lissage.js) -> texte LilyPond : un système de piano, deux portées.
// La mise en page (mesures, durées, triolets, clés, 8va) vient de web/gravure.js.
import { mettreEnPage, epeler, VALEUR } from './gravure.js';
export { orthographe } from './gravure.js';

const nomLy = ({ lettre, alt }) => lettre + (alt === 1 ? 'is' : alt === -1 ? (lettre === 'e' || lettre === 'a' ? 's' : 'es') : '');
function hauteur(midi, noms) {
  const n = epeler(midi, noms), marques = n.octave - 3;
  return nomLy(n) + (marques > 0 ? "'".repeat(marques) : ','.repeat(-marques));
}
const valeurLy = (u) => { const v = VALEUR.get(u); return v.figure + '.'.repeat(v.points); };

export function versLilypond(partition, { titre = '', compositeur = '' } = {}) {
  const page = mettreEnPage(partition);
  const { noms, mesures, anacrouse, T, valeur, tempo, tonalite } = page;

  // Une voix -> un texte par mesure. Les silences d'une voix secondaire sont invisibles (s).
  const texte = (e, espaces) => {
    if (e.triolet) return `\\tuplet 3/2 { ${e.triolet.map((x) => texte(x, espaces)).join(' ')} }`;
    if (!e.notes) return (espaces ? 's' : 'r') + valeurLy(e.duree);
    const h = e.notes.map((n) => hauteur(n, noms));
    return (h.length > 1 ? `<${h.join(' ')}>` : h[0]) + valeurLy(e.duree) + (e.lie ? '~' : '') + (e.staccato ? '-.' : '');
  };
  const ecrireVoix = (parMesure, espaces = false) => parMesure.map((els) => els.map((e) => texte(e, espaces)).join(' '));

  const ecrirePortee = (p) => {
    const principale = ecrireVoix(p.voix);
    // Chiffrage à la première mesure et à chaque changement.
    const chiffrage = (i) => { const m = mesures[i], q = mesures[i - 1]; return !q || q.num !== m.num || q.den !== m.den ? `\\time ${m.num}/${m.den} ` : ''; };
    const partial = anacrouse ? `\\partial ${valeur}*${anacrouse / T} ` : '';
    const avecCles = principale.map((m, i) => chiffrage(i) + (i === 0 ? partial : '') + (i === 0 || p.cles[i] !== p.cles[i - 1] ? `\\clef ${p.cles[i]} ` : '') + (p.ottavas[i] !== (p.ottavas[i - 1] ?? false) ? `\\ottava #${p.ottavas[i] ? 1 : 0} ` : '') + m + ' |');
    const lignes = (ms) => ms.reduce((acc, m, i) => { if (i % 4 === 0) acc.push([]); acc[acc.length - 1].push(m); return acc; }, []).map((l) => '      ' + l.join(' ')).join('\n');
    if (!p.tenues) return `  \\global\n${lignes(avecCles)}`;
    const tenues = ecrireVoix(p.tenues, true).map((m) => m + ' |');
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
  const tempoTexte = page.compose ? `4. = ${Math.round((tempo * 2) / 3)}` : `4 = ${tempo}`;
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
${ecrirePortee(page.portees.droite)}
  \\bar "|."
}

gauche = {
${ecrirePortee(page.portees.gauche)}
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
% ${mesures.length} mesures ; tatum ${Math.round(page.tatumMs)} ms à la ${valeur === 4 ? 'noire' : valeur === 8 ? 'croche' : 'double croche'}
`;
}
