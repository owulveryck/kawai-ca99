// Les planches : des dessins qui suivent les réglages, et leurs légendes.
import * as K from './kawai-ca99.js';
import { esc } from './outils.js';
import { CURVES, state, usineDe, vt, valeurLabel } from './etat.js';

const W = 320;
const svg = (h, corps, label) => `<svg viewBox="0 0 ${W} ${h}" role="img" aria-label="${esc(label)}">${corps}</svg>`;
function courbePath(name) {
  const d = CURVES[name] || CURVES.Normal;
  return 'M' + d.map((y, x) => `${(30 + x * 2.2).toFixed(1)},${(170 - y * 1.25).toFixed(1)}`).join(' L');
}
// Le piano à queue, pour une position de couvercle (valeur de TopboardSimulation).
function pianoQueue(top) {
  // Un petit modèle 3D de piano à queue, vu de la salle : x le long du piano (clavier à gauche),
  // z en largeur (0 = côté droit des basses, où est la charnière ; LA = flanc courbe, face au public), y en hauteur.
  const LA = 62, HC = 13, PIED = 38, PLI = 22;
  const P = (x, y, z) => [56 + x * 1.58 - z * 0.5, 82 - y * 1.5 + z * 0.42];
  const pt = (q) => q.map((v) => v.toFixed(1)).join(',');
  const poly = (pts, attrs) => `<path d="M${pts.map(pt).join(' L')} Z" ${attrs}/>`;
  const bez = (a, b, c, d, n) => Array.from({ length: n }, (_, i) => {
    const t = (i + 1) / n, u = 1 - t;
    return [0, 1].map((k) => u * u * u * a[k] + 3 * u * u * t * b[k] + 3 * u * t * t * c[k] + t * t * t * d[k]);
  });
  // Flanc courbe, de l'angle avant jusqu'à la queue, puis retour le long du côté droit.
  const flanc = [[0, LA], [32, LA], ...bez([32, LA], [70, LA], [88, 30], [120, 22], 16), ...bez([120, 22], [140, 18], [151, 12], [150, 4], 6), ...bez([150, 4], [149, 0.5], [146, 0], [140, 0], 3)];
  const contour = [[0, 0], ...flanc];
  const zFlanc = (x) => { for (let i = 1; i < flanc.length; i++) { const [x0, z0] = flanc[i - 1], [x1, z1] = flanc[i]; if (x >= x0 && x <= x1) return z0 + (z1 - z0) * ((x - x0) / (x1 - x0 || 1)); } return 0; };
  const partie = (x0, x1) => [[x0, 0], [x0, zFlanc(x0)], ...flanc.filter(([x]) => x > x0 && x < x1), [x1, zFlanc(x1)], [x1, 0]];
  const jusquaQueue = (x0) => [[x0, 0], [x0, zFlanc(x0)], ...flanc.filter(([x]) => x > x0)];
  const angle = { Open3: 54, Open2: 40, Open1: 27, Closed2: 0, Closed1: 0 }[top] * Math.PI / 180;
  const leve = (x, z) => P(x, z * Math.sin(angle), z * Math.cos(angle));

  // Pieds fuselés, roulettes en laiton.
  const pied = (x, z) => {
    const [tx, ty] = P(x, -HC, z), [bx, by] = P(x, -HC - PIED, z);
    return `<path d="M${(tx - 4.2).toFixed(1)},${ty.toFixed(1)} L${(tx + 4.2).toFixed(1)},${ty.toFixed(1)} L${(bx + 2.6).toFixed(1)},${(by - 3).toFixed(1)} L${(bx - 2.6).toFixed(1)},${(by - 3).toFixed(1)} Z" fill="url(#pied-g)"/>
      <ellipse cx="${bx.toFixed(1)}" cy="${(by - 1).toFixed(1)}" rx="4.2" ry="2.4" fill="url(#laiton3d)"/>`;
  };
  // Lyre et pédales.
  const [lx, ly] = P(16, -HC, LA * 0.52), [lbx, lby] = P(16, -HC - 31, LA * 0.52);
  const lyre = `<path d="M${(lx - 7).toFixed(1)},${ly.toFixed(1)} Q${(lx - 11).toFixed(1)},${((ly + lby) / 2).toFixed(1)} ${(lbx - 6).toFixed(1)},${lby.toFixed(1)} L${(lbx + 6).toFixed(1)},${lby.toFixed(1)} Q${(lx + 11).toFixed(1)},${((ly + lby) / 2).toFixed(1)} ${(lx + 7).toFixed(1)},${ly.toFixed(1)} Z" fill="url(#pied-g)"/>
    <line x1="${lx.toFixed(1)}" y1="${(ly + 4).toFixed(1)}" x2="${lbx.toFixed(1)}" y2="${(lby - 3).toFixed(1)}" stroke="#4A515C" stroke-width="1"/>
    ${poly([P(19, -HC - 31, LA * 0.52 - 9), P(19, -HC - 31, LA * 0.52 + 9), P(19, -HC - 36, LA * 0.52 + 9), P(19, -HC - 36, LA * 0.52 - 9)], 'fill="var(--ebene)"')}
    ${[-5.5, 0, 5.5].map((d) => poly([P(17, -HC - 34.5, LA * 0.52 + d - 1.6), P(17, -HC - 34.5, LA * 0.52 + d + 1.6), P(7, -HC - 35.5, LA * 0.52 + d + 1.6), P(7, -HC - 35.5, LA * 0.52 + d - 1.6)], 'fill="url(#laiton3d)"')).join('')}`;

  // Intérieur : table d'harmonie en épicéa, cadre en fonte doré, cordes, étouffoirs.
  const centre = [70, 28];
  const cadre = contour.map(([x, z]) => [centre[0] + (x - centre[0]) * 0.86, centre[1] + (z - centre[1]) * 0.8]).filter(([x]) => x > 14);
  const trou = (x, z, r) => { const [cx, cy] = P(x, 0.8, z); return `<ellipse cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" rx="${(r * 1.5).toFixed(1)}" ry="${(r * 0.62).toFixed(1)}" fill="#C9AE74"/>`; };
  const cordes = Array.from({ length: 17 }, (_, i) => {
    const z = 5 + i * 3.3, xFin = Math.min(144, (() => { for (const [x, zz] of flanc.slice(2)) if (zz < z + 5) return x - 6; return 140; })());
    const [ax, ay] = P(16, 1.2, z), [bx2, by2] = P(xFin, 1.2, z);
    return `<line x1="${ax.toFixed(1)}" y1="${ay.toFixed(1)}" x2="${bx2.toFixed(1)}" y2="${by2.toFixed(1)}" stroke="#F3EEE2" stroke-width=".55" opacity=".85"/>`;
  }).join('');
  const etouffoirs = Array.from({ length: 15 }, (_, i) => poly([P(20, 1.6, 6 + i * 3.6), P(24, 1.6, 6 + i * 3.6), P(24, 1.6, 8 + i * 3.6), P(20, 1.6, 8 + i * 3.6)], 'fill="#2A2F36"')).join('');
  const interieur = `${poly(contour.map(([x, z]) => P(x, 0, z)), 'fill="url(#table-g)"')}
    ${poly(cadre.map(([x, z]) => P(x, 0.6, z)), 'fill="url(#fonte-g)" stroke="#7A5B22" stroke-width=".6"')}
    ${trou(52, 30, 7)}${trou(84, 26, 6)}${trou(112, 18, 4.5)}
    ${cordes}${etouffoirs}`;

  // Caisse : flanc laqué (la face tournée vers la salle), arête supérieure en reflet.
  // On ne voit le flanc que jusqu'au bout de la queue : au-delà, il repart derrière le piano.
  const iQueue = flanc.reduce((m, q, i) => (P(q[0], 0, q[1])[0] > P(flanc[m][0], 0, flanc[m][1])[0] ? i : m), 0);
  const visible = flanc.slice(0, iQueue + 1);
  const paroi = poly([...visible.map(([x, z]) => P(x, 0, z)), ...visible.slice().reverse().map(([x, z]) => P(x, -HC, z))], 'fill="url(#laque-g)"');
  const avant = poly([P(0, 0, 0), P(0, 0, LA), P(0, -HC, LA), P(0, -HC, 0)], 'fill="#16191D"');
  const arete = `<path d="M${flanc.map(([x, z]) => pt(P(x, 0, z))).join(' L')}" fill="none" stroke="#6B737E" stroke-width="1.1" stroke-linejoin="round"/>`;

  // Couvercle : ouvert, il pivote sur la charnière (z = 0) et montre sa face intérieure ; fermé, il montre sa laque.
  const principal = jusquaQueue(PLI);
  let couvercle = '', bequille = '';
  if (angle > 0) {
    const xb = 74, zb = zFlanc(xb) - 3;
    const [b1x, b1y] = P(xb, 0, zb), [b2x, b2y] = leve(xb, zb * 0.93);
    bequille = `<line x1="${b1x.toFixed(1)}" y1="${b1y.toFixed(1)}" x2="${b2x.toFixed(1)}" y2="${b2y.toFixed(1)}" stroke="#2A2F36" stroke-width="2.6" stroke-linecap="round"/>`;
    couvercle = `${poly(principal.map(([x, z]) => leve(x, z)), 'fill="url(#dessous-g)"')}
      <path d="M${principal.slice(1, -1).map(([x, z]) => pt(leve(x, z))).join(' L')}" fill="none" stroke="#7A828D" stroke-width="1.4" stroke-linejoin="round"/>
      <path d="M${pt(leve(PLI + 8, 6))} L${pt(leve(110, 40))}" stroke="rgba(255,255,255,.10)" stroke-width="9" stroke-linecap="round"/>`;
  } else {
    const avantFerme = top === 'Closed1' ? partie(0, PLI + 0.3) : null;
    couvercle = `${poly(principal.map(([x, z]) => P(x, 0.9, z)), 'fill="url(#dessus-g)" stroke="#4A515C" stroke-width=".8"')}
      ${avantFerme ? poly(avantFerme.map(([x, z]) => P(x, 0.9, z)), 'fill="url(#dessus-g)" stroke="#4A515C" stroke-width=".8"') : ''}
      ${top === 'Closed2' ? poly(partie(PLI, PLI * 2).map(([x, z]) => P(x, 2.4, z)), 'fill="#2E333B" stroke="#5A616B" stroke-width=".8"') : ''}
      <path d="M${pt(P(40, 1, 50))} L${pt(P(118, 1, 20))}" stroke="rgba(255,255,255,.13)" stroke-width="6" stroke-linecap="round"/>`;
  }

  // Clavier : touches, touches noires, bande de feutre rouge, joues, pupitre.
  const N = 28, z0 = 2.5, dz = (LA - 5) / N, motif = [1, 1, 0, 1, 1, 1, 0];
  const lignes = Array.from({ length: N - 1 }, (_, i) => { const z = z0 + (i + 1) * dz, a = P(-13, -3, z), b = P(-1, -3, z); return `<line x1="${a[0].toFixed(1)}" y1="${a[1].toFixed(1)}" x2="${b[0].toFixed(1)}" y2="${b[1].toFixed(1)}" stroke="#C9D0D6" stroke-width=".5"/>`; }).join('');
  const noires = Array.from({ length: N - 1 }, (_, i) => motif[i % 7] ? poly([P(-6.5, -2.4, z0 + (i + 1) * dz - dz * .3), P(-1, -2.4, z0 + (i + 1) * dz - dz * .3), P(-1, -2.4, z0 + (i + 1) * dz + dz * .3), P(-6.5, -2.4, z0 + (i + 1) * dz + dz * .3)], 'fill="#16191D"') : '').join('');
  const clavier = `${poly([P(-14, -3, 0), P(-14, -3, LA), P(-14, -9, LA), P(-14, -9, 0)], 'fill="#16191D"')}
    ${poly([P(-13.5, -3, z0), P(-1, -3, z0), P(-1, -3, LA - z0), P(-13.5, -3, LA - z0)], 'fill="#F6F8F9"')}${lignes}${noires}
    <path d="M${pt(P(-0.6, -2.6, z0))} L${pt(P(-0.6, -2.6, LA - z0))}" stroke="var(--feutre)" stroke-width="1.6"/>
    ${poly([P(0, -3, z0), P(0, -3, LA - z0), P(0, 4, LA - z0), P(0, 4, z0)], 'fill="#1E2227"')}
    ${[[0, z0], [LA - z0, LA]].map(([a, b]) => poly([P(-14, -2, a), P(-14, -2, b), P(0, -2, b), P(0, -2, a)], 'fill="#2A2F36"') + poly([P(-14, -2, b), P(-14, -9, b), P(0, -9, b), P(0, -2, b)], 'fill="#16191D"')).join('')}
    ${poly([P(7, 1.5, 15), P(7, 1.5, 47), P(2.5, 17, 47), P(2.5, 17, 15)], 'fill="#252A31" stroke="#4A515C" stroke-width=".7"')}
    <path d="M${pt(P(7.4, 2.5, 15))} L${pt(P(7.4, 2.5, 47))}" stroke="#4A515C" stroke-width="1.2"/>`;

  const [ox, oy] = P(72, -HC - PIED, LA * 0.5);
  const piano = `<ellipse cx="${ox.toFixed(1)}" cy="${(oy + 2).toFixed(1)}" rx="128" ry="10" fill="#000" opacity=".22" filter="url(#flou)"/>
    ${pied(6, 7)}${pied(124, 15)}${lyre}${pied(6, LA - 7)}
    ${paroi}${avant}
    ${interieur}
    ${arete}
    ${couvercle}
    ${bequille}
    ${clavier}`;
  const defs = `<defs>
        <linearGradient id="laque-g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#4A515C"/><stop offset=".18" stop-color="#262A30"/><stop offset=".7" stop-color="#121417"/><stop offset="1" stop-color="#1C1F24"/></linearGradient>
        <linearGradient id="dessus-g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#454C56"/><stop offset=".45" stop-color="#23272D"/><stop offset="1" stop-color="#121417"/></linearGradient>
        <linearGradient id="dessous-g" x1="0" y1="1" x2=".4" y2="0"><stop offset="0" stop-color="#0F1114"/><stop offset=".6" stop-color="#262A30"/><stop offset="1" stop-color="#3A404A"/></linearGradient>
        <linearGradient id="table-g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#E6D3A6"/><stop offset="1" stop-color="#C9AE74"/></linearGradient>
        <linearGradient id="fonte-g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#E2C47C"/><stop offset=".5" stop-color="#C29A4E"/><stop offset="1" stop-color="#8C6A2C"/></linearGradient>
        <linearGradient id="pied-g" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#3A404A"/><stop offset=".45" stop-color="#16191D"/><stop offset="1" stop-color="#2A2F36"/></linearGradient>
        <linearGradient id="laiton3d" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#E2C47C"/><stop offset="1" stop-color="#8C6A2C"/></linearGradient>
        <filter id="flou" x="-20%" y="-200%" width="140%" height="500%"><feGaussianBlur stdDeviation="4"/></filter></defs>`;
  return { defs, piano };
}
// Le même dessin en image (adresse data:), pour l'utiliser dans un <img> à n'importe quelle taille.
const images = new Map();
export function imagePiano(top) {
  if (!images.has(top)) {
    const { defs, piano } = pianoQueue(top);
    const couleurs = { ebene: '#1B1D21', feutre: '#A8243A' }; // une image ne voit pas les variables de la page
    const corps = (defs + piano).replace(/var\(--(\w+)\)/g, (_, c) => couleurs[c]);
    images.set(top, 'data:image/svg+xml,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="8 0 296 196" width="888" height="588">${corps}</svg>`));
  }
  return images.get(top);
}

export const PLANCHES = {
  salle() {
    const r = state.reverb, i = Math.max(0, K.REVERB_TYPES.findIndex((t) => t.value === r.type));
    const w = 130 + i * 34, h = 62 + i * 21, x = (W - w) / 2, y = 186 - h;
    const toit = i === 5 ? `M${x},${y + 24} L${W / 2},${y - 18} L${x + w},${y + 24}` : '';
    const n = r.on ? 1 + Math.round((r.depth / 127) * 6) : 0;
    const px = x + 26, py = 176;
    const arcs = Array.from({ length: n }, (_, k) => {
      const rr = 22 + k * (w / 7);
      return `<path d="M${px + rr},${py} A${rr},${rr} 0 0 0 ${px},${py - rr}" class="pointille" style="opacity:${(1 - k / (n + 1)).toFixed(2)}"/>`;
    }).join('');
    const label = K.REVERB_TYPES[i].label;
    return svg(200, `<defs><clipPath id="murs"><rect x="${x}" y="${y - 20}" width="${w}" height="${h + 20}"/></clipPath></defs>
      <rect x="${x}" y="${y + (i === 5 ? 24 : 0)}" width="${w}" height="${h - (i === 5 ? 24 : 0)}" class="encre"/>${toit ? `<path d="${toit}" class="encre"/>` : ''}
      <g clip-path="url(#murs)">${arcs}</g>
      <path d="M${px - 12},${py} h30 q6,0 6,-6 v-4 h-36 z" class="encre" style="fill:var(--ebene)"/>
      <text x="${W / 2}" y="${y + (i === 5 ? 44 : 20)}" text-anchor="middle" class="tf">${r.on ? label : 'sans réverbération'}</text>`,
      `${label}, réverbération ${r.on ? 'profondeur ' + r.depth : 'désactivée'}`);
  },
  courbe() {
    const g = [0, 32, 64, 96, 128].map((t) => `<line x1="${30 + t * 2.2}" y1="10" x2="${30 + t * 2.2}" y2="170" class="fin" opacity=".35"/><line x1="30" y1="${170 - t * 1.25}" x2="${30 + 127 * 2.2}" y2="${170 - t * 1.25}" class="fin" opacity=".35"/>`).join('');
    const mt = vt('MinimumTouch'), seuil = 30 + ((mt - 1) / 19) * 40 * 2.2;
    return svg(200, `${g}<rect x="30" y="10" width="${(seuil - 30).toFixed(1)}" height="160" fill="var(--epicea)" opacity=".45"/>
      <path d="${courbePath('Normal')}" class="pointille"/><path id="courbe" d="${courbePath(vt('TouchCurve'))}" class="vif"/>
      <text x="170" y="192" text-anchor="middle" class="t">force de frappe</text><text x="16" y="90" text-anchor="middle" class="t" transform="rotate(-90 16 90)">volume</text>
      ${mt > 1 ? `<text x="${(30 + seuil) / 2}" y="24" text-anchor="middle" class="t">muet</text>` : ''}`,
      'Volume produit selon la force de frappe');
  },
  pedales() {
    const h = vt('HalfPedalAdjust'), s = vt('SoftPedalDepth');
    // Pédale forte, vue de profil : un levier en laiton qui pivote dans la lyre.
    const px = 58, py = 78, R = 150, REPOS = -9, FOND = 15;
    const frac = 0.12 + ((h - 1) / 9) * 0.76, aAct = REPOS + (FOND - REPOS) * frac;
    const pt = (deg, r) => [px + r * Math.cos(deg * Math.PI / 180), py + r * Math.sin(deg * Math.PI / 180)];
    const arc = (a1, a2, r) => { const [x1, y1] = pt(a1, r), [x2, y2] = pt(a2, r); return `M${x1.toFixed(1)},${y1.toFixed(1)} A${r},${r} 0 0 1 ${x2.toFixed(1)},${y2.toFixed(1)}`; };
    const levier = `M${px},${py - 4} L${px + 95},${py - 5} Q${px + 125},${py - 7} ${px + R - 8},${py - 12} Q${px + R + 6},${py - 13} ${px + R + 4},${py - 4} Q${px + R + 2},${py + 5} ${px + R - 14},${py + 5} L${px + 95},${py + 5} L${px},${py + 5} Z`;
    const pedale = (deg, attrs) => `<path d="${levier}" transform="rotate(${deg.toFixed(2)} ${px} ${py})" ${attrs}/>`;
    const ra = R + 22, [mx, my] = pt(aAct, ra), [lx, ly] = pt(REPOS, ra), [fx, fy] = pt(FOND, ra);
    // Pédale douce, vue de dessus : le marteau glisse et quitte une corde.
    const dec = ((s - 1) / 9) * 16, hx = 218, lm = 36;
    const frappees = [0, 1, 2].filter((k) => hx + 6 + k * 14 >= hx + 2 + dec && hx + 6 + k * 14 <= hx + 2 + dec + lm).length;
    const cordes = [0, 1, 2].map((k) => `<line x1="${hx + 6 + k * 14}" y1="176" x2="${hx + 6 + k * 14}" y2="252" stroke="var(--gris)" stroke-width="1.6"/>`).join('');
    return svg(262, `<defs><linearGradient id="laiton-g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#D2B46A"/><stop offset=".55" stop-color="#9C7A35"/><stop offset="1" stop-color="#6E5524"/></linearGradient></defs>
      <text x="16" y="20" class="tf">Pédale forte</text>
      <rect x="14" y="${py - 46}" width="${px - 4}" height="78" rx="8" fill="var(--ebene)"/>
      <rect x="22" y="${py - 38}" width="${px - 20}" height="5" rx="2" fill="#3A404A"/>
      <path d="${arc(REPOS, aAct, ra)}" fill="none" stroke="var(--epicea)" stroke-width="7" stroke-linecap="round"/>
      <path d="${arc(aAct, FOND, ra)}" fill="none" stroke="var(--laiton)" stroke-width="7" stroke-linecap="round"/>
      ${pedale(FOND, 'fill="none" stroke="var(--gris)" stroke-width="1" stroke-dasharray="3 4" opacity=".6"')}
      ${pedale(aAct, 'fill="none" stroke="var(--ebene)" stroke-width="1.6" stroke-dasharray="5 4"')}
      ${pedale(REPOS, 'fill="url(#laiton-g)" stroke="#6E5524" stroke-width="1"')}
      <circle cx="${px}" cy="${py}" r="5" fill="var(--papier)" stroke="var(--ebene)" stroke-width="2"/>
      <circle cx="${mx.toFixed(1)}" cy="${my.toFixed(1)}" r="6" fill="var(--ebene)" stroke="#fff" stroke-width="2"/>
      <text x="${(lx + 12).toFixed(1)}" y="${(ly + 4).toFixed(1)}" class="t">levée</text>
      <text x="${(fx + 12).toFixed(1)}" y="${(fy + 4).toFixed(1)}" class="t">enfoncée</text>
      <circle cx="20" cy="142" r="5" fill="var(--ebene)"/>
      <text x="32" y="146" class="tf" style="fill:var(--ebene)">les étouffoirs se lèvent à ${Math.round(frac * 100)} % de la course</text>
      <line x1="10" y1="160" x2="${W - 10}" y2="160" class="fin" opacity=".4"/>
      <text x="16" y="176" class="tf">Pédale douce</text>
      <text x="16" y="200" class="t">Le marteau glisse de côté</text>
      <text x="16" y="218" class="t">et frappe ${frappees === 3 ? 'encore les trois cordes :' : 'deux cordes sur trois :'}</text>
      <text x="16" y="236" class="t">${frappees === 3 ? 'le son change à peine.' : s <= 6 ? 'le son s’adoucit.' : 'le son s’adoucit et se voile.'}</text>
      ${cordes}
      <rect x="${(hx + 16 + dec).toFixed(1)}" y="227" width="8" height="26" rx="2" fill="#B89B63"/>
      ${dec > 0.5 ? `<rect x="${hx + 2}" y="205" width="${lm}" height="22" rx="9" fill="none" stroke="var(--gris)" stroke-width="1.2" stroke-dasharray="4 4"/>` : ''}
      <rect x="${(hx + 2 + dec).toFixed(1)}" y="205" width="${lm}" height="22" rx="9" fill="var(--feutre)" fill-opacity=".92"/>
      ${dec > 1 ? `<path d="M${hx + 20},190 h${dec.toFixed(1)}" class="vif" style="stroke-width:2"/><path d="M${(hx + 20 + dec - 4).toFixed(1)},186 l4,4 -4,4" class="vif" style="stroke-width:2"/>` : ''}`,
      `Pédale forte : elle agit à ${Math.round(frac * 100)} % de sa course. Pédale douce : décalage du marteau ${s}`);
  },
  couvercle() {
    const top = vt('TopboardSimulation'), voi = vt('Voicing'), { defs, piano } = pianoQueue(top);
    const pos = { Mellow2: .06, Mellow1: .25, Normal: .5, Dynamic: .5, Bright1: .75, Bright2: .94 }[voi];
    const bx = 40, bw = 240, by = 204, mxv = bx + pos * bw;
    const marque = voi === 'Dynamic'
      ? `<path d="M${bx + .2 * bw},${by} L${bx + .82 * bw},${by}" class="vif"/><path d="M${bx + .82 * bw - 6},${by - 6} l6,6 -6,6" class="vif"/><text x="${bx + .51 * bw}" y="${by - 10}" text-anchor="middle" class="t">de doux à brillant selon la force</text>`
      : `<circle cx="${mxv}" cy="${by}" r="8" fill="var(--papier)" stroke="var(--ebene)" stroke-width="3"/>`;
    return svg(236, `<defs><linearGradient id="feutre-g"><stop offset="0" stop-color="var(--epicea)"/><stop offset="1" stop-color="var(--ebene)"/></linearGradient></defs>${defs}
      ${piano}
      <rect x="${bx}" y="${by - 4}" width="${bw}" height="8" rx="4" fill="url(#feutre-g)" opacity=".55"/>
      ${marque}
      <text x="${bx}" y="${by + 26}" class="t">marteaux doux</text><text x="${bx + bw}" y="${by + 26}" text-anchor="end" class="t">durs, brillants</text>`,
      `Couvercle : ${valeurLabel(K.paramById('TopboardSimulation'), top)} ; harmonisation : ${valeurLabel(K.paramById('Voicing'), voi)}`);
  },
  enveloppe() {
    const d = vt('DecayTime'), r = vt('DCAReleaseTime');
    const courbe = (dd, rr) => {
      const tau = 28 + (dd - 1) * 22, taur = 3 + (rr - 1) * 4.5, x0 = 34, xr = 210, top = 26, base = 160;
      const pts = [`M${x0 - 8},${base}`, `L${x0},${top}`];
      for (let x = x0; x <= 300; x += 4) {
        const t = x - x0, a = x <= xr ? Math.exp(-t / tau) : Math.exp(-(xr - x0) / tau) * Math.exp(-(x - xr) / taur);
        pts.push(`L${x},${(base - (base - top) * a).toFixed(1)}`);
      }
      return pts.join(' ');
    };
    return svg(200, `<line x1="26" y1="160" x2="304" y2="160" class="fin"/>
      <line x1="210" y1="16" x2="210" y2="166" class="fin" stroke-dasharray="3 4"/><text x="214" y="28" class="t">touche relâchée</text>
      <path d="${courbe(5, 5)}" class="pointille"/><path d="${courbe(d, r)}" class="vif"/>
      <text x="34" y="182" class="t">note jouée</text><text x="300" y="182" text-anchor="end" class="t">temps</text>`,
      `Extinction des notes : durée de résonance ${d}, relâchement ${r}`);
  },
  registres() {
    const kv = vt('KeyVolume');
    const zones = { Normal: [], 'High Damping': [2], 'Low Damping': [0], 'High & Low Damping': [0, 2], 'Center Damping': [1] }[kv] || [];
    const x0 = 14, w = 292, tiers = w / 3;
    const niveau = (z) => (zones.includes(z) ? 70 : 50);
    const ligne = `M${x0},${niveau(0)} H${x0 + tiers - 10} L${x0 + tiers + 10},${niveau(1)} H${x0 + 2 * tiers - 10} L${x0 + 2 * tiers + 10},${niveau(2)} H${x0 + w}`;
    return svg(200, `${zones.map((z) => `<rect x="${x0 + z * tiers}" y="30" width="${tiers}" height="150" fill="var(--epicea)" opacity=".5"/>`).join('')}
      <path d="M${x0},50 H${x0 + w}" class="pointille"/><path d="${ligne}" class="vif"/>
      ${clavier(x0, 110, w, 64)}
      <text x="${x0 + tiers / 2}" y="196" text-anchor="middle" class="t">graves</text><text x="${x0 + 1.5 * tiers}" y="196" text-anchor="middle" class="t">médium</text><text x="${x0 + 2.5 * tiers}" y="196" text-anchor="middle" class="t">aigus</text>
      <text x="${x0}" y="20" class="t">volume par registre</text>`,
      'Zones du clavier atténuées');
  },
  resonances() { return barres(['DamperResonance', 'StringResonance', 'UndampedStringResonance', 'CabinetResonance'], ['étouffoirs', 'cordes', 'cordes libres', 'caisse']); },
  bruits() { return barres(['DamperNoise', 'KeyOffEffect', 'FallbackNoise', 'KeyAttackNoise'], ['étouffoirs', 'relâchement', 'retour', 'marteaux']); },
  etire() {
    const st = vt('StretchTuning'), k = { Off: 0, Normal: 1, Wide: 2.1 }[st];
    const x0 = 14, w = 292, mid = 70;
    const path = (kk) => Array.from({ length: 74 }, (_, i) => {
      const t = i / 73, u = (t - .55) / .55, dev = Math.sign(u) * Math.abs(u) ** 2.4 * 26 * kk;
      return `${i ? 'L' : 'M'}${(x0 + t * w).toFixed(1)},${(mid - dev).toFixed(1)}`;
    }).join(' ');
    return svg(200, `<line x1="${x0}" y1="${mid}" x2="${x0 + w}" y2="${mid}" class="fin"/>
      <path d="${path(1)}" class="pointille"/><path d="${path(k)}" class="vif"/>
      <text x="${x0}" y="20" class="t">plus haut</text><text x="${x0}" y="128" class="t">plus bas</text><text x="${x0 + w * .55}" y="${mid - 8}" text-anchor="middle" class="t">juste</text>
      ${clavier(x0, 136, w, 44)}`, 'Écart de justesse le long du clavier');
  },
  temperament() {
    const p = K.paramById('Temperament'), t = vt('Temperament');
    const quintes = [0, 7, 2, 9, 4, 11, 6, 1, 8, 3, 10, 5];
    const ki = p.keys.indexOf(t.key), cx = 160, cy = 100, R = 70;
    const pos = quintes.indexOf(ki);
    const pts = quintes.map((n, i) => {
      const a = (i / 12) * 2 * Math.PI - Math.PI / 2, x = cx + R * Math.cos(a), y = cy + R * Math.sin(a);
      const dist = Math.min(Math.abs(i - pos), 12 - Math.abs(i - pos));
      const pur = t.type === 'Equal' ? .5 : Math.max(.08, 1 - dist / 4.5);
      return `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="15" fill="var(--ebene)" fill-opacity="${pur.toFixed(2)}" stroke="var(--ebene)" stroke-width="${t.type !== 'Equal' && i === pos ? 2.5 : 1}"/>
        <text x="${x.toFixed(1)}" y="${(y + 4).toFixed(1)}" text-anchor="middle" class="tf" style="fill:${pur > .55 ? '#fff' : 'var(--ebene)'}">${p.keyLabels[n]}</text>`;
    }).join('');
    return svg(200, `${pts}<text x="${cx}" y="${cy + 4}" text-anchor="middle" class="t">cycle des quintes</text>`,
      t.type === 'Equal' ? 'Tempérament égal : toutes les tonalités se valent' : `Tempérament ${valeurLabel(p, t)} : les tonalités proches sonnent plus pur`);
  },
};
export const LEGENDES = {
  salle: () => state.reverb.on ? 'Plus la salle est grande et la profondeur forte, plus le son s’y prolonge.' : 'Réverbération désactivée : le son du piano seul, sans salle.',
  courbe: () => 'En trait plein, le volume obtenu selon la force de frappe ; en pointillé, la courbe Normal. La zone beige ne produit aucun son (toucher minimum).',
  pedales: () => 'En haut, la course de la pédale forte : sur la partie beige elle n’agit pas encore ; au repère noir, les étouffoirs quittent les cordes. En bas, le marteau vu de dessus quand la pédale douce est enfoncée ; en pointillé, sa place au repos.',
  couvercle: () => ({ Open3: 'Couvercle sur la grande béquille : le son se projette au maximum, comme en concert.', Open2: 'Couvercle sur la petite béquille : un son projeté mais moins éclatant.', Open1: 'Couvercle à peine levé : un son plus rond, pour une pièce.', Closed2: 'Couvercle fermé, devant replié : le son sort près du clavier, plus intime.', Closed1: 'Couvercle fermé : le son le plus sombre et feutré.' }[vt('TopboardSimulation')]) + ' Des marteaux durs rendent le son plus brillant.',
  enveloppe: () => 'En trait plein, l’extinction d’une note tenue puis relâchée ; en pointillé, le réglage d’usine.',
  registres: () => vt('KeyVolume') === 'Normal' ? 'Tout le clavier au même volume.' : 'Les zones en beige sonnent un peu moins fort.',
  resonances: () => 'Valeurs actuelles ; le trait pointillé marque le réglage d’usine.',
  bruits: () => 'Valeurs actuelles ; le trait pointillé marque le réglage d’usine.',
  etire: () => 'Un accordeur abaisse un peu les graves et monte les aigus pour suivre les harmoniques des cordes. En pointillé : Normal.',
  temperament: () => { const t = vt('Temperament'); return t.type === 'Equal' ? 'Égal : toutes les tonalités sonnent pareil, aucune n’est parfaitement pure.' : 'Plus la note est foncée, plus la tonalité sonne pur avec ce tempérament.'; },
};
function barres(ids, noms) {
  const bw = 46, gap = (W - 4 * bw) / 5, base = 160, haut = 130;
  return svg(200, ids.map((id, i) => {
    const v = vt(id), u = usineDe(id), x = gap + i * (bw + gap);
    return `<rect x="${x}" y="${base - haut}" width="${bw}" height="${haut}" rx="6" fill="var(--epicea)" opacity=".35"/>
      <rect x="${x}" y="${base - (v / 10) * haut}" width="${bw}" height="${(v / 10) * haut}" rx="6" fill="var(--laiton)"/>
      <line x1="${x - 4}" y1="${base - (u / 10) * haut}" x2="${x + bw + 4}" y2="${base - (u / 10) * haut}" class="pointille" style="stroke:var(--ebene)"/>
      <text x="${x + bw / 2}" y="${base + 16}" text-anchor="middle" class="t">${noms[i]}</text>
      <text x="${x + bw / 2}" y="${base - haut - 8}" text-anchor="middle" class="tf">${v === 0 ? 'Off' : v}</text>`;
  }).join(''), ids.map((id, i) => `${noms[i]} ${vt(id)}`).join(', '));
}
function clavier(x0, y, w, h) {
  const n = 52, kw = w / n, noires = [1, 3, 4, 6, 0]; // motif des touches noires depuis le la
  let s = `<rect x="${x0}" y="${y}" width="${w}" height="${h}" fill="#fff" stroke="var(--ebene)"/>`;
  for (let i = 1; i < n; i++) s += `<line x1="${(x0 + i * kw).toFixed(1)}" y1="${y}" x2="${(x0 + i * kw).toFixed(1)}" y2="${y + h}" stroke="var(--trait)"/>`;
  const motif = [1, 0, 1, 1, 0, 1, 1]; // la-si, si-do, do-ré, ré-mi, mi-fa, fa-sol, sol-la
  for (let i = 0; i < n - 1; i++) if (motif[i % 7]) s += `<rect x="${(x0 + (i + 1) * kw - kw * .32).toFixed(1)}" y="${y}" width="${(kw * .64).toFixed(1)}" height="${h * .6}" fill="var(--ebene)"/>`;
  return s;
}
