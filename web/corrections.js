// Les corrections, par-dessus la partition du lecteur : ce qui a été joué à côté, là où c'était écrit.
// Le noir est juste ; seule une erreur se voit, par une couleur et par une forme :
//   tête rouge nommée : la note jouée à la place, ou en trop, à sa vraie hauteur ;
//   cercle rouge pointillé : la note écrite qui n'a pas été jouée ;
//   flèche bleue vers la gauche : trop tôt ; flèche orange vers la droite : trop tard.
// Un clic sur une marque l'explique en une phrase. Le jugement est dans web/justesse.js.
import { juger, bilan } from './justesse.js';
import { esc, fr } from './outils.js';

const NOMS = ['do', 'ré', 'mi', 'fa', 'sol', 'la', 'si'], NATURELLES = [0, 2, 4, 5, 7, 9, 11];
const mod = (a, b) => ((a % b) + b) % b;
// Gamme majeure à q dièses (ou -q bémols) : classe de hauteur -> { lettre, alt }.
function gamme(q) {
  const g = new Map(), tonique = mod(7 * q, 12), lettre0 = mod(4 * q, 7);
  NATURELLES.forEach((d, k) => { const lettre = (lettre0 + k) % 7, pc = (tonique + d) % 12; g.set(pc, { lettre, alt: mod(pc - NATURELLES[lettre] + 6, 12) - 6 }); });
  return g;
}
const GAMMES = new Map(Array.from({ length: 13 }, (_, k) => [k - 6, gamme(k - 6)]));
// Note -> nom et degré diatonique (pour sa place sur la portée), selon l'armure.
export function epeler(note, q) {
  const g = GAMMES.get(q), pc = mod(note, 12);
  let x = g.get(pc);
  if (!x) {
    const haut = { ...g.get(mod(pc + 1, 12)) }, bas = { ...g.get(mod(pc - 1, 12)) };
    haut.alt--; bas.alt++;
    x = Math.abs(haut.alt) > 1 ? bas : Math.abs(bas.alt) > 1 ? haut : q < 0 ? haut : bas;
  }
  return { nom: NOMS[x.lettre] + (x.alt > 0 ? '♯' : x.alt < 0 ? '♭' : ''), degre: 7 * Math.floor((note - x.alt) / 12) + x.lettre };
}
// Armure la plus plausible d'un groupe de notes : celle dont la gamme en contient le plus.
export function armureDe(notes) {
  let mieux = 0, score = -1;
  for (const q of [0, 1, -1, 2, -2, 3, -3, 4, -4, 5, -5, 6, -6]) {
    const s = notes.reduce((a, n) => a + GAMMES.get(q).has(mod(n, 12)), 0);
    if (s > score) { score = s; mieux = q; }
  }
  return mieux;
}

const SVG = 'http://www.w3.org/2000/svg', CLE = 'corrections', CLE_EXIGENCE = 'corrections-rythme';
const el = (nom, attrs, ...dedans) => { const x = document.createElementNS(SVG, nom); for (const [k, v] of Object.entries(attrs)) x.setAttribute(k, v); x.append(...dedans); return x; };
const SILENCE = 1800; // ms sans jouer : on juge aussi les dernières notes et l'on propose les mesures à reprendre
const duree = (ms) => (ms >= 1000 ? `${(ms / 1000).toFixed(1).replace('.', ',')} s` : `${Math.round(ms / 10) * 10} ms`);

const symbole = (dedans) => `<svg viewBox="0 0 30 20" aria-hidden="true">${dedans}</svg>`;
const LEGENDE = [
  ['fausses', 'fausse', 'Fausse note', symbole('<ellipse class="plein" cx="15" cy="10" rx="7.4" ry="5.2" transform="rotate(-20 15 10)"/>')],
  ['oubliees', 'oubliee', 'Non jouée', symbole('<ellipse class="encre" cx="15" cy="10" rx="5" ry="3.6" transform="rotate(-20 15 10)"/><ellipse class="cercle" cx="15" cy="10" rx="9.4" ry="8"/>')],
  ['tot', 'tot', 'Trop tôt', symbole('<ellipse class="halo" cx="21" cy="10" rx="8" ry="7"/><ellipse class="encre" cx="21" cy="10" rx="5" ry="3.6" transform="rotate(-20 21 10)"/><path class="trait" d="M12 10H5"/><path class="pointe" d="M0 10l6-4.5v9z"/>')],
  ['tard', 'tard', 'Trop tard', symbole('<ellipse class="halo" cx="9" cy="10" rx="8" ry="7"/><ellipse class="encre" cx="9" cy="10" rx="5" ry="3.6" transform="rotate(-20 9 10)"/><path class="trait" d="M18 10h7"/><path class="pointe" d="M30 10l-6-4.5v9z"/>')],
];

// legende : le bandeau sous la barre ; interrupteur, exigence : leurs champs ; redessiner() : le lecteur replace les marques.
export function creerCorrections({ legende, interrupteur, exigence, redessiner, allerA, status }) {
  let actif = localStorage.getItem(CLE) === '1', p = null, instants = [], notes = [], suivi = null, jeu = [], depart = 0;
  let resultat = null, version = 0, minuteur = null, repos = null, armures = new Map(), marques = [];
  interrupteur.checked = actif;
  exigence.value = ['souple', 'stricte'].includes(localStorage.getItem(CLE_EXIGENCE)) ? localStorage.getItem(CLE_EXIGENCE) : 'normale';
  legende.innerHTML = `<ul>${LEGENDE.map(([cle, classe, nom, s]) => `<li class="ecart ${classe}">${s}<span>${nom}</span> <b data-compte="${cle}">0</b></li>`).join('')}</ul><p class="bilan"></p><button type="button" class="btn" data-action="effacer">Effacer</button>`;

  const possible = () => notes.some((n) => Number.isFinite(n.y));
  function nouveau(partition, nouvelles, ins, s) {
    p = partition; notes = nouvelles; instants = ins; suivi = s; armures = new Map();
    effacer();
  }
  function effacer() {
    jeu = []; depart = suivi.fil.length;
    clearTimeout(minuteur); clearTimeout(repos); minuteur = null;
    calculer(false);
  }
  function jouer(note, t, v) {
    jeu.push({ note, t, v });
    if (!actif) return;
    clearTimeout(repos); repos = setTimeout(() => calculer(true), SILENCE);
    minuteur ??= setTimeout(() => calculer(false), 120); // quelques notes à la fois
  }
  function calculer(fini) {
    clearTimeout(minuteur); minuteur = null;
    if (!p) return;
    legende.hidden = !actif; version++; marques = [];
    resultat = actif && possible() ? juger(instants, jeu, suivi.fil.slice(depart), { fini, exigence: exigence.value }) : null;
    const b = resultat && bilan(instants, resultat);
    for (const [cle] of LEGENDE) { const c = legende.querySelector(`[data-compte=${cle}]`); c.textContent = b?.[cle] ?? 0; c.parentNode.classList.toggle('vide', !b?.[cle]); }
    const texte = legende.querySelector('.bilan');
    if (!possible()) texte.textContent = fr('Cette partition date d’avant les corrections : créez-la de nouveau à partir du MIDI ou de la prise.');
    else if (!jeu.length) texte.textContent = fr('Jouez : ce qui est à côté se marque sur la partition. Touchez une marque pour savoir pourquoi.');
    else if (b?.part === null) texte.textContent = 'J’écoute…';
    else if (b) texte.innerHTML = `<b>${Math.floor(b.part * 100)} %</b> de notes justes${fini && b.mesures.length ? ` <span class="reprendre">${fr('À reprendre :')} ${b.mesures.map((m) => `<button type="button" data-mesure="${m.mesure}" title="${m.fautes} erreurs">mesure ${m.mesure}</button>`).join('')}</span>` : ''}`;
    redessiner();
  }

  // ---------- Dessin ----------
  function armureAutour(mesure) {
    const m = Math.floor(mesure / 4); // l'armure peut changer en route
    if (!armures.has(m)) armures.set(m, armureDe(instants.filter((x) => Math.abs(x.mesure - mesure) <= 8).flatMap((x) => x.notes)));
    return armures.get(m);
  }
  // Où dessiner une note qui n'est pas écrite : par rapport à une note voisine de la même portée, dans la gamme.
  function placer(x) {
    const ici = instants[x.i], q = armureAutour(ici.mesure), e = p.espace || 1, sienne = epeler(x.note, q);
    const voisines = [-2, -1, 0, 1, 2].flatMap((d) => (instants[x.i + d]?.ecrites || []).filter((n) => Number.isFinite(n.y)).map((n) => ({ n, d: Math.abs(d) })));
    const reference = x.voulue && Number.isFinite(x.voulue.y) ? x.voulue : ici.ecrites.find((n) => Number.isFinite(n.y)) ?? voisines[0]?.n;
    if (!reference) return null;
    const portee = x.voulue ? x.voulue.canal : voisines.reduce((a, v) => (Math.abs(v.n.note - x.note) < Math.abs(a.n.note - x.note) ? v : a)).n.canal;
    const sures = voisines.filter(({ n }) => n.canal === portee && n.s === reference.s).sort((a, b) => a.d - b.d || Math.abs(a.n.note - x.note) - Math.abs(b.n.note - x.note));
    const r = (sures.find(({ n }) => GAMMES.get(q).has(mod(n.note, 12))) || sures[0])?.n || reference;
    const y = r.y - ((sienne.degre - epeler(r.note, q).degre) * e) / 2;
    const apres = instants[x.i + 1]?.ecrites.find((n) => n.s === reference.s && Number.isFinite(n.x));
    let gx = reference.x + (apres && apres.x > reference.x ? x.part * (apres.x - reference.x) : 0);
    // Pas par-dessus une tête écrite au même endroit.
    while (ici.ecrites.some((n) => n.s === reference.s && Math.abs(n.x - gx) < 1.2 * e && Math.abs(n.y - y) < 0.95 * e)) gx += 1.45 * e;
    return { s: reference.s, x: gx, y, nom: sienne.nom };
  }
  const nommer = (n, mesure) => `<b>${esc(epeler(n.note, armureAutour(mesure)).nom)}</b>`;
  function phrase({ e, r, x, mesure, nom }) {
    if (x) return x.voulue ? `Vous avez joué <b>${esc(nom)}</b>. C’est ${nommer(x.voulue, mesure)} qui est écrit.` : `<b>${esc(nom)}</b> est en trop : rien de tel n’est écrit ici.`;
    const qui = nommer(e, mesure), ms = duree(Math.abs(r.ecart)), part = r.part >= 0.1 && r.part < 2 ? ` (${Math.round(r.part * 20) * 5} % de la durée attendue)` : '';
    if (r.etat === 'oubliee') return `${qui} n’a pas été joué.`;
    if (r.etat === 'remplacee') return `${qui} est écrit, vous avez joué <b>${esc(epeler(r.jouee, armureAutour(mesure)).nom)}</b>.`;
    if (r.etat === 'tot') return r.decale ? `${qui} arrive trop tôt : la durée d’avant est écourtée de ${ms}${part}.` : `${qui} est joué trop tôt, de ${ms}${part}. La suite est en place.`;
    if (r.ecart > 1200) return `Arrêt de ${ms} avant ${qui}.`;
    return r.decale ? `${qui} arrive trop tard : la durée d’avant s’est allongée de ${ms}${part}.` : `${qui} est joué trop tard, de ${ms}${part}. La suite est en place.`;
  }
  function marquesDe(s) {
    if (!resultat) return [];
    const liste = [];
    instants.forEach((ins) => {
      const fleches = new Set();
      for (const e of ins.ecrites) {
        const r = resultat.ecrites.get(e);
        if (!r || r.etat === 'juste' || e.s !== s || !Number.isFinite(e.y)) continue;
        const cle = `${e.canal}${r.etat}`; // une flèche par portée suffit à un accord
        liste.push({ type: r.etat, e, r, mesure: ins.mesure, x: e.x, y: e.y, fleche: !fleches.has(cle) });
        fleches.add(cle);
      }
    });
    for (const x of resultat.jouees) { const g = placer(x); if (g && g.s === s) liste.push({ type: 'fausse', x: g.x, y: g.y, nom: g.nom, mesure: instants[x.i].mesure, xj: x }); }
    return liste;
  }
  // Ligne de l'écran (élément .portee) montrant le système s : refait ses marques si elles ont changé.
  function dessiner(ligne, s) {
    const etat = `${s}:${version}`;
    if (ligne.dataset.marques === etat) return;
    ligne.dataset.marques = etat;
    ligne.querySelector('.marques')?.remove(); ligne.querySelector('.bulle')?.remove();
    if (s === null || !resultat) return;
    const e = p.espace || 1, boite = p.systemes[s].boite, svg = el('svg', { class: 'marques', viewBox: boite.join(' '), 'aria-hidden': 'true' });
    const liste = marquesDe(s);
    for (const m of liste) {
      const cx = m.x + 0.65 * e, cy = m.y, g = el('g', { class: `ecart ${m.type === 'remplacee' ? 'oubliee' : m.type}` });
      if (m.type === 'fausse') {
        g.append(el('ellipse', { class: 'plein', cx, cy, rx: 0.76 * e, ry: 0.54 * e, transform: `rotate(-20 ${cx} ${cy})`, 'stroke-width': 0.12 * e }));
        // Le nom va du côté opposé à la note écrite, au-dessus ou au-dessous : à droite, il couvrirait la suivante.
        const dessus = !m.xj.voulue || m.xj.note > m.xj.voulue.note;
        const nom = el('text', { x: cx, y: cy + (dessus ? -0.85 : 1.95) * e, 'text-anchor': 'middle', 'font-size': 1.55 * e, 'stroke-width': 0.4 * e }); nom.textContent = m.nom; g.append(nom);
      } else if (m.type === 'oubliee' || m.type === 'remplacee') {
        g.append(el('ellipse', { class: 'cercle', cx, cy, rx: 1.12 * e, ry: 0.92 * e, 'stroke-width': 0.2 * e, 'stroke-dasharray': `${0.42 * e} ${0.26 * e}` }));
      } else {
        const sens = m.type === 'tot' ? -1 : 1, a = cx + sens * 1.1 * e, b = a + sens * e * (0.5 + 1.3 * Math.min(1, m.r.part));
        g.append(el('ellipse', { class: 'halo', cx, cy, rx: 1.05 * e, ry: 0.85 * e, 'stroke-width': 0.14 * e }));
        if (m.fleche) g.append(el('path', { class: 'trait', d: `M${a} ${cy}H${b}`, 'stroke-width': 0.28 * e }), el('path', { class: 'pointe', d: `M${b + sens * 0.85 * e} ${cy}L${b} ${cy - 0.6 * e}V${cy + 0.6 * e}Z` }));
      }
      g.append(el('circle', { class: 'cible', cx, cy, r: 1.5 * e }));
      g.dataset.k = marques.push(m) - 1;
      svg.append(g);
    }
    ligne.append(svg);
  }
  // Rend true si le clic concernait une marque.
  function clic(ev) {
    document.querySelectorAll('.lecteur .bulle').forEach((b) => b.remove());
    const g = ev.target.closest?.('.marques .ecart'); if (!g) return false;
    const m = marques[g.dataset.k], ligne = g.closest('.portee'), [bx, by, bl, bh] = p.systemes[+ligne.dataset.systeme].boite;
    const bulle = document.createElement('p');
    bulle.className = `bulle ecart ${g.classList[1]}`; bulle.setAttribute('role', 'status');
    bulle.innerHTML = fr(phrase({ e: m.e, r: m.r, x: m.xj, mesure: m.mesure, nom: m.nom }));
    const gauche = (m.x - bx) / bl, haut = (m.y - by) / bh;
    bulle.style[gauche > 0.6 ? 'right' : 'left'] = `${100 * (gauche > 0.6 ? 1 - gauche : gauche)}%`;
    bulle.style[haut > 0.5 ? 'bottom' : 'top'] = `calc(${100 * (haut > 0.5 ? 1 - haut : haut)}% + 22px)`;
    ligne.append(bulle);
    return true;
  }

  interrupteur.onchange = () => {
    actif = interrupteur.checked; localStorage.setItem(CLE, actif ? '1' : '0');
    calculer(true);
  };
  exigence.onchange = () => { localStorage.setItem(CLE_EXIGENCE, exigence.value); calculer(true); if (!actif) status('La tolérance servira quand les corrections seront affichées.'); };
  legende.addEventListener('click', (ev) => {
    const b = ev.target.closest('button'); if (!b) return;
    ev.stopPropagation();
    if (b.dataset.mesure) allerA(+b.dataset.mesure); else effacer();
  });
  return { nouveau, effacer, jouer, dessiner, clic, finir: () => calculer(true) };
}
