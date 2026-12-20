// La partition qui suit le jeu : « Mes partitions » dans le Studio, et le lecteur en plein écran.
// Une partition est préparée par tools/preparer.mjs (LilyPond) ou dans la page à partir d'un MIDI (web/partition-midi.js) :
// un SVG par système, les mesures et les notes.
// Elle reste dans le navigateur (IndexedDB) ; web/suivi.js dit à chaque note quelle mesure montrer.
import { creerSuivi, instantsDe } from './suivi.js';
import { partitionDepuisMidi } from './partition-midi.js';
import { notesPlacees } from './tetes.js';
import { creerCorrections } from './corrections.js';
import { esc, fr } from './outils.js';

// ---------- Stockage : une base à part, pour ne pas toucher à celle des prises ----------
let base;
const ouvrirBase = () => (base ||= new Promise((ok, ko) => {
  const r = indexedDB.open('kawai-ca99-partitions', 1);
  r.onupgradeneeded = () => r.result.createObjectStore('partitions', { keyPath: 'id' });
  r.onsuccess = () => ok(r.result);
  r.onerror = () => { base = null; ko(r.error); };
}));
async function table(mode, f) {
  const db = await ouvrirBase();
  return new Promise((ok, ko) => {
    const t = db.transaction('partitions', mode), req = f(t.objectStore('partitions'));
    t.oncomplete = () => ok(req.result);
    t.onerror = t.onabort = () => ko(t.error);
  });
}

// Lit et vérifie un fichier préparé. Les SVG ne sont montrés que dans des <img> : un script ne s'y exécute pas.
export function lirePartition(texte) {
  let p;
  try { p = JSON.parse(texte); } catch { throw new Error('ce n’est pas une partition préparée (tools/preparer.mjs)'); }
  if (p?.format !== 'partition-suivie') throw new Error('ce n’est pas une partition préparée (tools/preparer.mjs)');
  if (p.version !== 1) throw new Error('fichier d’une autre version : préparez-le à nouveau');
  const nombres = (...x) => x.every(Number.isFinite), liste = (x) => Array.isArray(x) && x.length > 0;
  const bon = liste(p.systemes) && p.systemes.every((s) => typeof s?.svg === 'string' && s.boite?.length === 4 && nombres(...s.boite) && s.boite[2] > 0 && s.boite[3] > 0)
    && liste(p.mesures) && p.mesures.every((m) => nombres(m?.mesure, m.x0, m.x1) && p.systemes[m.s])
    && liste(p.notes) && p.notes.every((n) => Array.isArray(n) && nombres(n[0], n[1], n[2]))
    && Array.isArray(p.chiffrages) && Array.isArray(p.tempos);
  if (!bon) throw new Error('fichier incomplet ou abîmé');
  return p;
}

const MUETTE = 3;      // vélocité en dessous de laquelle une touche n'a été qu'effleurée
const REVENIR = 12;    // notes jouées à la ligne précédente avant d'y revenir

// hote : où mettre la liste. enr : l'enregistreur (enregistrer en suivant, ou suivre une prise sans piano).
// serveur : les morceaux du dossier partitions/ s'ajoutent à la liste ; un .ly y est préparé au premier clic.
export function creerLecteur({ hote, connecter, sortie, status, enr, chargerVerovio, serveur = false, surOuvrir = () => {}, tele = () => {} }) {
  let partitions = [], dossier = [], occupe = '';
  hote.innerHTML = `
    <h2>Mes partitions</h2>
    <div class="liste-partitions"></div>
    <button type="button" class="btn importer" title="Un fichier MIDI, ou une partition préparée (.partition.json)">Ouvrir une partition…</button>
    <details class="aide-partitions"><summary>Créer une partition</summary>
      <p><b>MIDI</b> : ouvrez le fichier, la page grave la partition.</p>
      <p><b>Une prise</b> : vue « Partition », puis « Suivre en jouant ».</p>
      <p><b>LilyPond</b> : ${serveur ? 'déposez le .ly dans le dossier partitions, il apparaît ici.' : 'préparez le fichier sur un ordinateur, puis ouvrez-le ici.'} <a href="https://github.com/owulveryck/kawai-ca99/blob/main/docs/partitions-lilypond.md" target="_blank" rel="noopener">Mode d’emploi</a></p></details>
    <input type="file" accept=".json,.mid,.midi,application/json,audio/midi,audio/x-midi" hidden>`;
  const liste = hote.querySelector('.liste-partitions'), fichier = hote.querySelector('input');
  function majListe() {
    // Un morceau du dossier et sa copie dans le navigateur ne font qu'une ligne.
    const gardees = new Set(partitions.map((p) => p.id));
    const neuves = dossier.filter((d) => !gardees.has(d.nom)).map((d) => `<div class="ligne"><button type="button" data-id="${esc(d.nom)}"><span><b>${esc(d.nom)}</b><i>${occupe === d.nom ? 'Préparation…' : d.prete ? 'Dans le dossier partitions' : 'LilyPond, à préparer'}</i></span></button></div>`).join('');
    liste.innerHTML = partitions.map((p) => `<div class="ligne"><button type="button" data-id="${esc(p.id)}"><span><b>${esc(p.titre)}</b><i>${occupe === p.id ? 'Préparation…' : `${p.nMesures} mesures${aJour(p) ? '' : ', modifiée'}`}</i></span></button><button type="button" class="retirer" data-retirer="${esc(p.id)}" title="Retirer" aria-label="Retirer ${esc(p.titre)}">×</button></div>`).join('')
      + neuves || `<p class="aide">${fr('Une partition en plein écran, qui avance quand vous jouez.')}</p>`;
  }
  // Copie à jour : rien de plus récent dans le dossier du serveur.
  const aJour = (p) => { const d = dossier.find((x) => x.nom === p.id); return !d || (d.prete && d.date === p.date); };
  async function actualiser() {
    if (!serveur) return;
    try { const r = await fetch('api/partitions'); if (r.ok) { dossier = await r.json(); majListe(); } } catch { /* serveur arrêté : la liste du navigateur suffit */ }
  }
  async function ajouter(p, id, date) {
    const q = { ...p, id, date, titre: String(p.titre || id), nMesures: new Set(p.mesures.map((m) => m.mesure)).size };
    try { await table('readwrite', (s) => s.put(q)); } catch (e) { status(`Le navigateur n’a pas pu garder la partition (${e.message}).`); }
    partitions = [q, ...partitions.filter((x) => x.id !== id)].sort((a, b) => a.titre.localeCompare(b.titre, 'fr'));
    majListe();
    return q;
  }
  // Morceau du dossier partitions/ : préparé si son .ly a changé, puis gardé dans le navigateur.
  async function ouvrirDuDossier(d) {
    if (occupe) return status('Une partition est déjà en préparation.');
    occupe = d.nom; majListe();
    try {
      if (!d.prete) {
        status('LilyPond grave la partition…');
        const r = await fetch('api/partitions/preparer', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ nom: d.nom }) }), x = await r.json();
        if (!r.ok) throw new Error(x.error);
        Object.assign(d, x);
      }
      const r = await fetch(`api/partitions/lire?nom=${encodeURIComponent(d.nom)}`);
      if (!r.ok) throw new Error((await r.json()).error);
      ouvrir(await ajouter(lirePartition(await r.text()), d.nom, d.date));
    } catch (e) { status(`Ouverture impossible : ${e.message}`); } finally { occupe = ''; majListe(); }
  }
  // MIDI ou prise : partition déduite du jeu, gravée par Verovio dans la page.
  async function suivreMidi(smf, { id, titre, options }) {
    status('Gravure de la partition…');
    try { ouvrir(await ajouter(partitionDepuisMidi(await chargerVerovio(), smf, { titre, options }), id)); } catch (e) { status(`Partition impossible : ${e.message || e}`); }
  }
  async function charger() {
    try { partitions = await table('readonly', (s) => s.getAll()); } catch (e) { status(`Partitions indisponibles dans ce navigateur : ${e.message}`); }
    partitions.sort((a, b) => a.titre.localeCompare(b.titre, 'fr'));
    majListe();
  }
  hote.querySelector('.importer').onclick = () => fichier.click();
  fichier.onchange = async () => {
    const f = fichier.files[0]; fichier.value = '';
    if (!f) return;
    try {
      if (/\.midi?$/i.test(f.name)) { const nom = f.name.replace(/\.midi?$/i, ''); return await suivreMidi(new Uint8Array(await f.arrayBuffer()), { id: `midi-${nom}`, titre: nom }); }
      const p = lirePartition(await f.text());
      ouvrir(await ajouter(p, f.name.replace(/(\.partition)?\.json$/i, ''), dossier.find((x) => `${x.nom}.partition.json` === f.name)?.date));
    } catch (e) { status(`Ouverture impossible : ${e.message}.`); }
  };
  liste.onclick = async (e) => {
    const b = e.target.closest('button'); if (!b) return;
    const p = partitions.find((x) => x.id === (b.dataset.id ?? b.dataset.retirer));
    if (b.dataset.id) { const d = dossier.find((x) => x.nom === b.dataset.id); return p && aJour(p) ? ouvrir(p) : d && ouvrirDuDossier(d); }
    if (!p) return;
    if (!confirm(`Retirer « ${p.titre} » ? Le fichier préparé d’origine n’est pas touché.`)) return;
    try { await table('readwrite', (s) => s.delete(p.id)); } catch (err) { return status(`La partition n’a pas pu être retirée : ${err.message}`); }
    partitions = partitions.filter((x) => x !== p); majListe();
  };

  // ---------- Le lecteur ----------
  const page = document.createElement('section');
  page.className = 'lecteur'; page.hidden = true;
  page.setAttribute('role', 'dialog'); page.setAttribute('aria-modal', 'true'); page.setAttribute('aria-labelledby', 'lecteurTitre');
  page.innerHTML = `
    <header>
      <button type="button" class="btn" data-action="fermer">Fermer</button>
      <p><b id="lecteurTitre"></b> <span class="ou"></span></p>
      <div class="vues mains" role="group" aria-label="Mains jouées"><button type="button" data-main="deux">Deux mains</button><button type="button" data-main="gauche">Gauche</button><button type="button" data-main="droite">Droite</button></div>
      <button type="button" class="btn" data-action="piano">Connecter le piano</button>
      <button type="button" class="btn rec-lecteur" data-action="rec"><span class="pastille-rec" aria-hidden="true"></span><span class="lbl"></span></button>
      <label class="interrupteur" title="Marque sur la partition ce qui est joué à côté">Corrections<input type="checkbox" role="switch" class="voir-corrections"><span class="piste" aria-hidden="true"></span></label>
      <button type="button" class="btn" data-action="debut">Au début</button>
      <details class="menu"><summary class="btn">Plus…</summary><div>
        <button type="button" data-action="ecran">Plein écran</button>
        <label class="exigence">Rythme, dans les corrections<select class="tolerance"><option value="souple">Souple</option><option value="normale">Normal</option><option value="stricte">Strict</option></select></label>
        <span class="essai"><select aria-label="Prise à suivre"></select><button type="button" data-action="essai" title="Suit une prise déjà enregistrée, en silence et à sa vitesse"></button></span></div></details>
    </header>
    <section class="legende" aria-label="Corrections" hidden></section>
    <div class="lignes" tabindex="-1"></div>`;
  document.body.append(page);
  const q = (s) => page.querySelector(s), lignes = q('.lignes'), choixPrise = q('.essai select');
  let p = null, notes = [], instants = [], suivi = null, main = 'deux', mesure = 0, sur = true;
  let urls = [], cases = [], n = 0, echelle = 1; // cases[k] : numéro du système montré sur la ligne k
  let courant = 0, recul = 0, essai = null, veille = null, rendus = [], retour = null;

  const portees = () => [...new Set(p.notes.map((x) => x[2]))].sort((a, b) => a - b);
  const placeDe = (m) => p.mesures.find((x) => x.mesure === m) || p.mesures.findLast((x) => x.mesure < m) || p.mesures[0];
  function choisirMain(m) {
    const pt = portees(), seule = { droite: pt[0], gauche: pt[pt.length - 1] }[m];
    main = m;
    instants = instantsDe(p, notes.filter((x) => seule === undefined || x.canal === seule));
    suivi = creerSuivi(instants);
    corrections.nouveau(p, notes, instants, suivi);
    for (const b of page.querySelectorAll('[data-main]')) b.setAttribute('aria-pressed', b.dataset.main === m);
    allerA(mesure);
  }
  // Se placer à la main : le suivi attend la suite à partir de là.
  function allerA(m) {
    const i = instants.findIndex((x) => x.mesure >= m);
    suivi.repartir(i < 0 ? instants.length - 1 : i);
    mesure = m; sur = true; recul = 0;
    montrer(placeDe(m).s);
  }

  // Lignes fixes, rien ne défile. Sous la ligne jouée viennent les suivantes ; quand on entame la dernière
  // ligne de l'écran, celles du haut laissent place à la suite : on lit toujours en avance.
  function montrer(s) {
    if (!n) { courant = s; return; } // pas encore de lignes : mesurer() les crée, puis revient ici
    let k = cases.indexOf(s);
    if (k < 0) { k = 0; cases = Array(n).fill(null); }
    cases[k] = s;
    for (let j = k + 1; j < n; j++) cases[j] = s + j - k;
    if (n > 1 && k === n - 1) for (let j = 0; j < k; j++) cases[j] = s + 1 + j;
    // En fin de morceau, les dernières lignes jouées restent en place plutôt qu'un vide.
    for (let j = 0; j < n; j++) if (cases[j] >= p.systemes.length) cases[j] = j < k ? s - k + j : null;
    courant = s;
    dessiner();
  }
  function dessiner() {
    const { x0, x1, s } = placeDe(mesure);
    cases.forEach((c, k) => {
      const l = lignes.children[k], sys = c === null ? null : p.systemes[c];
      l.hidden = !sys; l.classList.toggle('courante', c === courant);
      corrections.dessiner(l, c);
      if (!sys) { rendus[k] = null; return; }
      const img = l.querySelector('img'), rep = l.querySelector('.repere');
      const [bx, , bl, bh] = sys.boite, f = Math.min(echelle, l.parentNode.clientHeight / n / bh * 0.97);
      l.style.width = `${bl * f}px`; l.style.height = `${bh * f}px`;
      if (rendus[k] !== c) { rendus[k] = c; img.src = urls[c]; img.alt = `Ligne ${c + 1}, à partir de la mesure ${p.mesures.find((m) => m.s === c)?.mesure}`; }
      l.dataset.systeme = c;
      rep.hidden = c !== s || c !== courant;
      rep.classList.toggle('doute', !sur);
      rep.style.left = `${(x0 - bx) * f}px`; rep.style.width = `${(x1 - x0) * f}px`;
    });
    q('.ou').textContent = `mesure ${mesure} sur ${p.mesures[p.mesures.length - 1].mesure}`;
  }
  // Autant de lignes que l'écran en montre bien, à la même échelle.
  function mesurer() {
    if (!p || page.hidden) return;
    const hauteurs = p.systemes.map((s) => s.boite[3]).sort((a, b) => a - b), l = Math.max(...p.systemes.map((s) => s.boite[2]));
    echelle = lignes.clientWidth / l;
    const voulu = Math.min(p.systemes.length, 6, Math.max(1, Math.round(lignes.clientHeight / (hauteurs[hauteurs.length >> 1] * echelle))));
    if (voulu !== n || lignes.children.length !== voulu) {
      n = voulu; cases = []; rendus = [];
      lignes.innerHTML = '<div class="portee"><div class="repere"></div><img alt="" draggable="false"></div>'.repeat(n);
      montrer(courant);
    } else dessiner();
  }
  new ResizeObserver(mesurer).observe(lignes);

  function jouer(note, t, v) {
    const r = suivi.jouer(note, t);
    corrections.jouer(note, t, v);
    sur = r.confiance >= 0.5;
    const s = placeDe(r.affichee).s;
    // Un bref retour à la ligne d'avant (accords répétés) ne fait pas sauter l'œil.
    if (s === courant - 1 && ++recul < REVENIR) return dessiner();
    recul = 0; mesure = r.affichee;
    if (s === courant) dessiner(); else montrer(s);
  }
  function recevoir(ev) {
    if (page.hidden) return;
    const [st, note, v] = ev.data;
    if ((st & 0xF0) !== 0x90 || v < MUETTE) return;
    if (essai) arreterEssai(); // on joue pour de vrai
    majPiano();
    jouer(note, ev.timeStamp || performance.now(), v);
  }

  // Essai sans piano : les notes d'une prise arrivent à leur heure, sans un son.
  function lancerEssai() {
    const prise = enr.prises().find((x) => x.id === choixPrise.value); if (!prise) return;
    const notes = enr.analyse(prise).notes.filter((x) => x.velocite >= MUETTE);
    if (!notes.length) return status('Cette prise ne contient aucune note.');
    allerA(instants[0].mesure); corrections.effacer();
    const t0 = performance.now() - notes[0].debut;
    let i = 0;
    essai = setInterval(() => {
      while (i < notes.length && t0 + notes[i].debut <= performance.now()) { const x = notes[i++]; jouer(x.note, x.debut, x.velocite); }
      if (i >= notes.length) arreterEssai();
    }, 20);
    majEssai();
  }
  function arreterEssai() {
    clearInterval(essai); essai = null; corrections.finir();
    suivi.repartir(Math.max(0, instants.findIndex((x) => x.mesure >= mesure))); // l'horloge de la prise n'est pas celle du piano
    majEssai();
  }
  function majEssai() { q('[data-action=essai]').textContent = essai ? 'Arrêter l’essai' : 'Suivre cette prise, sans piano'; choixPrise.disabled = !!essai; }
  // L'enregistreur a changé d'état, ou sa liste : le bouton et le choix de la prise suivent.
  function maj() {
    if (page.hidden) return;
    const etat = enr.etat(), b = q('[data-action=rec]'), ps = enr.prises(), avant = choixPrise.value;
    b.dataset.etat = etat; b.querySelector('.lbl').textContent = { attente: 'Annuler', enregistre: 'Arrêter' }[etat] || 'Enregistrer';
    b.title = etat === 'attente' ? 'L’enregistrement part à la première note' : '';
    const html = ps.map((x) => `<option value="${esc(x.id)}">${esc(x.nom)}</option>`).join('');
    if (choixPrise.dataset.html !== html) { choixPrise.dataset.html = choixPrise.innerHTML = html; if (ps.some((x) => x.id === avant)) choixPrise.value = avant; }
    q('.essai').hidden = !ps.length || etat === 'attente' || etat === 'enregistre';
    majPiano();
  }
  const majPiano = () => { q('[data-action=piano]').hidden = !!sortie(); };

  async function veiller() { // l'écran ne s'éteint pas pendant qu'on joue
    if (page.hidden || document.visibilityState !== 'visible') return;
    try { veille = await navigator.wakeLock?.request('screen'); if (page.hidden) { veille?.release(); veille = null; } } catch { /* refusé : tant pis */ }
  }
  document.addEventListener('visibilitychange', veiller);
  const voisins = () => [...document.body.children].filter((x) => x !== page && x.id !== 'statut' && !/^(SCRIPT|STYLE)$/.test(x.tagName));

  function ouvrir(partition) {
    retour = document.activeElement;
    surOuvrir();
    p = partition; notes = notesPlacees(p); mesure = p.mesures[0].mesure; courant = 0; n = 0; cases = [];
    urls.forEach((u) => URL.revokeObjectURL(u));
    urls = p.systemes.map((s) => URL.createObjectURL(new Blob([s.svg], { type: 'image/svg+xml' })));
    q('#lecteurTitre').textContent = p.titre;
    q('.mains').hidden = portees().length < 2;
    page.hidden = false; voisins().forEach((x) => { x.inert = true; });
    document.body.classList.add('lit');
    choisirMain('deux');
    mesurer(); majEssai(); maj(); veiller();
    lignes.focus();
    document.documentElement.requestFullscreen?.().catch(() => {});
    tele({ ev: 'partition-suivie', systemes: p.systemes.length });
  }
  function fermer() {
    if (essai) arreterEssai();
    page.hidden = true; voisins().forEach((x) => { x.inert = false; });
    document.body.classList.remove('lit');
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    veille?.release().catch(() => {}); veille = null;
    urls.forEach((u) => URL.revokeObjectURL(u)); urls = []; lignes.innerHTML = ''; p = null;
    if (retour?.isConnected) retour.focus();
  }
  document.addEventListener('fullscreenchange', () => { q('[data-action=ecran]').textContent = document.fullscreenElement ? 'Quitter le plein écran' : 'Plein écran'; });

  const menu = q('.menu');
  const corrections = creerCorrections({ legende: q('.legende'), interrupteur: q('.voir-corrections'), exigence: q('.tolerance'), status,
    redessiner: () => { if (n) dessiner(); }, allerA: (m) => { if (essai) arreterEssai(); allerA(m); } });
  page.addEventListener('click', async (e) => {
    const menuOuvert = menu.open; // un clic à côté ne fait que le refermer
    const b = e.target.closest('button');
    if (!e.target.closest('.menu') || b) menu.open = false;
    if (!menuOuvert && corrections.clic(e)) return;
    if (b?.dataset.main) return choisirMain(b.dataset.main);
    if (b) {
      if (b.dataset.action === 'fermer') fermer();
      else if (b.dataset.action === 'rec') { if (['attente', 'enregistre'].includes(enr.etat())) enr.arreter(); else { if (essai) arreterEssai(); enr.demarrer(); } }
      else if (b.dataset.action === 'debut') { if (essai) arreterEssai(); allerA(p.mesures[0].mesure); corrections.effacer(); }
      else if (b.dataset.action === 'essai') { if (essai) arreterEssai(); else lancerEssai(); }
      else if (b.dataset.action === 'piano') { await connecter(); majPiano(); }
      else if (b.dataset.action === 'ecran') { if (document.fullscreenElement) document.exitFullscreen(); else document.documentElement.requestFullscreen?.().catch(() => status('Plein écran refusé par le navigateur.')); }
      return;
    }
    // Un clic sur une mesure : on repart de là.
    const l = e.target.closest('.portee'); if (!l || menuOuvert) return;
    const s = +l.dataset.systeme, boite = p.systemes[s].boite, r = l.getBoundingClientRect();
    const x = boite[0] + ((e.clientX - r.left) / r.width) * boite[2];
    const ici = p.mesures.filter((m) => m.s === s), m = ici.find((y) => x < y.x1) || ici[ici.length - 1];
    if (m) { if (essai) arreterEssai(); allerA(m.mesure); }
  });
  // Sur le document : un bouton qui disparaît (piano connecté) emporte le focus hors du lecteur.
  document.addEventListener('keydown', (e) => {
    if (page.hidden) return;
    if (e.key === 'Escape') { e.preventDefault(); if (menu.open) { menu.open = false; return menu.querySelector('summary').focus(); } return fermer(); }
    if (e.target.matches('select')) return;
    const vers = { ArrowRight: courant + 1, ArrowDown: courant + 1, PageDown: courant + 1, ArrowLeft: courant - 1, ArrowUp: courant - 1, PageUp: courant - 1, Home: 0, End: p.systemes.length - 1 }[e.key];
    if (vers === undefined) return;
    e.preventDefault();
    const m = p.mesures.find((x) => x.s === Math.max(0, Math.min(p.systemes.length - 1, vers)));
    if (m) { if (essai) arreterEssai(); allerA(m.mesure); }
  });

  majListe();
  charger(); actualiser();
  addEventListener('focus', actualiser); // un .ly déposé ou corrigé entre-temps
  return { recevoir, maj, actualiser, suivreMidi };
}
