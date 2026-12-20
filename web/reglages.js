// L'espace Réglages : les pages (Essentiel, puis un module par thème), leurs contrôles et leur mise à jour.
// Seule la page ouverte est dans le document. Ce module modifie l'état (web/etat.js) et prévient par
// surChangement(id) ; l'envoi au piano est fait par la page.
import * as K from './kawai-ca99.js';
import { $, esc, fr } from './outils.js';
import { state, store, usineDe, vt, levelLabel, valeurLabel, ecart } from './etat.js';
import { PLANCHES, LEGENDES, imagePiano } from './planches.js';

const ic = (d) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>`;
// Les réglages sont regroupés par ce qu'ils changent pour le pianiste, et non par leur place dans le menu du piano.
const PAGES = [
  { id: 'essentiel', label: 'Essentiel', icone: ic('M4 7h9M19 7h1M4 17h1M11 17h9M16 4.5a2.5 2.5 0 1 1 0 5 2.5 2.5 0 0 1 0-5zM8 14.5a2.5 2.5 0 1 1 0 5 2.5 2.5 0 0 1 0-5z') },
  { id: 'son', label: 'Son et salle', icone: ic('M4 15V9h4l5-4v14l-5-4zM16.5 8.5a5 5 0 0 1 0 7M19 6a8.5 8.5 0 0 1 0 12'),
    intro: 'Le piano que vous jouez, et la salle dans laquelle il sonne.' },
  { id: 'toucher', label: 'Toucher et pédales', icone: ic('M3 5h18v14H3zM9 5v14M15 5v14M7.5 5v7h3V5M13.5 5v7h3V5'),
    intro: 'Ce que ressentent vos doigts sur les touches, et vos pieds sur les pédales.' },
  { id: 'timbre', label: 'Timbre', icone: ic('M4 20 14 10M11.5 7.5l5 5 3.5-3.5-5-5z'),
    intro: 'La couleur du son : la dureté des marteaux, l’ouverture du couvercle, la durée des notes et l’équilibre entre graves et aigus.' },
  { id: 'resonances', label: 'Résonances', icone: ic('M3 12c2-6 4-6 6 0s4 6 6 0 4-6 6 0'),
    intro: 'Ce qui, sur un piano acoustique, sonne en plus de la corde frappée : les autres cordes, le meuble, les bruits de la mécanique.' },
  { id: 'accord', label: 'Accord', icone: ic('M8.5 3v8a3.5 3.5 0 0 0 7 0V3M12 14.5V21'),
    intro: 'La justesse du piano : l’accord étiré des extrêmes du clavier, et le tempérament.' },
  { id: 'piece', label: 'Pièce et casque', titre: 'Le piano entier', icone: ic('M4 15v-3a8 8 0 0 1 16 0v3M3 14h4v6H4.5A1.5 1.5 0 0 1 3 18.5zM17 14h4v4.5a1.5 1.5 0 0 1-1.5 1.5H17z'),
    intro: 'Ces réglages valent pour le piano entier et ne changent pas avec les presets musicaux. Le piano ne communique pas leur valeur : rien n’est coché tant que vous ne les avez pas réglés ici.' },
];
function fiches(page) {
  const rendering = K.isRendering(state.sound);
  switch (page) {
    case 'son': return [
      ...(rendering ? [{ titre: 'Modélisation SK-EX Rendering', params: ['RenderingCharacter', 'ResonanceDepth'] }] : []),
      { titre: 'Salle', vis: 'salle', reverb: true },
    ];
    case 'toucher': return [
      { titre: 'Clavier', vis: 'courbe', params: ['TouchCurve', 'MinimumTouch', 'HammerDelay'] },
      { titre: 'Pédales', vis: 'pedales', params: ['HalfPedalAdjust', 'SoftPedalDepth'] },
    ];
    case 'timbre': return [
      { titre: 'Marteaux et couvercle', vis: 'couvercle', params: ['Voicing', 'TopboardSimulation'] },
      { titre: 'Durée des notes', vis: 'enveloppe', params: ['DecayTime', 'DCAReleaseTime'] },
      { titre: 'Équilibre du clavier', vis: 'registres', params: ['KeyVolume'] },
    ];
    case 'resonances': return [
      rendering
        ? { titre: 'Résonances', note: 'SK-EX Rendering modélise lui-même les résonances : réglez-en la quantité dans « Son et salle ».' }
        : { titre: 'Résonances', vis: 'resonances', params: ['DamperResonance', 'StringResonance', 'UndampedStringResonance', 'CabinetResonance'] },
      { titre: 'Bruits de mécanique', vis: 'bruits', params: ['DamperNoise', 'KeyOffEffect', 'FallbackNoise', 'KeyAttackNoise'] },
    ];
    case 'accord': return [
      { titre: 'Accord étiré', vis: 'etire', params: ['StretchTuning'] },
      { titre: 'Tempérament', vis: 'temperament', params: ['Temperament'] },
    ];
    case 'piece': return [
      { titre: 'Pièce et haut-parleurs', params: K.PARAMS.filter((p) => p.group === 'piece').map((p) => p.id) },
      { titre: 'Casque', params: K.PARAMS.filter((p) => p.group === 'casque').map((p) => p.id) },
    ];
  }
  return [];
}
const ecartsDe = (page) => fiches(page).flatMap((f) => f.params || []).filter((id) => ecart(K.paramById(id))).length;

// Sons, par famille de pianos.
const FAMILLES = [
  ['Shigeru Kawai de concert', ['SK-EX Rendering', 'SK-EX Concert', 'SK-EX Jazz Clean', 'SK-EX Warm']],
  ['Kawai EX de concert', ['EX Concert', 'EX Warm', 'EX Standard', 'EX Pop Grand', 'EX Pop Piano', 'EX New Age', 'EX Modern']],
  ['Shigeru Kawai demi-queue', ['SK-5 Classical', 'SK-5 Jazz Old School', 'SK-5 Pop']],
  ['Piano droit', ['Upright Classical', 'Upright Boogie', 'Upright Honky Tonk']],
];
const SON_INFO = {
  'SK-EX Rendering': 'Le plus réaliste : résonances modélisées', 'SK-EX Concert': 'Clair, basses riches : le classique',
  'SK-EX Jazz Clean': 'Net et direct, pour le jazz', 'SK-EX Warm': 'Plus chaud et plus rond',
  'EX Concert': 'Grand de concert, caractère différent', 'EX Warm': 'Rond et chaleureux', 'EX Standard': 'Équilibré, polyvalent',
  'EX Pop Grand': 'Brillant, passe bien dans un mix', 'EX Pop Piano': 'Brillant et présent', 'EX New Age': 'Doux, attaque adoucie',
  'EX Modern': 'Brillant et moderne', 'SK-5 Classical': 'Demi-queue intime', 'SK-5 Jazz Old School': 'Demi-queue au grain ancien',
  'SK-5 Pop': 'Demi-queue plus brillant', 'Upright Classical': 'Piano droit', 'Upright Boogie': 'Piano droit de bar',
  'Upright Honky Tonk': 'Piano de saloon, désaccordé',
};
const BORNES = {
  MinimumTouch: ['le moindre effleurement', 'un appui franc'], DecayTime: ['courte', 'longue'], DCAReleaseTime: ['sèche', 'qui traîne'],
  HalfPedalAdjust: ['tôt', 'tard'], SoftPedalDepth: ['léger', 'marqué'], ResonanceDepth: ['peu', 'beaucoup'], Brilliance: ['sombre', 'brillant'],
  HammerDelay: ['aucun', 'marqué'],
};
const TOUCHERS = ['Light4', 'Light3', 'Light2', 'Light1', 'Normal', 'Heavy1', 'Heavy2', 'Heavy3', 'Heavy4'];
const MARTEAUX = ['Mellow2', 'Mellow1', 'Normal', 'Bright1', 'Bright2']; // plus « Dynamic », selon la frappe
const COUVERCLE = K.paramById('TopboardSimulation');

// ---------- Contrôles d'un module ----------
const option = (value, label, choisie) => `<option value="${esc(value)}"${choisie ? ' selected' : ''}>${esc(label)}</option>`;
const pastilles = (nom, options, valeur, labelId) => `<fieldset class="choix" aria-labelledby="${labelId}">${options.map((o) =>
  `<label><input type="radio" name="${nom}" value="${o.value}"${o.value === valeur ? ' checked' : ''}><span>${o.label}</span></label>`).join('')}</fieldset>`;
const glissiere = (id, min, max, v, affiche, bornes, attrs = '') => `<div class="niveau"><input type="range" id="${id}" min="${min}" max="${max}" step="1" value="${v}" ${attrs}><output for="${id}" id="out-${id}">${affiche}</output></div>${bornes ? `<div class="bornes" aria-hidden="true"><span>${bornes[0]}</span><span>${bornes[1]}</span></div>` : ''}`;

function ctrlHtml(p) {
  let v = store(p)[p.id];
  if (p.system && v === undefined && p.kind === 'level') v = p.default;
  if (p.kind === 'level') return glissiere('in-' + p.id, p.min, p.max, v, levelLabel(p, v), BORNES[p.id] || (p.min === 0 ? ['absent', 'marqué'] : null), `aria-labelledby="nom-${p.id}" aria-describedby="aide-${p.id}"`);
  if (p.kind === 'temperament') {
    const t = v || { type: 'Equal', key: 'C' };
    return `<div class="deux">
      <select id="in-${p.id}" aria-label="Tempérament">${p.options.map((o) => option(o.value, o.label, o.value === t.type)).join('')}</select>
      <select id="key-${p.id}" aria-label="Tonalité du tempérament"${t.type === 'Equal' ? ' disabled' : ''}>${p.keys.map((k, i) => option(k, p.keyLabels[i], k === t.key)).join('')}</select></div>`;
  }
  const options = p.id === 'TouchCurve' ? [...TOUCHERS, 'Off'].map((x) => p.options.find((o) => o.value === x)) : p.options;
  return pastilles('in-' + p.id, options, v, 'nom-' + p.id);
}
function rowHtml(id) {
  const p = K.paramById(id);
  if (!p || (p.showIf && Object.entries(p.showIf).some(([k, v]) => state.system[k] !== v))) return '';
  return `<div class="param" id="p-${id}">
    <div class="tete"><span class="nom" id="nom-${id}">${p.label}</span>${id in K.FACTORY_VT && !p.system ? `<button type="button" class="usine" data-reset="${id}" title="Réglage d’usine"${ecart(p) ? '' : ' hidden'}>Revenir à ${esc(valeurLabel(p, usineDe(id)))}</button>` : ''}</div>
    <p class="aide" id="aide-${id}">${fr(p.help)}</p>
    <div class="ctrl">${ctrlHtml(p)}</div></div>`;
}
const LIEUX = [{ value: 'Off', label: 'Aucune' }, ...K.REVERB_TYPES];
const lieu = () => (state.reverb.on ? state.reverb.type : 'Off');
const reverbHtml = () => `<div class="param"><div class="tete"><span class="nom" id="nom-rev-type">Lieu</span></div>
    <div class="ctrl">${pastilles('rev-type', LIEUX, lieu(), 'nom-rev-type')}</div></div>
  <div class="param"><div class="tete"><span class="nom" id="nom-rev-depth">Profondeur</span></div>
    <p class="aide" id="aide-rev-depth">Les sons d’usine sont réglés vers 38 (50 pour les sons jazz). Au-delà de 70, le son se noie.</p>
    <div class="ctrl">${glissiere('rev-depth', 0, 127, state.reverb.depth, state.reverb.depth, ['sec', 'noyé'], 'aria-labelledby="nom-rev-depth" aria-describedby="aide-rev-depth"')}</div></div>`;
const sonsHtml = () => `<div class="familles" role="radiogroup" aria-label="Son de piano">${FAMILLES.map(([famille, noms]) => `<h2>${famille}</h2><div class="sons">${noms.map((n) =>
  `<label class="son"><input type="radio" name="sound" value="${n}"${n === state.sound ? ' checked' : ''}><span><b>${n}</b><i>${SON_INFO[n]}</i></span></label>`).join('')}</div>`).join('')}</div>`;

function moduleHtml(page) {
  return `<header class="entete"><h1 id="titrePage" tabindex="-1">${page.label}</h1><p>${fr(page.intro)}</p><div class="actions" data-actions></div></header>
    ${page.id === 'son' ? sonsHtml() : ''}
    ${fiches(page.id).map((f) => `<section class="carte fiche${f.vis ? '' : ' seule'}"><h2>${f.titre}</h2>
      ${f.vis ? `<figure class="planche"><div data-vis="${f.vis}">${PLANCHES[f.vis]()}</div><figcaption data-legende="${f.vis}"></figcaption></figure>` : ''}
      <div class="params">${f.note ? `<p class="aide">${fr(f.note)}</p>` : ''}${(f.params || []).map(rowHtml).join('')}${f.reverb ? reverbHtml() : ''}</div></section>`).join('')}`;
}

// ---------- Essentiel ----------
const essentielHtml = () => `<section class="carte vedette">
    <div class="vedette-haut">
      <div class="vedette-texte"><h1 id="titrePage" tabindex="-1"></h1><p id="descPreset"></p><div class="actions" data-actions></div></div>
      <img id="es-piano" alt="">
    </div>
    <div class="couvercles" role="group" aria-label="Couvercle">${COUVERCLE.options.map((o) => `<button type="button" data-couvercle="${o.value}"><img src="${imagePiano(o.value)}" alt="">${o.label}</button>`).join('')}</div>
  </section>
  <section class="carte essentiels" aria-label="Réglages essentiels">
    <div><div class="ligne"><label for="es-son">Piano</label><button type="button" class="lien" data-page="son">Comparer les ${K.SOUNDS.length} sons</button></div>
      <select id="es-son">${FAMILLES.map(([f, noms]) => `<optgroup label="${f}">${noms.map((n) => option(n, n)).join('')}</optgroup>`).join('')}</select>
      <p class="aide" id="es-son-info"></p></div>
    <div><div class="ligne"><label for="es-toucher">Toucher</label><output for="es-toucher" id="es-toucher-val"></output></div>
      <input type="range" id="es-toucher" min="0" max="${TOUCHERS.length - 1}" step="1">
      <div class="bornes" aria-hidden="true"><span>léger</span><span>lourd</span></div></div>
    <div><div class="ligne"><label for="es-marteaux">Marteaux</label><output for="es-marteaux" id="es-marteaux-val"></output></div>
      <input type="range" id="es-marteaux" min="0" max="${MARTEAUX.length - 1}" step="1">
      <div class="bornes"><span aria-hidden="true">doux</span><button type="button" class="pastille" id="es-frappe" title="Doux en jouant doucement, brillant en jouant fort">Selon la frappe</button><span aria-hidden="true">brillants</span></div></div>
    <div><div class="ligne"><label for="es-salle">Salle</label><output for="es-prof" id="es-prof-val"></output></div>
      <select id="es-salle">${LIEUX.map((l) => option(l.value, l.value === 'Off' ? 'Sans réverbération' : l.label)).join('')}</select>
      <input type="range" id="es-prof" min="0" max="127" step="1" aria-label="Profondeur de la réverbération"></div>
  </section>`;

// surChangement(id) : un réglage vient de changer. preset() : { nom, desc, modifie } à montrer en tête.
// actions() : boutons de tête (HTML), communs à toutes les pages.
export function creerReglages({ nav, contenu, surChangement, preset, actions }) {
  const CLE = 'kawai-page';
  let page = PAGES.find((p) => p.id === localStorage.getItem(CLE)) || PAGES[0];

  nav.innerHTML = PAGES.map((p) => `${p.titre ? `<h2>${p.titre}</h2>` : ''}<button type="button" data-page="${p.id}">${p.icone}<span>${p.label}</span><span class="ecarts" title="Réglages différents de l’usine" hidden></span></button>`).join('');

  // Reconstruit la page ouverte ; le clavier reste sur le contrôle où il était.
  function render() {
    const a = contenu.contains(document.activeElement) ? document.activeElement : null;
    const cible = a && (a.type === 'radio' ? `input[name="${a.name}"][value="${a.value}"]` : a.id ? '#' + a.id : null);
    contenu.innerHTML = page.id === 'essentiel' ? essentielHtml() : moduleHtml(page);
    refresh();
    if (cible) contenu.querySelector(cible)?.focus({ preventScroll: true });
  }
  // Après un changement : textes, dessins et écarts, sans reconstruire les contrôles.
  function refresh() {
    const p = preset();
    if (page.id === 'essentiel') majEssentiel(p);
    contenu.querySelector('[data-actions]').innerHTML = actions(page.id);
    contenu.querySelectorAll('[data-vis]').forEach((el) => {
      // La courbe de toucher glisse de l'ancienne forme à la nouvelle.
      const avant = el.dataset.vis === 'courbe' && $('courbe')?.getAttribute('d');
      el.innerHTML = PLANCHES[el.dataset.vis]();
      const c = avant && $('courbe'), apres = c && c.getAttribute('d');
      if (c && avant !== apres) { c.setAttribute('d', avant); c.getBoundingClientRect(); requestAnimationFrame(() => c.setAttribute('d', apres)); }
    });
    contenu.querySelectorAll('[data-legende]').forEach((el) => { el.textContent = fr(LEGENDES[el.dataset.legende]()); });
    contenu.querySelectorAll('[data-reset]').forEach((b) => { b.hidden = !ecart(K.paramById(b.dataset.reset)); });
    nav.querySelectorAll('[data-page]').forEach((b) => {
      const n = ecartsDe(b.dataset.page), e = b.querySelector('.ecarts');
      e.textContent = n; e.hidden = !n;
      if (b.dataset.page === page.id) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
    });
  }
  function majEssentiel(p) {
    const top = vt('TopboardSimulation'), voi = vt('Voicing'), tc = vt('TouchCurve');
    const nom = (id) => valeurLabel(K.paramById(id), vt(id));
    $('titrePage').textContent = fr(p.nom);
    $('descPreset').textContent = p.modifie ? 'Modifié depuis le chargement du preset.' : fr(p.desc);
    const img = $('es-piano');
    if (img.dataset.top !== top) { img.dataset.top = top; img.src = imagePiano(top); img.alt = 'Piano à queue, couvercle : ' + nom('TopboardSimulation').toLowerCase(); }
    contenu.querySelectorAll('[data-couvercle]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.couvercle === top));
    $('es-son').value = state.sound; $('es-son-info').textContent = SON_INFO[state.sound] || '';
    const pos = (id, i, texte) => { const r = $(id); r.value = i; r.setAttribute('aria-valuetext', texte); $(id + '-val').textContent = texte; };
    pos('es-toucher', tc === 'Off' ? 4 : TOUCHERS.indexOf(tc), nom('TouchCurve'));
    pos('es-marteaux', voi === 'Dynamic' ? 2 : MARTEAUX.indexOf(voi), nom('Voicing'));
    $('es-frappe').setAttribute('aria-pressed', voi === 'Dynamic');
    $('es-salle').value = lieu();
    $('es-prof').disabled = !state.reverb.on;
    pos('es-prof', state.reverb.depth, state.reverb.on ? 'Profondeur ' + state.reverb.depth : '');
  }
  function ouvrir(id, { focus = true } = {}) {
    page = PAGES.find((p) => p.id === id) || PAGES[0];
    localStorage.setItem(CLE, page.id);
    render(); scrollTo(0, 0);
    nav.querySelector('[aria-current]').scrollIntoView({ block: 'nearest', inline: 'nearest' });
    if (focus) $('titrePage').focus({ preventScroll: true });
  }

  // ---------- Interaction ----------
  const regler = (id, v) => { store(K.paramById(id))[id] = v; surChangement(id); };
  function choisirSon(nom) {
    const avant = K.isRendering(state.sound);
    state.sound = nom;
    if (avant !== K.isRendering(nom)) render(); // d'autres réglages s'appliquent
    surChangement('Sound');
  }
  function choisirLieu(v) {
    const etait = state.reverb.on;
    state.reverb.on = v !== 'Off';
    if (state.reverb.on !== etait) surChangement('Reverb');
    if (state.reverb.on) { state.reverb.type = v; surChangement('ReverbType'); }
  }
  nav.addEventListener('click', (e) => { const b = e.target.closest('[data-page]'); if (b) ouvrir(b.dataset.page); });
  contenu.addEventListener('input', (e) => {
    const t = e.target, v = +t.value;
    if (t.type !== 'range') return;
    if (t.id === 'es-toucher') return regler('TouchCurve', TOUCHERS[v]);
    if (t.id === 'es-marteaux') return regler('Voicing', MARTEAUX[v]);
    if (t.id === 'es-prof' || t.id === 'rev-depth') {
      state.reverb.depth = v;
      if (t.id === 'rev-depth') $('out-rev-depth').textContent = v;
      return surChangement('ReverbDepth');
    }
    const id = t.id.slice(3);
    $('out-in-' + id).textContent = levelLabel(K.paramById(id), v);
    regler(id, v);
  });
  contenu.addEventListener('change', (e) => {
    const t = e.target;
    if (t.name === 'sound' || t.id === 'es-son') return choisirSon(t.value);
    if (t.name === 'rev-type' || t.id === 'es-salle') return choisirLieu(t.value);
    if (t.id === 'in-Temperament' || t.id === 'key-Temperament') {
      const type = $('in-Temperament').value;
      $('key-Temperament').disabled = type === 'Equal';
      return regler('Temperament', { type, key: $('key-Temperament').value });
    }
    if (t.type === 'radio' && t.name.startsWith('in-')) {
      const id = t.name.slice(3); regler(id, t.value);
      if (id === 'ToneControl') render(); // la brillance n'a de sens qu'avec « Brillance réglable »
    }
  });
  contenu.addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.page) return ouvrir(b.dataset.page);
    if (b.dataset.couvercle) return regler('TopboardSimulation', b.dataset.couvercle);
    if (b.id === 'es-frappe') return regler('Voicing', vt('Voicing') === 'Dynamic' ? 'Normal' : 'Dynamic');
    if (b.dataset.reset) {
      const id = b.dataset.reset;
      regler(id, structuredClone(usineDe(id))); render();
      $('p-' + id)?.querySelector('input:checked,input[type=range],select')?.focus();
    }
  });

  return { render, refresh, ouvrir };
}
