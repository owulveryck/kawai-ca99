// L'état du réglage affiché (son, Virtual Technician, réglages du piano entier, réverbération),
// et la lecture de ses valeurs : libellés, écart au réglage d'usine. Ce module ne dessine rien et n'envoie rien.
import * as K from './kawai-ca99.js';

export const CURVES = await fetch('data/touch-curves.json').then((r) => r.json());
export const state = { sound: 'SK-EX Concert', vt: {}, system: {}, reverb: { on: true, type: 'Small Hall', depth: 38 } };
export const store = (p) => (p.system ? state.system : state.vt);

export function levelLabel(p, v) { return p.min === 0 && v === 0 ? 'Off' : String(v); }
export function pct(p, v) { return ((v - p.min) / (p.max - p.min)) * 100 + '%'; }
export const usineDe = (id) => K.FACTORY_VT[id];
export function valeurLabel(p, v) {
  if (p.kind === 'level') return levelLabel(p, v);
  if (p.kind === 'temperament') { const o = p.options.find((o) => o.value === v?.type); return o ? o.label + (v.type === 'Equal' ? '' : ' en ' + p.keyLabels[p.keys.indexOf(v.key)]) : ''; }
  return p.options.find((o) => o.value === v)?.label ?? '';
}
export function ecart(p) {
  if (p.system || !(p.id in K.FACTORY_VT)) return false;
  return JSON.stringify(state.vt[p.id]) !== JSON.stringify(usineDe(p.id));
}
export const vt = (id) => state.vt[id] ?? usineDe(id);
export function defaultsVt() { return structuredClone(K.FACTORY_VT); }
