// Kawai CA99 : paramètres du Virtual Technician, sons, réverbération et encodage SysEx.
// Source : table sysex.json de l'application PianoRemote 1.1.12 (interface 1.3.13), vérifiée sur un CA99.
// Module partagé entre l'interface web (web/index.html) et l'outil en ligne de commande (tools/preset.mjs).
//
// Message de réglage : F0 40 7F 10 08 02 v1 v2 partie données F7  (partie 00 = Main1)
// Le piano n'accepte les réglages du Virtual Technician qu'après SYNC ; il accuse réception
// de chaque message par F0 40 7F 07 04 1E v1 v2 partie F7. ASYNC lui rend la main, réglages conservés.

export const SYNC = [0xF0, 0x40, 0x7F, 0x7E, 0x08, 0x02, 0x01, 0x01, 0xF7];
export const ASYNC = [0xF0, 0x40, 0x7F, 0x7E, 0x08, 0x02, 0x01, 0x00, 0xF7];
export const PRESET_FORMAT = 'kawai-ca99-preset/1';
const MAIN1 = 0x00;
const SYSTEM = 0x7F; // partie « System » : réglages du piano entier (pièce, casque)

// Tables d'affichage de l'application : niveau affiché (0 = Off … 10) -> valeur brute.
const NOISE = [0, 12, 25, 35, 42, 50, 60, 72, 86, 104, 127];
const HAMMER_NOISE = [0, 26, 38, 46, 53, 60, 68, 77, 89, 104, 127];
const STRING_RES = [0, 12, 25, 37, 50, 63, 75, 88, 101, 114, 127];
const RELEASE = [-8, -6, -4, -2, 0, 2, 4, 6, 8, 10]; // niveau 1…10

const enumOf = (pairs) => ({ kind: 'enum', options: pairs.map(([value, byte, label]) => ({ value, byte, label: label || value })) });
const level = (min, max, toByte, extra = {}) => ({ kind: 'level', min, max, toByte, ...extra });
const lin10 = (v) => Math.floor((v / 10) * 127);              // Off/0…10 -> 0…127
const lin1to10 = (v) => Math.floor(((v - 1) / 9) * 115) + 12;  // 1…10 -> 12…127
const table = (t) => (v) => t[v];

// Ordre = ordre du menu Virtual Technician du piano.
export const PARAMS = [
  { id: 'TouchCurve', label: 'Courbe de toucher', group: 'toucher', v1: 0x50, v2: 0x00,
    ...enumOf([['Light4', 0x00, 'Léger 4'], ['Light3', 0x04, 'Léger 3'], ['Light2', 0x06, 'Léger 2'], ['Light1', 0x08, 'Léger 1'],
      ['Normal', 0x01, 'Normal'], ['Heavy1', 0x09, 'Lourd 1'], ['Heavy2', 0x07, 'Lourd 2'], ['Heavy3', 0x05, 'Lourd 3'],
      ['Heavy4', 0x02, 'Lourd 4'], ['Off', 0x03, 'Constant']]),
    help: 'Force nécessaire pour obtenir un forte. Léger 4 est le plus léger, Lourd 4 le plus lourd ; Constant ignore la vélocité.' },
  { id: 'MinimumTouch', label: 'Toucher minimum', group: 'toucher', v1: 0x50, v2: 0x0A,
    ...level(1, 20, (v) => v), default: 1,
    help: 'Vélocité minimale pour produire un son. 1 = le moindre effleurement sonne (grand de concert) ; 20 = il faut appuyer franchement.' },
  { id: 'Voicing', label: 'Harmonisation', group: 'timbre', v1: 0x50, v2: 0x01,
    ...enumOf([['Normal', 0x00, 'Normal'], ['Mellow1', 0x01, 'Doux 1'], ['Mellow2', 0x02, 'Doux 2'], ['Dynamic', 0x03, 'Dynamique'],
      ['Bright1', 0x04, 'Brillant 1'], ['Bright2', 0x05, 'Brillant 2']]),
    help: 'Caractère des marteaux. Doux pour le répertoire romantique, Brillant pour les styles modernes, Dynamique passe de doux à brillant selon la force.' },
  { id: 'TopboardSimulation', label: 'Couvercle', group: 'timbre', v1: 0x50, v2: 0x08,
    ...enumOf([['Open3', 0x7F, 'Grand ouvert'], ['Open2', 0x03, 'Mi-ouvert'], ['Open1', 0x02, 'Entrouvert'],
      ['Closed2', 0x00, 'Fermé, devant ouvert'], ['Closed1', 0x01, 'Fermé']]),
    help: 'Position du couvercle du grand piano : ouvert, le son se projette ; fermé, il devient plus sombre et feutré.' },
  { id: 'DecayTime', label: 'Durée de résonance', group: 'timbre', v1: 0x50, v2: 0x09,
    ...level(1, 10, lin1to10), default: 5,
    help: 'Vitesse d’extinction des notes tenues : 1 rapide (petit piano), 10 lente (grand de concert).' },
  { id: 'DCAReleaseTime', label: 'Durée de relâchement', group: 'timbre', v1: 0x55, v2: 0x45,
    ...level(1, 10, (v) => RELEASE[v - 1] + 64), default: 5,
    help: 'Vitesse d’extinction après le relâchement de la touche : 1 rapide, 10 lente.' },
  { id: 'StretchTuning', label: 'Accord étiré', group: 'accord', v1: 0x50, v2: 0x0B,
    ...enumOf([['Off', 0x00, 'Désactivé'], ['Normal', 0x03, 'Normal'], ['Wide', 0x08, 'Large']]),
    help: 'Graves légèrement plus bas et aigus légèrement plus hauts, comme le fait un accordeur pour suivre les harmoniques du piano.' },
  { id: 'Temperament', label: 'Tempérament', group: 'accord', v1: 0x50, v2: 0x0D, kind: 'temperament',
    options: [['Equal', 0x00, 'Égal'], ['Pure Major', 0x01, 'Pur majeur'], ['Pure Minor', 0x02, 'Pur mineur'], ['Pythagorean', 0x03, 'Pythagoricien'],
      ['Meantone', 0x04, 'Mésotonique'], ['Werckmeister', 0x05, 'Werckmeister'], ['Kirnberger', 0x06, 'Kirnberger']]
      .map(([value, byte, label]) => ({ value, byte, label })),
    keys: ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'],
    keyLabels: ['Do', 'Do♯', 'Ré', 'Ré♯', 'Mi', 'Fa', 'Fa♯', 'Sol', 'Sol♯', 'La', 'La♯', 'Si'],
    help: 'Système d’accord. Égal pour tout jouer ; les tempéraments anciens (Werckmeister, Kirnberger…) colorent la musique baroque, à accorder sur la tonalité de la pièce.' },
  { id: 'KeyVolume', label: 'Volume par registre', group: 'accord', v1: 0x50, v2: 0x0F,
    ...enumOf([['Normal', 0x00, 'Équilibré'], ['High Damping', 0x01, 'Aigus atténués'], ['Low Damping', 0x02, 'Graves atténués'],
      ['High & Low Damping', 0x03, 'Graves et aigus atténués'], ['Center Damping', 0x04, 'Médium atténué']]),
    help: 'Atténue légèrement une zone du clavier.' },
  { id: 'DamperResonance', label: 'Résonance des étouffoirs', group: 'resonances', v1: 0x50, v2: 0x02,
    ...level(0, 10, lin10), default: 5, renderingHidden: true,
    help: 'Résonance sympathique de toutes les cordes quand la pédale forte est enfoncée.' },
  { id: 'StringResonance', label: 'Résonance des cordes', group: 'resonances', v1: 0x50, v2: 0x04,
    ...level(0, 10, table(STRING_RES)), default: 5, renderingHidden: true,
    help: 'Les cordes des notes tenues vibrent avec les harmoniques des autres notes jouées.' },
  { id: 'UndampedStringResonance', label: 'Résonance des cordes libres', group: 'resonances', v1: 0x50, v2: 0x15,
    ...level(0, 10, table(STRING_RES)), default: 5, renderingHidden: true,
    help: 'Les 18 notes les plus aiguës n’ont pas d’étouffoir et résonnent toujours avec le reste du clavier.' },
  { id: 'CabinetResonance', label: 'Résonance de la caisse', group: 'resonances', v1: 0x50, v2: 0x16,
    ...level(0, 10, lin10), default: 1, renderingHidden: true,
    help: 'Vibration du meuble, du cadre et de la ceinture : un son plus vivant, plus « boisé ».' },
  { id: 'DamperNoise', label: 'Bruit des étouffoirs', group: 'bruits', v1: 0x50, v2: 0x03,
    ...level(0, 10, table(NOISE)), default: 5,
    help: 'Bruit des étouffoirs qui quittent et retrouvent les cordes quand on actionne la pédale forte.' },
  { id: 'KeyOffEffect', label: 'Bruit de relâchement', group: 'bruits', v1: 0x50, v2: 0x05,
    ...level(0, 10, lin10), default: 5,
    help: 'Léger son de l’étouffoir qui coupe la corde quand on relâche vite une touche, surtout dans les graves.' },
  { id: 'FallbackNoise', label: 'Bruit de retour des touches', group: 'bruits', v1: 0x50, v2: 0x06,
    ...level(0, 10, table(NOISE)), default: 5,
    help: 'Bruit de la mécanique qui revient en place. À baisser pour les pièces très douces.' },
  { id: 'KeyAttackNoise', label: 'Bruit des marteaux', group: 'bruits', v1: 0x50, v2: 0x28,
    ...level(0, 10, table(HAMMER_NOISE)), default: 5,
    help: 'Choc des marteaux sur les cordes et des touches sur le clavier : une attaque plus ou moins marquée.' },
  { id: 'HammerDelay', label: 'Retard des marteaux', group: 'bruits', v1: 0x50, v2: 0x07,
    ...level(0, 10, lin10), default: 0,
    help: 'Petit délai entre la touche et le son en pianissimo, comme une mécanique un peu usée. Off = grand de concert bien réglé.' },
  { id: 'HalfPedalAdjust', label: 'Point de demi-pédale', group: 'pedales', v1: 0x50, v2: 0x11,
    ...level(1, 10, lin1to10), default: 5,
    help: 'Moment où la pédale forte commence à agir : 1 très tôt, 7 très tard. 8 à 10 servent à utiliser la pédale comme contrôleur MIDI.' },
  { id: 'SoftPedalDepth', label: 'Effet de la pédale douce', group: 'pedales', v1: 0x50, v2: 0x12,
    ...level(1, 10, lin1to10), default: 5,
    help: 'Intensité de l’una corda : 1 effet léger, 10 effet marqué.' },
  { id: 'RenderingCharacter', label: 'Caractère du rendu', group: 'rendering', v1: 0x50, v2: 0x26, renderingOnly: true,
    ...enumOf([['Classic', 0x00, 'Classique'], ['Classic2', 0x0A, 'Classique 2'], ['Romantic', 0x01, 'Romantique'], ['Full', 0x02, 'Ample'],
      ['Jazz', 0x03, 'Jazz'], ['Brilliant', 0x04, 'Brillant'], ['Rich', 0x05, 'Riche'], ['Ballad', 0x06, 'Ballade'],
      ['Vintage', 0x08, 'Vintage'], ['Boogie', 0x09, 'Boogie']]),
    help: 'Uniquement pour SK-EX Rendering : caractère global du moteur de modélisation.' },
  { id: 'ResonanceDepth', label: 'Profondeur de résonance', group: 'rendering', v1: 0x50, v2: 0x2A, renderingOnly: true,
    ...level(1, 10, lin1to10), default: 5,
    help: 'Uniquement pour SK-EX Rendering : quantité globale de résonance.' },
  // Réglages du piano entier (partie System). Un preset ne les envoie que s'il les mentionne dans "system".
  { id: 'WallEQ', label: 'Position contre un mur', group: 'piece', system: true, v1: 0x51, v2: 0x0F,
    ...enumOf([['Off', 0x00, 'Loin d’un mur'], ['Wall1', 0x01, 'Mur lourd'], ['Wall2', 0x02, 'Mur léger']]),
    help: 'Adapte les haut-parleurs à l’emplacement du piano : loin d’un mur, dos à un mur lourd (brique, béton) ou léger (placo).' },
  { id: 'ToneControl', label: 'Égaliseur', group: 'piece', system: true, v1: 0x51, v2: 0x10,
    ...enumOf([['Flat', 0x00, 'Neutre'], ['Brilliance', 0x01, 'Brillance réglable'], ['Bass Boost', 0x02, 'Graves renforcés'], ['Bass Cut', 0x03, 'Graves réduits'],
      ['Mid Boost', 0x04, 'Médiums renforcés'], ['Loudness', 0x05, 'Loudness'], ['Bright', 0x06, 'Brillant'], ['Mellow', 0x07, 'Doux']]),
    help: 'Couleur générale du son. Loudness renforce graves et aigus à faible volume.' },
  { id: 'Brilliance', label: 'Brillance', group: 'piece', system: true, v1: 0x50, v2: 0x14,
    ...level(-10, 10, (v) => v + 64), default: 0, showIf: { ToneControl: 'Brilliance' },
    help: 'Avec l’égaliseur sur « Brillance réglable » : de -10 (plus sombre) à +10 (plus brillant).' },
  { id: 'EqualizeMasterVolume', label: 'Équilibre à faible volume', group: 'piece', system: true, v1: 0x51, v2: 0x31,
    ...enumOf([['Off', 0x00, 'Off'], ['Type 1', 0x01, '1'], ['Type 2', 0x02, '2'], ['Type 3', 0x03, '3'], ['Type 4', 0x04, '4'], ['Type 5', 0x05, '5']]),
    help: 'Réduit l’écart entre pianissimo et fortissimo pour que les notes douces restent audibles quand on joue à faible volume.' },
  { id: 'SpeakerVolume', label: 'Volume des haut-parleurs', group: 'piece', system: true, v1: 0x51, v2: 0x0B,
    ...enumOf([['Normal', 0x01, 'Normal'], ['Low', 0x00, 'Réduit']]),
    help: 'Réduit le volume maximal des haut-parleurs, comme un limiteur. N’agit pas sur le casque.' },
  { id: 'SHSMode', label: 'Son spatial au casque', group: 'casque', system: true, v1: 0x51, v2: 0x08,
    ...enumOf([['Off', 0x00, 'Off'], ['Forward', 0x01, 'Devant'], ['Normal', 0x02, 'Naturel'], ['Wide', 0x03, 'Large']]),
    help: 'Place le son dans l’espace au casque et réduit la fatigue d’écoute.' },
  { id: 'PhonesType', label: 'Type de casque', group: 'casque', system: true, v1: 0x51, v2: 0x09,
    ...enumOf([['Normal', 0x00, 'Sans optimisation'], ['Open', 0x01, 'Ouvert'], ['Semi-open', 0x02, 'Semi-ouvert'], ['Closed', 0x03, 'Fermé'],
      ['Inner-Ear', 0x04, 'Écouteurs'], ['Canal', 0x05, 'Intra-auriculaires']]),
    help: 'Optimise le son pour le casque ou les écouteurs utilisés.' },
  { id: 'PhonesVolume', label: 'Volume maximal du casque', group: 'casque', system: true, v1: 0x51, v2: 0x0A,
    ...enumOf([['Normal', 0x01, 'Normal'], ['High', 0x02, 'Élevé']]),
    help: 'Élevé pour les casques à forte impédance. Normal protège l’audition.' },
];

// Réglage d'usine du Virtual Technician (preset Kawai « Default » ; identique à data/kawai-vt-presets.json).
export const FACTORY_VT = {
  TouchCurve: 'Normal', MinimumTouch: 1, Voicing: 'Normal', TopboardSimulation: 'Open3', DecayTime: 5, DCAReleaseTime: 5,
  StretchTuning: 'Normal', Temperament: { type: 'Equal', key: 'C' }, KeyVolume: 'Normal',
  DamperResonance: 5, StringResonance: 5, UndampedStringResonance: 5, CabinetResonance: 1,
  DamperNoise: 5, KeyOffEffect: 5, FallbackNoise: 5, KeyAttackNoise: 5, HammerDelay: 0,
  HalfPedalAdjust: 5, SoftPedalDepth: 5, RenderingCharacter: 'Classic', ResonanceDepth: 5,
};

// Preset complet : tous les paramètres qui s'appliquent au son choisi, les absents à leur valeur d'usine.
export function completePreset(preset) {
  const rendering = isRendering(preset.sound);
  const vt = {};
  for (const p of PARAMS) {
    if (p.system || (p.renderingOnly && !rendering) || (p.renderingHidden && rendering)) continue;
    vt[p.id] = preset.vt?.[p.id] ?? structuredClone(FACTORY_VT[p.id]);
  }
  const out = { ...preset, vt };
  if (!out.reverb && preset.sound) {
    const s = soundByName(preset.sound);
    if (s) out.reverb = { on: true, type: REVERB_TYPES[s.reverb.type].value, depth: s.reverb.depth };
  }
  return out;
}

export const GROUPS = [
  { id: 'toucher', label: 'Toucher' },
  { id: 'timbre', label: 'Timbre' },
  { id: 'resonances', label: 'Résonances' },
  { id: 'bruits', label: 'Bruits de mécanique' },
  { id: 'accord', label: 'Accord' },
  { id: 'pedales', label: 'Pédales' },
  { id: 'rendering', label: 'SK-EX Rendering' },
  { id: 'piece', label: 'Pièce et haut-parleurs' },
  { id: 'casque', label: 'Casque' },
];

// Sons de piano du CA99, dans l'ordre du piano (Program Number 1 à 17).
export const SOUNDS = [
  ['SK-EX Rendering', 95, 112, 0, 2, 38, 40], ['SK-EX Concert', 121, 0, 0, 2, 38, 40], ['SK-EX Jazz Clean', 121, 1, 0, 1, 50, 32],
  ['SK-EX Warm', 121, 2, 0, 4, 38, 32], ['EX Concert', 95, 27, 0, 2, 38, 40], ['EX Warm', 95, 29, 0, 2, 38, 40],
  ['EX Standard', 95, 16, 0, 0, 38, 28], ['EX Pop Grand', 95, 28, 0, 0, 38, 28], ['EX Pop Piano', 95, 10, 1, 2, 38, 40],
  ['EX New Age', 95, 17, 0, 3, 38, 44], ['EX Modern', 121, 0, 1, 1, 50, 32], ['SK-5 Classical', 95, 30, 0, 2, 38, 40],
  ['SK-5 Jazz Old School', 95, 32, 0, 1, 50, 32], ['SK-5 Pop', 95, 31, 0, 2, 38, 40], ['Upright Classical', 95, 25, 0, 0, 38, 37],
  ['Upright Boogie', 95, 33, 0, 1, 50, 32], ['Upright Honky Tonk', 121, 0, 3, 1, 50, 32],
].map(([name, msb, lsb, pc, reverbType, reverbDepth, reverbTime]) => ({ name, msb, lsb, pc, reverb: { type: reverbType, depth: reverbDepth, time: reverbTime } }));

export const REVERB_TYPES = [['Room', 'Pièce'], ['Lounge', 'Salon'], ['Small Hall', 'Petite salle'], ['Concert Hall', 'Salle de concert'],
  ['Live Hall', 'Salle vivante'], ['Cathedral', 'Cathédrale']].map(([value, label], byte) => ({ value, label, byte }));

const msg = (v1, v2, data, part = MAIN1) => [0xF0, 0x40, 0x7F, 0x10, 0x08, 0x02, v1, v2, part, ...data, 0xF7];
export const paramById = (id) => PARAMS.find((p) => p.id === id);
export const soundByName = (name) => SOUNDS.find((s) => s.name.toLowerCase() === String(name).toLowerCase());
export const isRendering = (soundName) => /rendering/i.test(soundName || '');

// Valeur d'un paramètre -> message SysEx. Les niveaux acceptent 'Off' pour 0.
export function paramMessage(id, value) {
  const p = paramById(id);
  if (!p) throw new Error(`paramètre inconnu : ${id}`);
  if (p.kind === 'enum') {
    const o = p.options.find((o) => o.value === value);
    if (!o) throw new Error(`${id} : valeur « ${value} » invalide (attendu : ${p.options.map((o) => o.value).join(', ')})`);
    return msg(p.v1, p.v2, [o.byte], p.system ? SYSTEM : MAIN1);
  }
  if (p.kind === 'temperament') {
    const v = typeof value === 'string' ? { type: value, key: 'C' } : value || {};
    const o = p.options.find((o) => o.value === v.type);
    const k = p.keys.indexOf(v.key || 'C');
    if (!o) throw new Error(`Temperament : type « ${v.type} » invalide (attendu : ${p.options.map((o) => o.value).join(', ')})`);
    if (k < 0) throw new Error(`Temperament : tonalité « ${v.key} » invalide (attendu : ${p.keys.join(', ')})`);
    return msg(p.v1, p.v2, [o.byte, k]);
  }
  const n = value === 'Off' ? 0 : value;
  if (!Number.isInteger(n) || n < p.min || n > p.max) throw new Error(`${id} : ${value} hors plage (${p.min === 0 ? 'Off ou 0' : p.min}…${p.max})`);
  return msg(p.v1, p.v2, [p.toByte(n)], p.system ? SYSTEM : MAIN1);
}

export function soundMessage(name) {
  const s = soundByName(name);
  if (!s) throw new Error(`son inconnu : ${name} (attendu : ${SOUNDS.map((s) => s.name).join(', ')})`);
  return msg(0x55, 0x00, [s.msb, s.lsb, s.pc]);
}

export function reverbMessages({ on, type, depth, time } = {}) {
  const out = [];
  if (on !== undefined) out.push(msg(0x55, 0x07, [on ? 1 : 0]));
  if (type !== undefined) {
    const t = REVERB_TYPES.find((t) => t.value === type);
    if (!t) throw new Error(`réverbération : type « ${type} » invalide (attendu : ${REVERB_TYPES.map((t) => t.value).join(', ')})`);
    out.push(msg(0x55, 0x08, [t.byte]));
  }
  if (depth !== undefined) {
    if (!Number.isInteger(depth) || depth < 0 || depth > 127) throw new Error('réverbération : depth doit être un entier de 0 à 127');
    out.push(msg(0x55, 0x03, [depth]));
  }
  if (time !== undefined) {
    if (!Number.isInteger(time) || time < 0 || time > 127) throw new Error('réverbération : time doit être un entier de 0 à 127');
    out.push(msg(0x55, 0x09, [time]));
  }
  return out;
}

// Vérifie un preset et renvoie la liste des problèmes (vide si valide).
export function validatePreset(preset) {
  const errors = [];
  if (!preset || preset.format !== PRESET_FORMAT) errors.push(`format attendu : "${PRESET_FORMAT}"`);
  if (!preset?.name) errors.push('name manquant');
  try { if (preset?.sound) soundMessage(preset.sound); } catch (e) { errors.push(e.message); }
  for (const [id, v] of Object.entries(preset?.vt || {})) {
    if (paramById(id)?.system) { errors.push(`${id} est un réglage du piano entier : le mettre dans "system"`); continue; }
    try { paramMessage(id, v); } catch (e) { errors.push(e.message); }
  }
  for (const [id, v] of Object.entries(preset?.system || {})) {
    const p = paramById(id);
    if (!p || !p.system) { errors.push(`${id} n'est pas un réglage du piano entier (attendu dans "system" : ${PARAMS.filter((p) => p.system).map((p) => p.id).join(', ')})`); continue; }
    try { paramMessage(id, v); } catch (e) { errors.push(e.message); }
  }
  try { if (preset?.reverb) reverbMessages(preset.reverb); } catch (e) { errors.push(e.message); }
  if (preset?.sound && preset?.vt) {
    const rendering = isRendering(preset.sound);
    for (const id of Object.keys(preset.vt)) {
      const p = paramById(id);
      if (p?.renderingOnly && !rendering) errors.push(`${id} ne s'applique qu'au son SK-EX Rendering`);
      if (p?.renderingHidden && rendering) errors.push(`${id} n'existe pas sur SK-EX Rendering`);
    }
  }
  return errors;
}

// Preset -> suite complète de messages : SYNC, son, réglages, réverbération, ASYNC.
export function presetMessages(preset, { sync = true, release = true } = {}) {
  const errors = validatePreset(preset);
  if (errors.length) throw new Error(errors.join(' ; '));
  const out = [];
  if (sync) out.push(SYNC);
  if (preset.sound) out.push(soundMessage(preset.sound));
  for (const p of PARAMS) if (preset.vt && p.id in preset.vt) out.push(paramMessage(p.id, preset.vt[p.id]));
  if (preset.reverb) out.push(...reverbMessages(preset.reverb));
  for (const p of PARAMS) if (preset.system && p.id in preset.system) out.push(paramMessage(p.id, preset.system[p.id]));
  if (release) out.push(ASYNC);
  return out;
}

// Lecture de tous les réglages (requête « AllParameter » de l'application Kawai).
// Le piano répond par un message fn 10 par réglage, dont il faut accuser réception, puis par un fn 03.
export const REQUEST_ALL = [0xF0, 0x40, 0x7F, 0x02, 0x08, 0x02, 0x5F, 0x7F, 0x7F, 0xF7];
export const ackTo = (d) => [0xF0, 0x40, d[2], 0x07, 0x08, 0x02, d[6], d[7], d[8], 0xF7];

// Message fn 10 venant du piano -> { kind: 'sound'|'reverb'|'param', ... } ou null si inconnu.
export function decodeParam(d) {
  const v1 = d[6], v2 = d[7], part = d[8], data = d.slice(9, -1);
  // Le piano envoie aussi les parties Layer (08), Lower (09), quatre mains (0A, 0B), Global (0F) et MIDI (3x) :
  // on ne retient que Main1 (00) et System (7F).
  if (part !== MAIN1 && part !== SYSTEM) return null;
  if (part === SYSTEM && v1 === 0x55) return null;
  if (v1 === 0x55 && v2 === 0x00 && data.length >= 3) {
    const s = SOUNDS.find((s) => s.msb === data[0] && s.lsb === data[1] && s.pc === data[2]);
    return s ? { kind: 'sound', value: s.name } : { kind: 'sound', value: null, raw: data };
  }
  if (v1 === 0x55 && v2 === 0x07) return { kind: 'reverb', key: 'on', value: data[0] !== 0 };
  if (v1 === 0x55 && v2 === 0x08) return { kind: 'reverb', key: 'type', value: REVERB_TYPES.find((t) => t.byte === data[0])?.value };
  if (v1 === 0x55 && v2 === 0x03) return { kind: 'reverb', key: 'depth', value: data[0] };
  if (v1 === 0x55 && v2 === 0x09) return { kind: 'reverb', key: 'time', value: data[0] };
  const p = PARAMS.find((p) => p.v1 === v1 && p.v2 === v2 && !!p.system === (part === SYSTEM));
  if (!p || !data.length) return null;
  if (p.kind === 'enum') {
    const o = p.options.find((o) => o.byte === data[0]);
    return o ? { kind: 'param', id: p.id, system: !!p.system, value: o.value } : null;
  }
  if (p.kind === 'temperament') {
    const o = p.options.find((o) => o.byte === data[0]);
    return o ? { kind: 'param', id: p.id, value: { type: o.value, key: p.keys[data[1]] || 'C' } } : null;
  }
  let best = p.min, err = Infinity;
  for (let n = p.min; n <= p.max; n++) { const e = Math.abs(p.toByte(n) - data[0]); if (e < err) { err = e; best = n; } }
  return { kind: 'param', id: p.id, system: !!p.system, value: best };
}

// Messages reçus du piano.
export function parseIncoming(d) {
  if (d[0] !== 0xF0 || d[1] !== 0x40) return null;
  if (d[3] === 0x10) return { type: 'param', ...(decodeParam(d) || { kind: 'unknown' }) };
  if (d[3] === 0x03) return { type: 'end', v1: d[6], v2: d[7] };
  if (d[3] === 0x07 && d[4] === 0x04 && d[5] === 0x1E) {
    const p = PARAMS.find((p) => p.v1 === d[6] && p.v2 === d[7]);
    return { type: 'ack', v1: d[6], v2: d[7], param: p?.id || (d[6] === 0x55 && d[7] === 0x00 ? 'Sound' : null) };
  }
  if (d[3] === 0x7E && d[4] === 0x04 && d[5] === 0x1E) {
    if (d[6] === 0x01) return { type: d[7] === 0x01 ? 'sync' : 'async' };
    if (d[6] === 0x02) return { type: 'mode', value: d[8] };
  }
  return { type: 'other' };
}

export const hex = (a) => a.map((b) => b.toString(16).padStart(2, '0').toUpperCase()).join(' ');
