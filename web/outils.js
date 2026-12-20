// Petits outils partagés par les modules de la page.
export const $ = (id) => document.getElementById(id);
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const STATIQUE = !!document.querySelector('meta[name=kawai-statique]');
export const tele = (o) => STATIQUE ? undefined : fetch('log', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ app: 'reglage', ...o }), keepalive: true }).catch(() => {});
