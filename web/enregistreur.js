// L'enregistreur : enregistre ce qui est joué sur le piano, garde les prises, et les fait rejouer par le piano.
// Ce module ne touche pas à la page (la vue est web/studio.js) ; surChange() la prévient à chaque changement d'état.
//
// Une prise est un fichier MIDI standard (midi-fichier.js), stocké tel qu'il sera exporté, dans
// IndexedDB (le navigateur). Avec server.js, chaque prise enregistrée est aussi écrite dans
// enregistrements/<date>.mid, pour la retravailler hors de la page (lissage, partition).
// Un .mid venu d'ailleurs s'importe de la même façon, et le piano le joue.
import { ecrireSmf, lireSmf, notesDe } from './midi-fichier.js';

export const slugify = (t) => String(t).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60) || 'prise';
export const mmss = (ms) => { const s = Math.max(0, Math.floor(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
export function telechargerBlob(blob, nom) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = nom;
  a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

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

export function creerEnregistreur({ connecter, sortie, status, surChange: prevenir, tele = () => {}, serveur = false }) {
  let etat = 'repos';        // repos | attente (de la première note) | enregistre | lecture
  let prises = [];           // plus récentes d'abord ; le fichier est dans .smf
  let choisie = null;        // id de la prise sélectionnée
  let pos = 0;               // position dans la prise choisie (ms), quand rien ne joue
  const touches = new Set(); // touches tenues sur le piano
  const analyses = new Map(); // id -> { notes, pedale, duree }

  // ---------- Enregistrement ----------
  // Le chrono démarre à la première note : le silence avant n'est pas gardé. Les pédales enfoncées
  // et le son choisi avant cette note sont repris au temps zéro.
  let t0 = 0, evs = [], avant = new Map(), ouvertes = new Map(), ccEtat = new Map(), vivantes = [];
  function recevoir(ev) {
    const d = Array.from(ev.data), s = d[0], type = s & 0xF0, canal = s & 0x0F;
    if (s >= 0xF0) return; // SysEx (réglages), horloge, active sensing
    if (type === 0x90 || type === 0x80) { // touches tenues à l'instant, montrées même hors enregistrement
      if (type === 0x90 && d[2] > 0) touches.add(d[1]); else touches.delete(d[1]);
      if (etat === 'repos') prevenir();
    }
    if (etat !== 'attente' && etat !== 'enregistre') return;
    const quand = ev.timeStamp || performance.now();
    const noteOn = type === 0x90 && d[2] > 0;
    if (etat === 'attente') {
      if (!noteOn) { if (type === 0xB0 || type === 0xC0) avant.set(type === 0xB0 ? `${canal}:${d[1]}` : `pc${canal}`, d); return; }
      t0 = quand;
      evs = [...avant.values()].filter((x) => !((x[0] & 0xF0) === 0xB0 && x[2] === 0)).map((data) => ({ t: 0, data }));
      for (const x of evs) if ((x.data[0] & 0xF0) === 0xB0) ccEtat.set(`${x.data[0] & 0x0F}:${x.data[1]}`, x.data[2]);
      etat = 'enregistre'; prevenir();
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
    if (etat !== 'repos' || !(await connecter()) || etat !== 'repos') return;
    t0 = 0; evs = []; avant = new Map(); ouvertes = new Map(); ccEtat = new Map(); vivantes = [];
    etat = 'attente'; prevenir();
    status('Prêt : l’enregistrement commence à la première note jouée.');
  }

  async function arreter() {
    const etaitEnAttente = etat === 'attente';
    const tFin = Math.max(0, performance.now() - t0);
    etat = 'repos';
    if (etaitEnAttente || !vivantes.length) { prevenir(); return status('Enregistrement annulé : aucune note jouée.'); }
    // Touches encore enfoncées et pédales encore baissées : relâchées à l'arrêt.
    for (const [cle, n] of ouvertes) { evs.push({ t: tFin, data: [0x80 | n.canal, n.note, 64] }); n.fin = tFin; ouvertes.delete(cle); }
    for (const [k, v] of ccEtat) { const [canal, cc] = k.split(':').map(Number); if ([64, 66, 67].includes(cc) && v > 0) evs.push({ t: tFin, data: [0xB0 | canal, cc, 0] }); }
    const date = new Date();
    const nom = `Prise du ${date.toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' })} à ${date.getHours()} h ${String(date.getMinutes()).padStart(2, '0')}`;
    const p = { id: idDe(date), nom, date: date.toISOString(), origine: 'piano', notes: vivantes.length, dureeMs: evs[evs.length - 1].t };
    p.smf = ecrireSmf(evs, { titre: nom, texte: 'Enregistré sur un Kawai CA99' });
    if (serveur) copieDisque(p);
    let gardee = true;
    try { await garder(p); } catch (e) { gardee = false; prises = [p, ...prises]; status(`Le navigateur n’a pas pu garder la prise (${e.message}). Téléchargez-la avant de fermer la page.`); }
    choisir(p.id);
    tele({ ev: 'prise', notes: p.notes, dureeMs: Math.round(p.dureeMs), octets: p.smf.length });
    if (gardee) status(`Prise enregistrée : ${mmss(p.dureeMs)}, ${p.notes} note${p.notes > 1 ? 's' : ''}.`);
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
  async function jouer() {
    const p = courante();
    if (!p) return status('Aucune prise à écouter : enregistrez-en une ou ouvrez un fichier MIDI.');
    if (etat !== 'repos' || !(await connecter()) || etat !== 'repos' || p.id !== choisie) return;
    let evsLecture;
    try { evsLecture = pourLePiano(lireSmf(p.smf).evenements); } catch (e) { return status(`Lecture impossible : ${e.message}`); }
    if (!evsLecture.length) return status('Ce fichier ne contient aucune note à jouer.');
    const fin = evsLecture[evsLecture.length - 1].t;
    if (pos >= fin - 50) pos = 0;
    const out = sortie(), debut = performance.now() + 120 - pos;
    // Reprise en cours de prise : les pédales retrouvent la position qu'elles avaient à cet endroit.
    let i = 0;
    const pedales = new Map();
    for (; i < evsLecture.length && evsLecture[i].t < pos; i++) { const { data } = evsLecture[i]; if (data[0] === 0xB0) pedales.set(data[1], data); }
    try { for (const data of pedales.values()) out.send(data); } catch (e) { return status('Lecture impossible : ' + e.message); }
    lecture = { p, out, evs: evsLecture, i, debut, enfoncees: new Set(), fin };
    etat = 'lecture'; touches.clear();
    lecture.minuteur = setInterval(programmer, 50);
    programmer(); prevenir();
    tele({ ev: 'lecture', id: p.id, origine: p.origine });
  }
  // Déplace la lecture ; si le piano joue, il reprend à la nouvelle position une fois le curseur posé.
  let reprise = null;
  function chercher(t) {
    if (etat === 'attente' || etat === 'enregistre') return;
    const jouait = etat === 'lecture' || reprise;
    if (etat === 'lecture') arreterLecture();
    pos = Math.max(0, t); prevenir();
    clearTimeout(reprise); reprise = null;
    if (jouait) reprise = setTimeout(() => { reprise = null; jouer(); }, AVANCE + 60); // après les relâchements programmés
  }
  function pause() { clearTimeout(reprise); reprise = null; arreterLecture(); }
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
  // La lecture s'arrête où elle en est (pause) ; arrivée au bout, elle revient au début.
  function arreterLecture(finNaturelle = false) {
    const L = lecture; if (!L) return;
    pos = finNaturelle ? 0 : Math.min(L.fin, Math.max(0, performance.now() - L.debut));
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
    etat = 'repos'; prevenir();
  }

  // ---------- Prises : liste, stockage, import, export ----------
  async function charger() {
    try { prises = (await table('readonly', (s) => s.getAll())) || []; } catch (e) { prises = []; status('Enregistrements indisponibles dans ce navigateur : ' + e.message); }
    prises.sort((a, b) => b.date.localeCompare(a.date));
    choisie = prises[0]?.id ?? null;
    prevenir();
  }
  async function garder(p) {
    await table('readwrite', (s) => s.put(p));
    prises = [p, ...prises.filter((x) => x.id !== p.id)].sort((a, b) => b.date.localeCompare(a.date));
    analyses.delete(p.id);
    prevenir();
  }
  function copieDisque(p, methode = 'PUT') {
    fetch(`api/enregistrements/${p.id}.mid`, { method: methode, body: methode === 'PUT' ? p.smf : undefined, headers: { 'Content-Type': 'audio/midi' } }).catch(() => {});
  }
  async function supprimer(id) {
    const p = prises.find((x) => x.id === id); if (!p) return;
    if (!confirm(`Supprimer « ${p.nom} » ? La prise sera effacée de ce navigateur.`)) return;
    if (id === choisie) pause();
    await table('readwrite', (s) => s.delete(id));
    prises = prises.filter((x) => x.id !== id); analyses.delete(id);
    if (serveur && p.origine === 'piano') copieDisque(p, 'DELETE');
    if (choisie === id) { choisie = prises[0]?.id ?? null; pos = 0; }
    prevenir();
    status(`« ${p.nom} » supprimée.`);
  }
  async function renommer(id, nom) {
    const p = prises.find((x) => x.id === id); nom = nom.trim();
    if (!p || !nom || nom === p.nom) return;
    const q = { ...p, nom };
    // Nos propres prises portent leur nom dans le fichier ; un fichier importé reste tel quel.
    if (p.origine === 'piano') q.smf = ecrireSmf(lireSmf(p.smf).evenements, { titre: nom, texte: 'Enregistré sur un Kawai CA99' });
    await garder(q);
    if (serveur && p.origine === 'piano') copieDisque(q);
  }
  function telecharger(id) {
    const p = prises.find((x) => x.id === id); if (!p) return;
    const nom = slugify(p.nom) + '.mid';
    telechargerBlob(new Blob([p.smf], { type: 'audio/midi' }), nom);
    status(`Prise exportée dans ${nom}.`);
  }
  async function importer(fichier) {
    if (etat === 'attente' || etat === 'enregistre') return;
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
      status(`« ${p.nom} » importé : ${mmss(p.dureeMs)}, ${n} notes. Le piano peut le jouer.`);
    } catch (e) { status(`Import impossible : ${e.message}`); }
  }


  // ---------- Ce que la vue montre ----------
  const courante = () => prises.find((x) => x.id === choisie) || null;
  function choisir(id) {
    if (etat === 'attente' || etat === 'enregistre') return;
    if (id !== choisie) { pause(); pos = 0; }
    choisie = id; prevenir();
  }
  function analyse(p) {
    if (!analyses.has(p.id)) { try { analyses.set(p.id, notesDe(lireSmf(p.smf).evenements)); } catch { analyses.set(p.id, { notes: [], pedale: [], duree: 0 }); } }
    return analyses.get(p.id);
  }
  // L'instant présent : t et fin en ms, notes et pédale de la prise jouée, choisie ou en cours.
  function instant() {
    if (etat === 'attente') return { t: 0, fin: 0, notes: [], pedale: [] };
    if (etat === 'enregistre') { const t = performance.now() - t0; return { t, fin: t, notes: vivantes, pedale: [] }; }
    const p = courante();
    if (!p) return { t: 0, fin: 0, notes: [], pedale: [] };
    const { notes, pedale, duree } = analyse(p);
    return { t: lecture ? Math.min(lecture.fin, Math.max(0, performance.now() - lecture.debut)) : pos, fin: duree, notes, pedale };
  }
  addEventListener('beforeunload', (e) => { if (etat === 'enregistre') e.preventDefault(); });

  return {
    charger, recevoir, demarrer, arreter, jouer, pause, chercher, choisir, supprimer, renommer, telecharger, importer, garder, instant, analyse, courante, touches,
    etat: () => etat, prises: () => prises,
  };
}
