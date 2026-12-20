// L'espace Studio : la liste des prises, la prise choisie (notes au-dessus du clavier, ou partition) et les commandes.
// La logique est dans web/enregistreur.js, la partition dans web/partition.js.
import { creerEnregistreur, mmss } from './enregistreur.js';
import { creerPartition } from './partition.js';
import { creerLecteur } from './lecteur.js';
import { esc, fr } from './outils.js';

const ico = (d, plein) => `<svg viewBox="0 0 24 24" fill="${plein ? 'currentColor' : 'none'}" stroke="${plein ? 'none' : 'currentColor'}" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>`;
const JOUER = ico('M7.5 4.5v15L20 12z', true), PAUSE = ico('M7 5h3.6v14H7zM13.4 5H17v14h-3.6z', true);
const pluriel = (n, mot) => `${n} ${mot}${n > 1 ? 's' : ''}`;

// ---------- Notes au-dessus du clavier ----------
// 88 touches, 52 blanches : x et largeur en fraction de la largeur totale.
const TOUCHES = new Map();
for (let n = 21, blanches = 0; n <= 108; n++) {
  const noire = [1, 3, 6, 8, 10].includes(n % 12);
  TOUCHES.set(n, noire ? { noire, x: (blanches - 0.3) / 52, l: 0.6 / 52 } : { noire, x: blanches / 52, l: 1 / 52 });
  if (!noire) blanches++;
}
// Sur un écran étroit, le clavier se limite aux octaves que la prise utilise (deux au moins), pour rester lisible.
const ENTIER = { x: 0, l: 1 }, cadres = new WeakMap();
function cadreDe(notes) {
  if (!notes.length) return ENTIER;
  if (!cadres.has(notes)) {
    let bas = 108, haut = 21;
    for (const { note } of notes) if (TOUCHES.has(note)) { bas = Math.min(bas, note); haut = Math.max(haut, note); }
    bas = Math.max(21, bas - (bas % 12)); haut = Math.min(108, haut - (haut % 12) + 11);
    if (haut - bas < 23) { if (bas >= 60) bas -= 12; else haut += 12; }
    const g = TOUCHES.get(bas), d = TOUCHES.get(haut);
    cadres.set(notes, g && d && haut > bas ? { x: g.x, l: d.x + d.l - g.x } : ENTIER);
  }
  return cadres.get(notes);
}
const FOND = '#17181B', VISIBLE = 5000; // ms de jeu montrées au-dessus du clavier
// À la lecture, les notes descendent vers le clavier ; à l'enregistrement, elles en montent.
function dessinerClavier(ctx, largeur, h, { t, notes, pedale }, { monte, touches }) {
  // w : largeur du clavier entier, dont on ne voit que le cadre, à partir de x0.
  const cadre = largeur < 600 && !monte ? cadreDe(notes) : ENTIER, w = largeur / cadre.l, x0 = cadre.x * w;
  const hc = Math.max(46, Math.min(104, h * 0.3, w * 0.092)), bas = h - hc, px = bas / VISIBLE;
  const Y = (x) => (monte ? bas - (t - x) * px : bas - (x - t) * px);
  ctx.fillStyle = FOND; ctx.fillRect(0, 0, largeur, h);
  ctx.fillStyle = '#2A2C31';
  for (const n of [24, 36, 48, 60, 72, 84, 96, 108]) ctx.fillRect(Math.round(TOUCHES.get(n).x * w - x0), 0, 1, bas);
  const barre = (debut, fin, x, l, rayon) => {
    const y1 = Math.max(-8, Math.min(Y(debut), Y(fin))), y2 = Math.min(bas, Math.max(Y(debut), Y(fin)));
    if (y2 < 0 || y1 > bas) return;
    ctx.beginPath(); ctx.roundRect(x, y1, l, Math.max(3, y2 - y1 - 1.5), rayon); ctx.fill();
  };
  ctx.fillStyle = '#B08A3C';
  for (const s of pedale) barre(s.debut, s.fin, 3, 3, 1.5); // la pédale forte, au bord gauche
  const allumees = new Set(touches);
  for (const n of notes) {
    if (n.debut > t + VISIBLE) break; // triées par début
    const k = TOUCHES.get(n.note); if (!k) continue;
    const fin = n.fin ?? t, active = n.debut <= t && fin > t - 1 && (n.fin == null || fin > t);
    if (active) allumees.add(n.note);
    if (fin < t - VISIBLE || (!monte && fin < t)) continue;
    ctx.fillStyle = active ? (monte ? '#E2566C' : '#FFFFFF') : `rgb(${[0, 4, 12].map((c) => Math.round(120 + 90 * (n.velocite / 127)) + c).join(',')})`;
    const marge = k.noire ? 0 : k.l * w * 0.1;
    barre(n.debut, fin, k.x * w - x0 + marge, k.l * w - 2 * marge, Math.min(4, k.l * w / 4));
  }
  const allume = monte ? '#E2566C' : '#D9B765';
  ctx.fillStyle = FOND; ctx.fillRect(0, bas, largeur, hc);
  for (const noire of [false, true]) for (const [n, k] of TOUCHES) {
    if (k.noire !== noire) continue;
    ctx.fillStyle = allumees.has(n) ? allume : noire ? FOND : '#F7F7F8';
    ctx.beginPath();
    if (noire) ctx.roundRect(k.x * w - x0, bas + 4, k.l * w, hc * 0.6, [0, 0, 2, 2]); else ctx.roundRect(k.x * w - x0 + 0.5, bas + 4, k.l * w - 1, hc - 7, [0, 0, 3, 3]);
    ctx.fill();
  }
  ctx.fillStyle = '#A8243A'; ctx.fillRect(0, bas, largeur, 4); // le feutre
}

// surEtat(etat) : 'repos' | 'attente' | 'enregistre' | 'lecture', pour que la page le montre dans les autres espaces.
export function creerStudio({ hote, connecter, sortie, status, surEtat = () => {}, tele, serveur }) {
  hote.innerHTML = `
    <aside class="lateral prises" id="plPrises" popover aria-labelledby="titrePrises">
      <header><h2 id="titrePrises">Mes prises</h2><button type="button" class="btn fermer" popovertarget="plPrises" popovertargetaction="hide">Fermer</button></header>
      <div id="plListe"></div>
      <button type="button" class="btn" id="plImporter" title="Un fichier .mid venu d’ailleurs se joue aussi sur le piano">Ouvrir un fichier MIDI…</button>
      <input type="file" id="plFichier" accept=".mid,.midi,audio/midi,audio/x-midi" hidden>
      <div id="plPartitions"></div>
    </aside>
    <main class="prise">
      <header>
        <div class="titre"><h1 id="titreStudio" tabindex="-1"></h1><input id="plNom" aria-label="Nouveau nom de la prise" hidden><p id="plDetails" role="status"></p></div>
        <div class="vues" role="group" aria-label="Affichage"><button type="button" data-vue="clavier">Clavier</button><button type="button" data-vue="partition">Partition</button></div>
      </header>
      <canvas id="plClavier" role="img" aria-label="Les notes de la prise, au-dessus du clavier"></canvas>
      <section class="carte partition" id="plPartition" aria-label="Partition" hidden></section>
      <section class="carte commandes" aria-label="Commandes">
        <input type="range" id="plPosition" min="0" max="0" step="1" value="0" aria-label="Position dans la prise">
        <div>
          <p class="temps"><span id="plTemps">0:00</span> <small id="plTotal"></small></p>
          <div class="principales">
            <button type="button" class="jouer" id="plJouer"></button>
            <button type="button" class="rec" id="plRec"><span class="pastille-rec" aria-hidden="true"></span><span class="lbl"></span></button>
            <button type="button" class="ouvrir-prises" id="plOuvrirPrises" popovertarget="plPrises" title="Mes prises" aria-label="Mes prises">${ico('M9 18V6l11-2v12M9 18a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0zM20 16a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0z')}</button>
          </div>
          <div class="secondaires">
            <button type="button" id="plRenommer" title="Renommer" aria-label="Renommer la prise">${ico('M4 20h4L19 9l-4-4L4 16zM13 7l4 4')}</button>
            <button type="button" id="plTelecharger" title="Télécharger le fichier MIDI" aria-label="Télécharger le fichier MIDI">${ico('M12 4v11M7 10l5 5 5-5M5 20h14')}</button>
            <button type="button" id="plSupprimer" title="Supprimer" aria-label="Supprimer la prise">${ico('M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13')}</button>
          </div>
        </div>
      </section>
    </main>`;
  const $ = (id) => hote.querySelector('#' + id);
  let vue = 'clavier', annonce = null, listeVue = '';
  const enr = creerEnregistreur({ connecter, sortie, status, tele, serveur, surChange: maj });
  const partition = creerPartition({ hote: $('plPartition'), garder: enr.garder, suivre: (p, options) => lecteur.suivreMidi(p.smf, { id: `prise-${p.id}`, titre: p.nom, options }), status, tele, serveur });
  const lecteur = creerLecteur({ hote: $('plPartitions'), connecter, sortie, status, tele, serveur, enr, chargerVerovio: partition.chargerVerovio, surOuvrir: () => { fermerVolet(); if (enr.etat() === 'lecture') enr.pause(); } });
  const occupe = () => enr.etat() === 'attente' || enr.etat() === 'enregistre';
  const visible = () => !hote.hidden;

  // ---------- Affichage ----------
  function maj() {
    const etat = enr.etat(), p = enr.courante(), occ = occupe();
    if (etat !== annonce) { annonce = etat; surEtat(etat); if (occ) vue = 'clavier'; }
    if (!p) vue = 'clavier';
    if ($('plNom').dataset.id !== p?.id) finirRenommer();
    $('titreStudio').textContent = occ ? 'Nouvelle prise' : p ? fr(p.nom) : 'Studio';
    const details = etat === 'attente' ? 'Jouez : l’enregistrement part à la première note.' : etat === 'enregistre' ? 'Enregistrement en cours' : etat === 'lecture' ? 'Le piano joue votre prise'
      : p ? `${p.origine === 'import' ? 'Fichier importé le ' : ''}${jour(p)}, ${pluriel(p.notes, 'note')}` : 'Appuyez sur « Enregistrer », puis jouez : le chrono part à la première note.';
    if ($('plDetails').textContent !== fr(details)) $('plDetails').textContent = fr(details);
    for (const b of hote.querySelectorAll('[data-vue]')) { b.setAttribute('aria-pressed', b.dataset.vue === vue); b.disabled = b.dataset.vue === 'partition' && (occ || !p); }
    $('plClavier').hidden = vue !== 'clavier'; $('plPartition').hidden = vue !== 'partition';

    const jouer = $('plJouer'), enLecture = etat === 'lecture';
    if (jouer.dataset.etat !== String(enLecture)) { jouer.dataset.etat = enLecture; jouer.innerHTML = enLecture ? PAUSE : JOUER; jouer.title = enLecture ? 'Mettre en pause' : 'Faire jouer la prise par le piano'; jouer.setAttribute('aria-label', jouer.title); }
    const rec = $('plRec'), lbl = { attente: 'Annuler', enregistre: 'Arrêter' }[etat] || 'Enregistrer';
    rec.dataset.etat = etat; rec.querySelector('.lbl').textContent = lbl;
    for (const id of ['plJouer', 'plPosition', 'plRenommer', 'plTelecharger', 'plSupprimer']) $(id).disabled = occ || !p;
    $('plImporter').disabled = $('plOuvrirPrises').disabled = occ;
    majListe(occ); lecteur.maj();
    if (visible()) {
      if (vue === 'partition') partition.montrer(p);
      dessiner(); animer();
    }
  }
  const jour = (p) => new Date(p.date).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', ...(new Date(p.date).getFullYear() === new Date().getFullYear() ? {} : { year: 'numeric' }) });
  function majListe(occ) {
    const html = enr.prises().map((p) => `<button type="button" data-id="${esc(p.id)}"${p === enr.courante() && !occ ? ' aria-current="true"' : ''}${occ ? ' disabled' : ''}><span><b>${esc(p.nom)}</b><i>${esc(jour(p))}, ${mmss(p.dureeMs)}</i></span></button>`).join('')
      || '<p class="aide">Aucune prise pour l’instant.</p>';
    if (html === listeVue) return;
    const focus = $('plListe').contains(document.activeElement) && document.activeElement.dataset.id;
    $('plListe').innerHTML = listeVue = html;
    if (focus) $('plListe').querySelector(`[data-id="${CSS.escape(focus)}"]`)?.focus();
  }
  const toile = $('plClavier'), ctx = toile.getContext('2d');
  function dessiner() {
    const i = enr.instant(), etat = enr.etat(), pos = $('plPosition');
    $('plTemps').textContent = mmss(i.t); $('plTotal').textContent = occupe() || !i.fin ? '' : 'sur ' + mmss(i.fin);
    pos.max = occupe() ? 0 : Math.ceil(i.fin); pos.value = occupe() ? 0 : i.t;
    pos.setAttribute('aria-valuetext', `${mmss(i.t)} sur ${mmss(i.fin)}`);
    const w = toile.clientWidth, h = toile.clientHeight, dpr = devicePixelRatio || 1;
    if (!w || !h) return;
    const W = Math.round(w * dpr), H = Math.round(h * dpr);
    if (toile.width !== W || toile.height !== H) { toile.width = W; toile.height = H; }
    ctx.setTransform(W / w, 0, 0, H / h, 0, 0);
    dessinerClavier(ctx, w, h, i, { monte: occupe(), touches: etat === 'lecture' ? [] : enr.touches });
  }
  // L'image avance tant que l'enregistreur tourne et que le Studio est visible ; par demi-secondes si les animations sont réduites.
  const calme = matchMedia('(prefers-reduced-motion: reduce)');
  let anim = 0, dernier = 0;
  function animer() {
    if (anim) return;
    const pas = (t) => {
      anim = 0;
      if (enr.etat() === 'repos' || !visible()) return;
      if (!calme.matches || t - dernier >= 500) { dernier = t; dessiner(); }
      anim = requestAnimationFrame(pas);
    };
    anim = requestAnimationFrame(pas);
  }
  new ResizeObserver(() => { if (visible()) dessiner(); }).observe(toile);

  // ---------- Interaction ----------
  // Sur un écran étroit, la liste est un volet (popover) ; sur un grand écran, la même liste reste à gauche.
  const volet = $('plPrises'), fermerVolet = () => { if (volet.matches(':popover-open')) volet.hidePopover(); };
  matchMedia('(max-width:900px)').addEventListener('change', fermerVolet);
  $('plRec').onclick = () => (occupe() ? enr.arreter() : enr.demarrer());
  $('plJouer').onclick = () => (enr.etat() === 'lecture' ? enr.pause() : enr.jouer());
  $('plPosition').oninput = (e) => enr.chercher(+e.target.value);
  $('plImporter').onclick = () => $('plFichier').click();
  $('plFichier').onchange = (e) => { const f = e.target.files[0]; if (f) { enr.importer(f); fermerVolet(); } e.target.value = ''; };
  $('plListe').addEventListener('click', (e) => { const b = e.target.closest('[data-id]'); if (b) { enr.choisir(b.dataset.id); fermerVolet(); } });
  hote.querySelector('.vues').addEventListener('click', (e) => { const b = e.target.closest('[data-vue]'); if (b) { vue = b.dataset.vue; maj(); } });
  $('plTelecharger').onclick = () => enr.telecharger(enr.courante().id);
  $('plSupprimer').onclick = () => enr.supprimer(enr.courante().id);
  // Le titre se change sur place : Entrée ou un clic ailleurs valide, Échap annule.
  const champ = $('plNom');
  function finirRenommer(garder) {
    if (champ.hidden) return;
    const id = champ.dataset.id, nom = champ.value, avaitFocus = document.activeElement === champ;
    champ.hidden = true; $('titreStudio').hidden = false;
    if (avaitFocus) $('plRenommer').focus();
    if (garder) enr.renommer(id, nom);
  }
  $('plRenommer').onclick = () => {
    const p = enr.courante();
    champ.dataset.id = p.id; champ.value = p.nom;
    champ.hidden = false; $('titreStudio').hidden = true;
    champ.focus(); champ.select();
  };
  champ.onkeydown = (e) => { if (e.key === 'Enter' || e.key === 'Escape') { e.preventDefault(); finirRenommer(e.key === 'Enter'); } };
  champ.onblur = () => finirRenommer(true);

  maj();
  enr.charger();
  // La liaison va être coupée : la lecture s'arrête, et une prise en cours est gardée.
  const interrompre = () => { if (occupe()) enr.arreter(); else enr.pause(); };
  return { recevoir: (ev) => { enr.recevoir(ev); lecteur.recevoir(ev); }, montrer: () => { maj(); lecteur.actualiser(); }, interrompre };
}
