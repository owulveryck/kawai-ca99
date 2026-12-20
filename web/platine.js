// Platine : enregistre ce qui est joué sur le piano, garde les prises, et les fait rejouer par le piano.
// Composant autonome, monté par web/index.html : il construit sa barre, son tiroir et son style.
//
// Une prise est un fichier MIDI standard (midi-fichier.js), stocké tel qu'il sera exporté, dans
// IndexedDB (le navigateur). Avec server.js, chaque prise enregistrée est aussi écrite dans
// enregistrements/<date>.mid, pour la retravailler hors de la page (lissage, partition).
// Un .mid venu d'ailleurs s'importe de la même façon, et le piano le joue.
import { ecrireSmf, lireSmf, notesDe } from './midi-fichier.js';
import { lisser } from './lissage.js';
import { versLilypond, orthographe } from './lilypond.js';
import { versMei } from './mei.js';
// Verovio (WebAssembly, ~8 Mo) n'est chargé qu'à la première partition ; tools/verovio.mjs le récupère.
export const VEROVIO = '6.5.0';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const slugify = (t) => String(t).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60) || 'prise';
const mmss = (ms) => { const s = Math.max(0, Math.floor(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
const ico = (d, extra = '') => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" ${extra}>${d}</svg>`;
const ICONES = {
  jouer: ico('<path d="M7 4.5v15l12.5-7.5z" fill="currentColor" stroke="none"/>'),
  stop: ico('<rect x="6" y="6" width="12" height="12" rx="2" fill="currentColor" stroke="none"/>'),
  liste: ico('<path d="M9 6h11M9 12h11M9 18h11"/><circle cx="4.5" cy="6" r="1" fill="currentColor"/><circle cx="4.5" cy="12" r="1" fill="currentColor"/><circle cx="4.5" cy="18" r="1" fill="currentColor"/>'),
  telecharger: ico('<path d="M12 4v11M7 10l5 5 5-5M5 20h14"/>'),
  imprimer: ico('<path d="M7 9V4h10v5M7 17H4v-7h16v7h-3M7 14h10v6H7z"/>'),
  renommer: ico('<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="M13.5 6.5l4 4"/>'),
  supprimer: ico('<path d="M5 7h14M10 7V4.5h4V7M7 7l1 13h8l1-13"/>'),
  ouvrir: ico('<path d="M4 19V5h6l2 2h8v12z"/>'),
  partition: ico('<path d="M3 6h18M3 10h18M3 14h18M3 18h18" opacity=".45"/><path d="M15 17V5l5 1.5"/><ellipse cx="12.5" cy="17" rx="2.6" ry="2" fill="currentColor"/>'),
};

const CSS = `
.platine{position:fixed;left:0;right:0;bottom:0;z-index:30;pointer-events:none}
.pl-barre{pointer-events:auto;display:flex;align-items:center;gap:10px 14px;padding:10px clamp(12px,3vw,40px);background:rgba(255,255,255,.94);backdrop-filter:blur(10px);border-top:1px solid var(--trait);box-shadow:0 -10px 28px -18px rgba(32,36,42,.3)}
.pl-rec{display:inline-flex;align-items:center;gap:10px;min-height:44px;padding:0 18px 0 15px;border-radius:999px;border:1px solid var(--trait);background:var(--blanc);font-weight:600;font-size:15px;cursor:pointer;flex:none;transition:background .2s,border-color .2s,color .2s,box-shadow .2s}
.pl-rec:hover{border-color:#AEB7C0}
.pl-pastille{width:14px;height:14px;border-radius:50%;background:var(--feutre);flex:none;transition:border-radius .2s,width .2s,height .2s,background .2s}
.pl-rec[data-etat=attente]{border-color:var(--feutre);color:var(--feutre)}
.pl-rec[data-etat=attente] .pl-pastille{animation:pl-clign 1.1s ease-in-out infinite}
.pl-rec[data-etat=enregistre]{background:var(--feutre);border-color:var(--feutre);color:#fff;box-shadow:0 0 0 4px rgba(168,36,58,.14)}
.pl-rec[data-etat=enregistre] .pl-pastille{background:#fff;border-radius:3px;width:12px;height:12px}
.pl-rec:disabled,.pl-rond:disabled{opacity:.45;cursor:not-allowed}
@keyframes pl-clign{50%{opacity:.25}}
.pl-rond{width:44px;height:44px;border-radius:50%;border:1px solid var(--trait);background:var(--blanc);display:inline-flex;align-items:center;justify-content:center;cursor:pointer;flex:none;color:var(--ebene)}
.pl-rond:hover:not(:disabled){border-color:#AEB7C0}
.pl-rond svg{width:18px;height:18px}
.pl-rond[data-etat=lecture]{background:var(--ebene);border-color:var(--ebene);color:#fff}
.pl-temps{font-weight:600;font-size:17px;min-width:4.6ch;text-align:right;flex:none;color:var(--ebene)}
.pl-temps small{font-weight:400;font-size:14px;color:var(--gris)}
.pl-piste{flex:1 1 200px;position:relative;height:44px;border-radius:10px;background:var(--papier);box-shadow:inset 0 0 0 1px #E1E6EA;overflow:hidden}
.pl-piste canvas{position:absolute;inset:0;width:100%;height:100%;display:block}
.pl-titre{position:absolute;left:8px;top:50%;transform:translateY(-50%);max-width:calc(100% - 16px);padding:2px 8px;border-radius:6px;background:rgba(246,248,249,.88);font:italic 400 15px/1.2 var(--texte);color:var(--gris);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;pointer-events:none}
.pl-titre:empty{display:none}
.pl-ouvrir{display:inline-flex;align-items:center;gap:8px;min-height:44px;padding:0 14px;border-radius:10px;border:1px solid var(--trait);background:var(--blanc);font-weight:600;font-size:15px;cursor:pointer;flex:none}
.pl-ouvrir:hover{border-color:#AEB7C0}
.pl-ouvrir svg{width:18px;height:18px}
.pl-ouvrir[aria-expanded=true]{background:var(--ebene);border-color:var(--ebene);color:#fff}
.pl-nb{min-width:22px;height:22px;padding:0 7px;border-radius:11px;background:var(--fiche);color:var(--ebene);font-size:12.5px;line-height:22px;text-align:center}
.pl-ouvrir[aria-expanded=true] .pl-nb{background:rgba(255,255,255,.18);color:#fff}
.pl-tiroir{pointer-events:auto;position:absolute;right:clamp(12px,3vw,40px);bottom:calc(100% + 10px);width:min(480px,calc(100vw - 24px));max-height:min(62vh,560px);display:flex;flex-direction:column;background:var(--blanc);border:1px solid var(--trait);border-radius:16px;box-shadow:0 24px 56px -16px rgba(32,36,42,.38)}
.pl-tiroir header{padding:16px 18px 10px;border-bottom:1px solid var(--trait)}
.pl-tiroir h2{font-size:18px;margin:0}
.pl-tiroir header p{font:italic 400 14.5px/1.45 var(--texte);color:var(--gris);margin:2px 0 0}
.pl-liste{list-style:none;margin:0;padding:6px;overflow:auto;flex:1}
.pl-vide{font:italic 15px/1.5 var(--texte);color:var(--gris);padding:14px 12px}
.pl-prise{display:flex;align-items:center;gap:4px;border-radius:10px;padding:2px 4px 2px 0}
.pl-prise:hover{background:var(--papier)}
.pl-prise[aria-current=true]{background:var(--papier);box-shadow:inset 3px 0 0 var(--feutre)}
.pl-choisir{flex:1;text-align:left;border:0;background:none;padding:8px 10px 8px 12px;border-radius:10px;cursor:pointer;overflow:hidden}
div.pl-choisir{cursor:default}
.pl-choisir b{display:block;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.pl-choisir span{display:block;font:400 13.5px/1.35 var(--texte);color:var(--gris)}
.pl-choisir input{width:100%;min-height:34px;padding:4px 8px;border-radius:8px;border:1px solid var(--ebene);font-weight:600}
.pl-act{width:36px;height:36px;border-radius:8px;border:0;background:none;color:var(--gris);display:inline-flex;align-items:center;justify-content:center;cursor:pointer;flex:none}
.pl-act:hover{background:var(--blanc);color:var(--ebene);box-shadow:0 1px 3px rgba(32,36,42,.12)}
.pl-act[data-act=supprimer]:hover{color:var(--feutre)}
.pl-act svg{width:17px;height:17px}
.pl-tiroir footer{display:flex;flex-wrap:wrap;align-items:center;gap:8px 12px;padding:12px 18px 16px;border-top:1px solid var(--trait)}
.pl-tiroir footer p{flex:1 1 200px;font:400 13.5px/1.4 var(--texte);color:var(--gris);margin:0}
.pl-partition{width:min(1040px,calc(100vw - 24px));height:calc(100vh - 32px);max-height:none;padding:0;border:0;border-radius:18px;background:var(--fiche);color:var(--ebene);box-shadow:0 30px 80px -20px rgba(0,0,0,.5)}
.pl-partition[open]{display:flex;flex-direction:column}
.pl-partition [hidden]{display:none!important}
.pl-partition::backdrop{background:rgba(20,24,28,.5)}
.pl-partition header{display:flex;align-items:flex-start;gap:16px;padding:18px 22px 12px}
.pl-partition header div{flex:1}
.pl-partition h2{font-size:21px;margin:0;letter-spacing:-.01em}
.pl-partition header p{font:italic 400 15px/1.4 var(--texte);color:var(--gris);margin:2px 0 0}
.pl-fermer{width:40px;height:40px;border-radius:10px;border:1px solid var(--trait);background:var(--blanc);font-size:22px;line-height:1;cursor:pointer;flex:none}
.pl-options{display:flex;flex-wrap:wrap;align-items:flex-end;gap:12px 16px;padding:0 22px 14px;border-bottom:1px solid var(--trait)}
.pl-options label{display:grid;gap:4px;font-size:13.5px;font-weight:600;color:var(--gris)}
.pl-options input[type=text],.pl-options select{min-height:40px;padding:0 10px;border-radius:10px;border:1px solid var(--trait);background:var(--blanc);font-size:15px;font-weight:400;color:var(--ebene)}
.pl-options input[type=text]{width:10.5em}
.pl-options .case{display:flex;align-items:center;gap:8px;min-height:40px;font-weight:400;color:var(--ebene);font-size:15px}
.pl-options .case input{width:18px;height:18px;accent-color:var(--ebene)}
.pl-options .pousse{margin-left:auto;display:flex;gap:8px;flex-wrap:wrap}
.pl-resume{margin:0;padding:12px 22px;font:400 15px/1.5 var(--texte);color:var(--ebene)}
.pl-resume b{font:600 15px var(--ui)}
.pl-pages{flex:1;overflow:auto;padding:4px 22px 22px;display:grid;gap:16px;justify-items:center}
.pl-pages img{width:min(100%,820px);height:auto;background:#fff;border-radius:6px;box-shadow:var(--ombre)}
.pl-pages .pl-vide{max-width:60ch;text-align:center;align-self:center}
@media(max-width:720px){
  .pl-barre{flex-wrap:wrap}
  .pl-piste{order:5;flex-basis:100%;height:36px}
  .pl-ouvrir{margin-left:auto}
  .pl-ouvrir .pl-lbl{display:none}
}
`;

// ---------- Stockage : IndexedDB ----------
const BASE = 'kawai-ca99', TABLE = 'enregistrements';
let base;
function ouvrirBase() {
  base ||= new Promise((ok, ko) => {
    const r = indexedDB.open(BASE, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(TABLE, { keyPath: 'id' });
    r.onsuccess = () => ok(r.result);
    r.onerror = () => ko(r.error);
  });
  return base;
}
async function table(mode, f) {
  const db = await ouvrirBase();
  return new Promise((ok, ko) => {
    const t = db.transaction(TABLE, mode), req = f(t.objectStore(TABLE));
    t.oncomplete = () => ok(req?.result);
    t.onerror = () => ko(t.error);
  });
}

export function creerPlatine({ connecter, sortie, status, tele = () => {}, serveur = false }) {
  const style = document.createElement('style');
  style.textContent = CSS;
  document.head.append(style);

  const racine = document.createElement('section');
  racine.className = 'platine';
  racine.setAttribute('aria-label', 'Enregistreur');
  racine.innerHTML = `
    <div class="pl-tiroir" id="plTiroir" hidden role="dialog" aria-labelledby="plTitreTiroir">
      <header><h2 id="plTitreTiroir">Enregistrements</h2><p>Vos prises, gardées dans ce navigateur au format MIDI. Le piano peut les rejouer.</p></header>
      <ul class="pl-liste" id="plListe"></ul>
      <footer>
        <button class="btn" type="button" id="plImporter">${ICONES.ouvrir}Ouvrir un fichier MIDI…</button>
        <p>Un .mid venu d’ailleurs se joue aussi sur le piano.</p>
        <input type="file" id="plFichier" accept=".mid,.midi,audio/midi,audio/x-midi" hidden>
      </footer>
    </div>
    <div class="pl-barre">
      <button class="pl-rec" id="plRec" type="button" data-etat="repos"><span class="pl-pastille" aria-hidden="true"></span><span class="pl-lbl">Enregistrer</span></button>
      <button class="pl-rond" id="plJouer" type="button" title="Faire jouer la prise par le piano">${ICONES.jouer}<span class="sr">Écouter sur le piano</span></button>
      <span class="pl-temps" id="plTemps" aria-hidden="true">0:00</span>
      <div class="pl-piste"><canvas id="plRoll" aria-hidden="true"></canvas><span class="pl-titre" id="plTitre"></span></div>
      <button class="pl-ouvrir" id="plOuvrir" type="button" aria-expanded="false" aria-controls="plTiroir" title="Vos enregistrements">${ICONES.liste}<span class="pl-lbl">Enregistrements</span><span class="pl-nb" id="plNb">0</span></button>
    </div>`;
  document.body.append(racine);
  const $ = (id) => racine.querySelector('#' + id);

  // La page garde la place de la barre (contenu, notifications, colonne des presets).
  new ResizeObserver(() => document.documentElement.style.setProperty('--platine-h', racine.querySelector('.pl-barre').offsetHeight + 'px')).observe(racine.querySelector('.pl-barre'));

  // ---------- État ----------
  let etat = 'repos';        // repos | attente | enregistre | lecture
  let prises = [];           // métadonnées, plus récentes d'abord ; le fichier est dans .smf
  let choisie = null;        // id de la prise sélectionnée
  const analyses = new Map(); // id -> { notes, pedale, duree }, pour l'aperçu

  // ---------- Enregistrement ----------
  // Le chrono démarre à la première note : le silence avant n'est pas gardé. Les pédales enfoncées
  // et le son choisi avant cette note sont repris au temps zéro.
  let t0 = 0, evs = [], avant = new Map(), ouvertes = new Map(), ccEtat = new Map(), vivantes = [];
  function recevoir(ev) {
    if (etat !== 'attente' && etat !== 'enregistre') return;
    const d = Array.from(ev.data), s = d[0], type = s & 0xF0, canal = s & 0x0F;
    if (s >= 0xF0) return; // SysEx (réglages), horloge, active sensing
    const quand = ev.timeStamp || performance.now();
    const noteOn = type === 0x90 && d[2] > 0;
    if (etat === 'attente') {
      if (!noteOn) { if (type === 0xB0 || type === 0xC0) avant.set(type === 0xB0 ? `${canal}:${d[1]}` : `pc${canal}`, d); return; }
      t0 = quand;
      evs = [...avant.values()].filter((x) => !((x[0] & 0xF0) === 0xB0 && x[2] === 0)).map((data) => ({ t: 0, data }));
      for (const x of evs) if ((x.data[0] & 0xF0) === 0xB0) ccEtat.set(`${x.data[0] & 0x0F}:${x.data[1]}`, x.data[2]);
      etat = 'enregistre'; majBoutons();
    }
    const t = Math.max(0, quand - t0);
    evs.push({ t, data: d });
    const cle = canal * 128 + d[1];
    if (noteOn) {
      const n = { note: d[1], canal, velocite: d[2], debut: t, fin: null };
      ouvertes.set(cle, n); vivantes.push(n);
    } else if (type === 0x80 || type === 0x90) {
      const n = ouvertes.get(cle); if (n) { n.fin = t; ouvertes.delete(cle); }
    } else if (type === 0xB0) ccEtat.set(`${canal}:${d[1]}`, d[2]);
  }

  async function demarrer() {
    if (etat === 'lecture') arreterLecture();
    if (!(await connecter())) return;
    t0 = 0; evs = []; avant = new Map(); ouvertes = new Map(); ccEtat = new Map(); vivantes = [];
    etat = 'attente'; majBoutons(); animer();
    status('Prêt : l’enregistrement commence à la première note jouée.');
  }

  async function arreter() {
    const etaitEnAttente = etat === 'attente';
    const tFin = Math.max(0, performance.now() - t0);
    etat = 'repos'; majBoutons();
    if (etaitEnAttente || !vivantes.length) { dessiner(); return status('Enregistrement annulé : aucune note jouée.'); }
    // Touches encore enfoncées et pédales encore baissées : relâchées à l'arrêt.
    for (const [cle, n] of ouvertes) { evs.push({ t: tFin, data: [0x80 | n.canal, n.note, 64] }); n.fin = tFin; ouvertes.delete(cle); }
    for (const [k, v] of ccEtat) { const [canal, cc] = k.split(':').map(Number); if ([64, 66, 67].includes(cc) && v > 0) evs.push({ t: tFin, data: [0xB0 | canal, cc, 0] }); }
    const date = new Date();
    const nom = `Prise du ${date.toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' })} à ${date.getHours()} h ${String(date.getMinutes()).padStart(2, '0')}`;
    const p = { id: idDe(date), nom, date: date.toISOString(), origine: 'piano', notes: vivantes.length, dureeMs: evs[evs.length - 1].t };
    p.smf = ecrireSmf(evs, { titre: nom, texte: 'Enregistré sur un Kawai CA99' });
    await garder(p);
    if (serveur) copieDisque(p);
    choisir(p.id);
    tele({ ev: 'prise', notes: p.notes, dureeMs: Math.round(p.dureeMs), octets: p.smf.length });
    status(`Prise enregistrée : ${mmss(p.dureeMs)}, ${p.notes} notes. Elle est dans « Enregistrements ».`);
  }
  const idDe = (d) => {
    const z = (n) => String(n).padStart(2, '0');
    let id = `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}_${z(d.getHours())}-${z(d.getMinutes())}-${z(d.getSeconds())}`;
    while (prises.some((p) => p.id === id)) id += 'b';
    return id;
  };

  // ---------- Lecture sur le piano ----------
  // Les messages partent avec leur heure (Web MIDI les programme) par tranches de 200 ms d'avance :
  // le jeu reste précis, et un arrêt coupe vite. Le piano ne joue que des notes et des pédales :
  // tout passe sur le canal 1, la batterie (canal 10) des fichiers General MIDI est écartée.
  const AVANCE = 200;
  let lecture = null;
  async function jouer(id = choisie) {
    const p = prises.find((x) => x.id === id);
    if (!p) return status('Aucune prise à écouter : enregistrez-en une ou ouvrez un fichier MIDI.');
    if (etat === 'lecture') arreterLecture();
    if (etat !== 'repos') return;
    if (!(await connecter())) return;
    const out = sortie();
    let evsLecture;
    try { evsLecture = pourLePiano(lireSmf(p.smf).evenements); } catch (e) { return status(`Lecture impossible : ${e.message}`); }
    if (!evsLecture.length) return status('Ce fichier ne contient aucune note à jouer.');
    choisir(p.id);
    lecture = { p, out, evs: evsLecture, i: 0, debut: performance.now() + 120, enfoncees: new Set(), fin: evsLecture[evsLecture.length - 1].t };
    etat = 'lecture'; majBoutons();
    lecture.minuteur = setInterval(programmer, 50);
    programmer(); animer();
    tele({ ev: 'lecture', id: p.id, origine: p.origine });
  }
  function pourLePiano(evenements) {
    return evenements.flatMap(({ t, data: [s, a, v] }) => {
      const type = s & 0xF0;
      if ((s & 0x0F) === 9) return [];
      if (type === 0x90 || type === 0x80) return [{ t, data: [type, a, v] }];
      if (type === 0xB0 && [64, 66, 67].includes(a)) return [{ t, data: [0xB0, a, v] }];
      return [];
    });
  }
  function programmer() {
    const L = lecture; if (!L) return;
    const horizon = performance.now() + AVANCE;
    try {
      while (L.i < L.evs.length && L.debut + L.evs[L.i].t <= horizon) {
        const { t, data } = L.evs[L.i++];
        L.out.send(data, L.debut + t);
        if (data[0] === 0x90 && data[2] > 0) L.enfoncees.add(data[1]);
        else if (data[0] === 0x90 || data[0] === 0x80) L.enfoncees.delete(data[1]);
      }
    } catch (e) { arreterLecture(); return status('Lecture interrompue : ' + e.message); }
    if (L.i >= L.evs.length && performance.now() > L.debut + L.fin + 50) arreterLecture(true);
  }
  function arreterLecture(finNaturelle = false) {
    const L = lecture; if (!L) return;
    clearInterval(L.minuteur); lecture = null;
    if (!finNaturelle) {
      // Les messages déjà programmés partiront quand même (MIDIOutput.clear n'existe pas partout) :
      // on relâche tout juste après eux.
      try {
        L.out.clear?.();
        const t = performance.now() + AVANCE + 20;
        for (const n of L.enfoncees) L.out.send([0x80, n, 0], t);
        for (const cc of [64, 66, 67]) L.out.send([0xB0, cc, 0], t);
      } catch { /* piano débranché */ }
    }
    etat = 'repos'; majBoutons(); dessiner();
  }

  // ---------- Prises : liste, stockage, import, export ----------
  async function charger() {
    try { prises = (await table('readonly', (s) => s.getAll())) || []; } catch (e) { prises = []; status('Enregistrements indisponibles dans ce navigateur : ' + e.message); }
    prises.sort((a, b) => b.date.localeCompare(a.date));
    choisie = prises[0]?.id ?? null;
    majListe(); dessiner();
  }
  async function garder(p) {
    await table('readwrite', (s) => s.put(p));
    prises = [p, ...prises.filter((x) => x.id !== p.id)].sort((a, b) => b.date.localeCompare(a.date));
    analyses.delete(p.id);
    majListe();
  }
  function copieDisque(p, methode = 'PUT') {
    fetch(`api/enregistrements/${p.id}.mid`, { method: methode, body: methode === 'PUT' ? p.smf : undefined, headers: { 'Content-Type': 'audio/midi' } }).catch(() => {});
  }
  async function supprimer(id) {
    const p = prises.find((x) => x.id === id); if (!p) return;
    if (!confirm(`Supprimer « ${p.nom} » ? La prise sera effacée de ce navigateur.`)) return;
    if (lecture?.p.id === id) arreterLecture();
    await table('readwrite', (s) => s.delete(id));
    prises = prises.filter((x) => x.id !== id); analyses.delete(id);
    if (serveur && p.origine === 'piano') copieDisque(p, 'DELETE');
    if (choisie === id) choisie = prises[0]?.id ?? null;
    majListe(); dessiner();
    status(`« ${p.nom} » supprimée.`);
  }
  async function renommer(id, nom) {
    const p = prises.find((x) => x.id === id); nom = nom.trim();
    if (!p || !nom || nom === p.nom) return majListe();
    const q = { ...p, nom };
    // Nos propres prises portent leur nom dans le fichier ; un fichier importé reste tel quel.
    if (p.origine === 'piano') q.smf = ecrireSmf(lireSmf(p.smf).evenements, { titre: nom, texte: 'Enregistré sur un Kawai CA99' });
    await garder(q);
    if (serveur && p.origine === 'piano') copieDisque(q);
    dessiner();
  }
  function telecharger(id) {
    const p = prises.find((x) => x.id === id); if (!p) return;
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([p.smf], { type: 'audio/midi' }));
    a.download = slugify(p.nom) + '.mid';
    a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    status(`Prise exportée dans ${a.download}.`);
  }
  async function importer(fichier) {
    try {
      const smf = new Uint8Array(await fichier.arrayBuffer());
      const lu = lireSmf(smf);
      const n = notesDe(lu.evenements).notes.length;
      if (!n) throw new Error('aucune note dans ce fichier');
      const date = new Date();
      const p = { id: idDe(date), nom: lu.titre || fichier.name.replace(/\.midi?$/i, ''), date: date.toISOString(), origine: 'import', notes: n, dureeMs: lu.dureeMs, smf };
      await garder(p);
      choisir(p.id);
      tele({ ev: 'import-midi', notes: n, format: lu.format, pistes: lu.pistes });
      status(`« ${p.nom} » importé : ${mmss(p.dureeMs)}, ${n} notes. ▶ pour le faire jouer par le piano.`);
    } catch (e) { status(`Import impossible : ${e.message}`); }
  }

  // ---------- Affichage ----------
  function choisir(id) { choisie = id; majListe(); dessiner(); }
  function majListe() {
    $('plNb').textContent = prises.length;
    $('plListe').innerHTML = prises.length ? prises.map((p) => {
      const date = new Date(p.date).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' });
      const quoi = p.origine === 'import' ? 'fichier importé' : date;
      return `<li class="pl-prise" data-id="${esc(p.id)}" aria-current="${p.id === choisie}">
        <button class="pl-choisir" type="button" data-act="choisir"><b>${esc(p.nom)}</b><span>${esc(quoi)} · ${mmss(p.dureeMs)} · ${p.notes} notes</span></button>
        <button class="pl-act" type="button" data-act="jouer" title="Faire jouer par le piano" aria-label="Faire jouer « ${esc(p.nom)} » par le piano">${ICONES.jouer}</button>
        <button class="pl-act" type="button" data-act="renommer" title="Renommer" aria-label="Renommer « ${esc(p.nom)} »">${ICONES.renommer}</button>
        <button class="pl-act" type="button" data-act="partition" title="Mettre en partition" aria-label="Mettre « ${esc(p.nom)} » en partition">${ICONES.partition}</button>
        <button class="pl-act" type="button" data-act="telecharger" title="Télécharger le fichier MIDI" aria-label="Télécharger « ${esc(p.nom)} » en MIDI">${ICONES.telecharger}</button>
        <button class="pl-act" type="button" data-act="supprimer" title="Supprimer" aria-label="Supprimer « ${esc(p.nom)} »">${ICONES.supprimer}</button></li>`;
    }).join('') : '<li class="pl-vide">Aucune prise pour l’instant. Appuyez sur « Enregistrer » puis jouez : le chrono part à la première note.</li>';
    if (etat === 'repos') majBoutons();
  }
  function majBoutons() {
    const rec = $('plRec'), jouerBtn = $('plJouer');
    rec.dataset.etat = etat;
    rec.querySelector('.pl-lbl').textContent = { repos: 'Enregistrer', attente: 'En attente…', enregistre: 'Arrêter', lecture: 'Enregistrer' }[etat];
    rec.title = { repos: 'Enregistrer ce que vous jouez sur le piano', attente: 'Jouez une note pour commencer ; cliquez pour annuler', enregistre: 'Arrêter et garder la prise', lecture: 'Arrêter la lecture et enregistrer' }[etat];
    const enCours = etat === 'attente' || etat === 'enregistre';
    jouerBtn.disabled = enCours || (!choisie && etat !== 'lecture');
    jouerBtn.dataset.etat = etat === 'lecture' ? 'lecture' : '';
    jouerBtn.innerHTML = (etat === 'lecture' ? ICONES.stop : ICONES.jouer) + `<span class="sr">${etat === 'lecture' ? 'Arrêter la lecture' : 'Écouter sur le piano'}</span>`;
    jouerBtn.title = etat === 'lecture' ? 'Arrêter la lecture' : 'Faire jouer la prise par le piano';
    const p = prises.find((x) => x.id === choisie);
    $('plTitre').textContent = etat === 'attente' ? 'Jouez : l’enregistrement part à la première note'
      : etat === 'enregistre' ? '' : p ? p.nom : 'Aucune prise : « Enregistrer », puis jouez';
    if (!enCours && etat !== 'lecture') $('plTemps').innerHTML = p ? mmss(p.dureeMs) : '0:00';
  }

  // Aperçu en bandeau : les notes en rouleau de piano, la pédale forte en filet laiton.
  const roll = $('plRoll'), ctx = roll.getContext('2d');
  let anim = 0;
  function animer() {
    cancelAnimationFrame(anim);
    const pas = () => { dessiner(); if (etat !== 'repos') anim = requestAnimationFrame(pas); };
    anim = requestAnimationFrame(pas);
  }
  function analyse(p) {
    if (!analyses.has(p.id)) { try { analyses.set(p.id, notesDe(lireSmf(p.smf).evenements)); } catch { analyses.set(p.id, { notes: [], pedale: [], duree: 0 }); } }
    return analyses.get(p.id);
  }
  function dessiner() {
    const dpr = devicePixelRatio || 1, w = roll.clientWidth, h = roll.clientHeight;
    if (!w || !h) return;
    if (roll.width !== Math.round(w * dpr) || roll.height !== Math.round(h * dpr)) { roll.width = Math.round(w * dpr); roll.height = Math.round(h * dpr); }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    let notes = [], pedale = [], de = 0, a = 1, tete = null;
    const maintenant = performance.now();
    if (etat === 'enregistre' || etat === 'attente') {
      const t = etat === 'enregistre' ? maintenant - t0 : 0;
      a = Math.max(t, 8000); de = a - 8000; tete = t;
      notes = vivantes.map((n) => ({ ...n, fin: n.fin ?? t }));
      $('plTemps').textContent = mmss(t);
    } else if (etat === 'lecture' && lecture) {
      const t = Math.max(0, maintenant - lecture.debut), an = analyse(lecture.p);
      de = t - 6000; a = t + 2000; tete = t; notes = an.notes; pedale = an.pedale;
      $('plTemps').innerHTML = `${mmss(t)} <small>/ ${mmss(lecture.fin)}</small>`;
    } else {
      const p = prises.find((x) => x.id === choisie);
      if (!p) return;
      const an = analyse(p); notes = an.notes; pedale = an.pedale; de = 0; a = Math.max(an.duree, 1);
    }
    const visibles = notes.filter((n) => n.fin >= de && n.debut <= a);
    if (!visibles.length && tete === null) return;
    let bas = 127, haut = 0;
    for (const n of (visibles.length ? visibles : notes)) { bas = Math.min(bas, n.note); haut = Math.max(haut, n.note); }
    if (bas > haut) { bas = 48; haut = 72; }
    const marge = Math.max(2, (24 - (haut - bas)) / 2);
    bas -= marge; haut += marge;
    const X = (t) => ((t - de) / (a - de)) * w, Y = (n) => h - 4 - ((n - bas) / (haut - bas)) * (h - 8);
    const hn = Math.max(2.5, Math.min(5, (h - 8) / (haut - bas)));
    ctx.fillStyle = 'rgba(156,122,53,.55)';
    for (const s of pedale) if (s.fin >= de && s.debut <= a) ctx.fillRect(X(s.debut), h - 2.5, Math.max(1, X(s.fin) - X(s.debut)), 2.5);
    for (const n of visibles) {
      const actif = tete !== null && n.debut <= tete && n.fin >= tete;
      ctx.fillStyle = actif ? '#A8243A' : `rgba(32,36,42,${(0.3 + 0.6 * n.velocite / 127).toFixed(2)})`;
      ctx.fillRect(X(n.debut), Y(n.note) - hn / 2, Math.max(1.5, X(n.fin) - X(n.debut)), hn);
    }
    if (tete !== null) { ctx.fillStyle = '#A8243A'; ctx.fillRect(Math.min(w - 2, X(tete)), 0, 2, h); }
  }
  new ResizeObserver(() => dessiner()).observe(roll);

  // ---------- Interaction ----------
  $('plRec').onclick = () => (etat === 'attente' || etat === 'enregistre' ? arreter() : demarrer());
  $('plJouer').onclick = () => (etat === 'lecture' ? arreterLecture() : jouer());
  const ouvrirTiroir = (ouvert) => {
    $('plTiroir').hidden = !ouvert;
    $('plOuvrir').setAttribute('aria-expanded', ouvert);
    if (ouvert) $('plTiroir').querySelector('[aria-current=true] .pl-choisir, .pl-choisir, #plImporter')?.focus();
  };
  $('plOuvrir').onclick = () => ouvrirTiroir($('plTiroir').hidden);
  addEventListener('keydown', (e) => { if (e.key === 'Escape' && !$('plTiroir').hidden && !e.target.closest('.pl-choisir input')) { ouvrirTiroir(false); $('plOuvrir').focus(); } });
  document.addEventListener('pointerdown', (e) => { if (!$('plTiroir').hidden && !racine.contains(e.target)) ouvrirTiroir(false); });
  $('plImporter').onclick = () => $('plFichier').click();
  $('plFichier').onchange = (e) => { const f = e.target.files[0]; if (f) importer(f); e.target.value = ''; };
  $('plListe').addEventListener('click', (e) => {
    const b = e.target.closest('[data-act]'), li = e.target.closest('.pl-prise');
    if (!b || !li || e.target.tagName === 'INPUT') return;
    const id = li.dataset.id;
    ({
      choisir: () => choisir(id),
      jouer: () => jouer(id),
      telecharger: () => telecharger(id),
      partition: () => ouvrirPartition(id),
      supprimer: () => supprimer(id),
      renommer: () => {
        const p = prises.find((x) => x.id === id), zone = document.createElement('div');
        zone.className = 'pl-choisir';
        zone.innerHTML = `<input value="${esc(p.nom)}" aria-label="Nouveau nom de la prise">`;
        li.querySelector('.pl-choisir').replaceWith(zone);
        const champ = zone.querySelector('input');
        champ.focus(); champ.select();
        let fait = false;
        const finir = (garderNom) => { if (fait) return; fait = true; garderNom ? renommer(id, champ.value) : majListe(); };
        champ.onkeydown = (k) => { if (k.key === 'Enter') { k.preventDefault(); finir(true); } if (k.key === 'Escape') { k.preventDefault(); finir(false); } };
        champ.onblur = () => finir(true);
      },
    })[b.dataset.act]?.();
  });
  addEventListener('beforeunload', (e) => { if (etat === 'enregistre') e.preventDefault(); });

  charger();
  // ---------- Partition ----------
  // Lissage, texte LilyPond et MEI dans la page. Aperçu gravé par Verovio dans la page (partout, GitHub
  // Pages compris), ou par LilyPond via server.js, qui refait le .ly lui-même à partir de la prise
  // (et fournit le PDF). Les options choisies sont gardées avec la prise, le moteur dans le navigateur.
  const TONALITES = [['', 'Automatique'],
    ...[['c', 'do'], ['des', 'ré♭'], ['d', 'ré'], ['es', 'mi♭'], ['e', 'mi'], ['f', 'fa'], ['fis', 'fa♯'], ['ges', 'sol♭'], ['g', 'sol'], ['as', 'la♭'], ['a', 'la'], ['bes', 'si♭'], ['b', 'si']].map(([ly, fr]) => [`${ly} majeur`, `${fr} majeur`]),
    ...[['c', 'do'], ['cis', 'do♯'], ['d', 'ré'], ['es', 'mi♭'], ['e', 'mi'], ['f', 'fa'], ['fis', 'fa♯'], ['g', 'sol'], ['gis', 'sol♯'], ['a', 'la'], ['bes', 'si♭'], ['b', 'si']].map(([ly, fr]) => [`${ly} mineur`, `${fr} mineur`])];
  const dlg = document.createElement('dialog');
  dlg.className = 'pl-partition';
  dlg.setAttribute('aria-labelledby', 'plPartTitre');
  dlg.innerHTML = `
    <header><div><h2 id="plPartTitre">Partition</h2><p id="plPartNom"></p></div><button class="pl-fermer" type="button" aria-label="Fermer">×</button></header>
    <form class="pl-options" id="plPartForm">
      <label>Mesure<input type="text" name="mesure" placeholder="automatique" title="Une mesure (3/4), ou la suite des mesures du morceau dans l’ordre (3/4 4/4)"></label>
      <label>Tonalité<select name="tonalite">${TONALITES.map(([v, l]) => `<option value="${v}">${l}</option>`).join('')}</select></label>
      <label>Plus petite valeur régulière<select name="tatum"><option value="">Automatique</option><option value="4">noire</option><option value="8">croche</option><option value="16">double croche</option></select></label>
      <label class="case"><input type="checkbox" name="hesitation">Tolérer les hésitations</label>
      <label${serveur ? '' : ' hidden'}>Gravure<select name="moteur"><option value="verovio">Verovio, dans la page</option><option value="lilypond">LilyPond, par le serveur</option></select></label>
      <div class="pousse"><button class="btn plein" type="submit">Recalculer</button><button class="btn" type="button" id="plLy" title="Texte LilyPond, à graver avec LilyPond ou Frescobaldi">${ICONES.telecharger}.ly</button><button class="btn" type="button" id="plMei" title="MEI, lisible par Verovio, MuseScore, Sibelius…">${ICONES.telecharger}.mei</button><button class="btn" type="button" id="plImprimer" title="Partition au format A4 gravée par Verovio ; « Enregistrer au format PDF » dans la fenêtre d’impression">${ICONES.imprimer}Imprimer / PDF</button><button class="btn" type="button" id="plPdf" title="PDF gravé par LilyPond" hidden>${ICONES.telecharger}PDF</button></div>
    </form>
    <p class="pl-resume" id="plPartResume" aria-live="polite"></p>
    <div class="pl-pages" id="plPages"></div>`;
  document.body.append(dlg);
  const q = (sel) => dlg.querySelector(sel);
  dlg.querySelector('.pl-fermer').onclick = () => dlg.close();
  dlg.addEventListener('click', (e) => { if (e.target === dlg) dlg.close(); });
  let enCours = null, urls = [];
  const optionsDu = (form) => {
    const f = new FormData(form), o = {};
    if (f.get('mesure').trim()) o.mesure = f.get('mesure').trim().replace(/\s+/g, ' ');
    if (f.get('tonalite')) o.tonalite = f.get('tonalite');
    if (f.get('tatum')) o.tatum = +f.get('tatum');
    if (f.get('hesitation')) o.hesitation = 2;
    return o;
  };
  const NOTES_FR = { c: 'do', d: 'ré', e: 'mi', f: 'fa', g: 'sol', a: 'la', b: 'si' };
  function resume(part) {
    const n = orthographe(part.tonalite)[part.tonalite.tonique];
    const ton = `${NOTES_FR[n.lettre]}${n.alt > 0 ? '♯' : n.alt < 0 ? '♭' : ''} ${part.tonalite.mode}`;
    const suite = part.mesures.reduce((acc, m, i) => { const c = `${m.num}/${m.den}`; if (!acc.length || acc[acc.length - 1].c !== c) acc.push({ c, i: i + 1 }); return acc; }, []);
    const mes = suite.map((x, i) => (i ? `${x.c} à la mesure ${x.i}` : x.c)).join(' puis ');
    return `<b>${ton.charAt(0).toUpperCase() + ton.slice(1)}</b> · ${mes} · noire ≈ ${part.tempo} · ${part.mesures.length} mesures${part.stats.ecartees ? ` · ${part.stats.ecartees} note${part.stats.ecartees > 1 ? 's' : ''} écartée${part.stats.ecartees > 1 ? 's' : ''} (muettes ou trop brèves)` : ''}`;
  }
  async function ouvrirPartition(id) {
    const p = prises.find((x) => x.id === id); if (!p) return;
    enCours = { p };
    const f = q('#plPartForm'), o = p.optionsPartition || {};
    f.mesure.value = o.mesure || ''; f.tonalite.value = o.tonalite || ''; f.tatum.value = o.tatum || ''; f.hesitation.checked = !!o.hesitation;
    f.moteur.value = serveur && localStorage.getItem('partition-moteur') === 'lilypond' ? 'lilypond' : 'verovio';
    boutonsMoteur();
    q('#plPartNom').textContent = p.nom;
    ouvrirTiroir(false);
    dlg.showModal();
    calculer();
  }
  async function calculer() {
    const { p } = enCours, options = optionsDu(q('#plPartForm'));
    const moteur = serveur ? q('#plPartForm').moteur.value : 'verovio';
    if (serveur) localStorage.setItem('partition-moteur', moteur);
    q('#plPartResume').textContent = 'Calcul de la partition…';
    q('#plPages').innerHTML = '';
    await new Promise((r) => setTimeout(r, 30)); // laisse le message s'afficher
    let part;
    try {
      part = lisser(lireSmf(p.smf).evenements, options);
      enCours = { p, options, ly: versLilypond(part, { titre: p.nom }), mei: versMei(part, { titre: p.nom }) };
    } catch (e) { q('#plPartResume').textContent = 'Partition impossible : ' + e.message; return; }
    q('#plPartResume').innerHTML = resume(part);
    if (JSON.stringify(options) !== JSON.stringify(p.optionsPartition || {})) { const maj = { ...p, optionsPartition: options }; await garder(maj); enCours.p = maj; }
    tele({ ev: 'partition', moteur, options, mesures: part.mesures.length, ecartMoyen: Math.round(part.stats.ecartMoyen * 1000) / 1000 });
    if (moteur === 'verovio') return graverVerovio(enCours.mei);
    q('#plPages').innerHTML = '<p class="pl-vide">Gravure par LilyPond…</p>';
    try {
      const r = await graver('svg');
      afficherPages((await r.json()).pages);
    } catch (e) { q('#plPages').innerHTML = `<p class="pl-vide">Gravure impossible : ${esc(e.message)}</p>`; }
  }
  // Verovio : une seule longue page à la largeur de la fenêtre, montrée en image (SVG).
  let verovio = null;
  function chargerVerovio() {
    verovio ??= Promise.all([import(`./verovio/${VEROVIO}/verovio-module.mjs`), import(`./verovio/${VEROVIO}/verovio.mjs`)])
      .then(async ([{ default: creerModule }, { VerovioToolkit }]) => new VerovioToolkit(await creerModule()))
      .catch((e) => { verovio = null; throw e; });
    return verovio;
  }
  function afficherPages(svgs) {
    urls.forEach(URL.revokeObjectURL);
    urls = svgs.map((svg) => URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' })));
    q('#plPages').innerHTML = urls.map((u, i) => `<img src="${u}" alt="${urls.length > 1 ? `Page ${i + 1} de la partition` : 'Partition'}">`).join('');
  }
  async function graverVerovio(mei) {
    if (!verovio) q('#plPages').innerHTML = '<p class="pl-vide">Chargement de Verovio…</p>';
    try {
      const tk = await chargerVerovio();
      const largeur = Math.min(q('#plPages').clientWidth - 44, 820), echelle = largeur < 560 ? 30 : 40;
      tk.setOptions({ scale: echelle, pageWidth: Math.round((largeur * 100) / echelle), pageHeight: 60000, adjustPageHeight: true, pageMarginTop: 40, pageMarginBottom: 40, pageMarginLeft: 40, pageMarginRight: 40, footer: 'none', header: 'auto' });
      if (!tk.loadData(mei)) throw new Error('MEI refusé');
      afficherPages(Array.from({ length: tk.getPageCount() }, (_, i) => tk.renderToSVG(i + 1)));
    } catch (e) {
      q('#plPages').innerHTML = `<p class="pl-vide">Gravure par Verovio impossible : ${esc(e.message || String(e))}. Le fichier .ly ou .mei reste téléchargeable.</p>`;
    }
  }
  async function graver(format) {
    const { p, options } = enCours;
    let bin = ''; for (const b of p.smf) bin += String.fromCharCode(b);
    const r = await fetch('api/partition', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ smf: btoa(bin), options, titre: p.nom, format }) });
    if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || 'le serveur a répondu ' + r.status);
    return r;
  }
  const telechargerBlob = (blob, nom) => { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = nom; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000); };
  q('#plPartForm').onsubmit = (e) => { e.preventDefault(); calculer(); };
  q('#plLy').onclick = () => { if (enCours?.ly) { telechargerBlob(new Blob([enCours.ly], { type: 'text/x-lilypond' }), slugify(enCours.p.nom) + '.ly'); status('Partition exportée en LilyPond.'); } };
  q('#plMei').onclick = () => { if (enCours?.mei) { telechargerBlob(new Blob([enCours.mei], { type: 'application/mei+xml' }), slugify(enCours.p.nom) + '.mei'); status('Partition exportée en MEI.'); } };
  // PDF : gravé par LilyPond (serveur) avec ce moteur ; sinon l'impression du navigateur, sur des pages
  // A4 gravées par Verovio, imprimées depuis un cadre caché (la page elle-même ne s'imprime pas).
  function boutonsMoteur() {
    const lily = serveur && q('#plPartForm').moteur.value === 'lilypond';
    q('#plPdf').hidden = !lily; q('#plImprimer').hidden = lily;
  }
  q('#plPartForm').moteur.onchange = boutonsMoteur;
  q('#plImprimer').onclick = async () => {
    if (!enCours?.mei) return;
    const bouton = q('#plImprimer');
    bouton.disabled = true;
    const images = [];
    try {
      const tk = await chargerVerovio();
      // Pages aux proportions de l'A4 (210 × 297), un peu plus petites que 2100 × 2970 unités pour que
      // la portée, une fois l'image étirée sur la feuille, soit environ 15 % plus grande.
      tk.setOptions({ scale: 40, pageWidth: 1830, pageHeight: 2588, adjustPageHeight: false, pageMarginTop: 90, pageMarginBottom: 90, pageMarginLeft: 90, pageMarginRight: 90, justifyVertically: true, footer: 'none', header: 'auto' });
      if (!tk.loadData(enCours.mei)) throw new Error('MEI refusé');
      for (let i = 1; i <= tk.getPageCount(); i++) images.push(URL.createObjectURL(new Blob([tk.renderToSVG(i)], { type: 'image/svg+xml' })));
      const cadre = document.createElement('iframe');
      cadre.setAttribute('aria-hidden', 'true');
      cadre.style.cssText = 'position:fixed;width:0;height:0;border:0;opacity:0';
      document.body.append(cadre);
      const doc = cadre.contentDocument;
      doc.open();
      doc.write(`<!DOCTYPE html><html lang="fr"><head><meta charset="utf-8"><title></title><style>@page{size:A4;margin:0}html,body{margin:0}img{display:block;width:210mm;height:296mm;break-after:page}img:last-child{break-after:auto}</style></head><body></body></html>`);
      doc.close();
      doc.title = enCours.p.nom; // nom proposé pour le PDF
      await Promise.all(images.map((u) => new Promise((ok, ko) => { const img = doc.createElement('img'); img.onload = ok; img.onerror = () => ko(new Error('page illisible')); img.src = u; img.alt = ''; doc.body.append(img); })));
      const nettoyer = () => { cadre.remove(); images.forEach(URL.revokeObjectURL); };
      cadre.contentWindow.addEventListener('afterprint', () => setTimeout(nettoyer, 0), { once: true });
      cadre.contentWindow.focus();
      cadre.contentWindow.print();
      setTimeout(nettoyer, 60000); // si afterprint ne vient pas
    } catch (e) {
      images.forEach(URL.revokeObjectURL);
      status('Impression impossible : ' + (e.message || e));
    } finally { bouton.disabled = false; bouton.focus(); } // le clavier revient à la fenêtre Partition (Échap la ferme)
    // L'aperçu à l'écran reste celui calculé à sa largeur ; le prochain calcul reprendra ses options.
  };
  q('#plPdf').onclick = async () => {
    if (!enCours?.ly) return;
    q('#plPdf').disabled = true;
    try { telechargerBlob(await (await graver('pdf')).blob(), slugify(enCours.p.nom) + '.pdf'); } catch (e) { status('PDF impossible : ' + e.message); } finally { q('#plPdf').disabled = false; }
  };

  return { recevoir };
}
