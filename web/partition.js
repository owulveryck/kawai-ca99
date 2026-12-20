// La partition d'une prise, vue « Partition » du Studio : lissage, texte LilyPond et MEI dans la page. Gravée par
// Verovio dans la page (partout, GitHub Pages compris), ou par LilyPond via server.js, qui refait le .ly lui-même
// à partir de la prise (et fournit le PDF). Les options sont gardées avec la prise, le moteur dans le navigateur.
import { lireSmf } from './midi-fichier.js';
import { lisser } from './lissage.js';
import { versLilypond, orthographe } from './lilypond.js';
import { versMei } from './mei.js';
import { esc } from './outils.js';
import { slugify, telechargerBlob } from './enregistreur.js';
// Verovio (WebAssembly, ~8 Mo) n'est chargé qu'à la première partition ; tools/verovio.mjs le récupère.
export const VEROVIO = '6.5.0';

// suivre(prise, options) ouvre la partition dans le lecteur qui suit le jeu (web/lecteur.js).
// garder(prise) enregistre les options choisies. Rend montrer(prise), à appeler quand la vue est visible.
export function creerPartition({ hote, garder, suivre, status, tele = () => {}, serveur = false }) {
  const TONALITES = [['', 'Automatique'],
    ...[['c', 'do'], ['des', 'ré♭'], ['d', 'ré'], ['es', 'mi♭'], ['e', 'mi'], ['f', 'fa'], ['fis', 'fa♯'], ['ges', 'sol♭'], ['g', 'sol'], ['as', 'la♭'], ['a', 'la'], ['bes', 'si♭'], ['b', 'si']].map(([ly, fr]) => [`${ly} majeur`, `${fr} majeur`]),
    ...[['c', 'do'], ['cis', 'do♯'], ['d', 'ré'], ['es', 'mi♭'], ['e', 'mi'], ['f', 'fa'], ['fis', 'fa♯'], ['g', 'sol'], ['gis', 'sol♯'], ['a', 'la'], ['bes', 'si♭'], ['b', 'si']].map(([ly, fr]) => [`${ly} mineur`, `${fr} mineur`])];
  hote.innerHTML = `
    <form class="pt-options" id="plPartForm">
      <label>Mesure<input type="text" name="mesure" list="plMesures" placeholder="Automatique" title="Une mesure (3/4), ou la suite des mesures du morceau dans l’ordre (3/4 4/4)"></label>
      <datalist id="plMesures"><option value="4/4"><option value="3/4"><option value="2/4"><option value="6/8"></datalist>
      <label>Tonalité<select name="tonalite">${TONALITES.map(([v, l]) => `<option value="${v}">${l}</option>`).join('')}</select></label>
      <label>Plus petite valeur<select name="tatum"><option value="">Automatique</option><option value="4">Noire</option><option value="8">Croche</option><option value="16">Double croche</option></select></label>
      <label${serveur ? '' : ' hidden'}>Gravure<select name="moteur"><option value="verovio">Dans la page</option><option value="lilypond">LilyPond</option></select></label>
      <label class="case"><input type="checkbox" name="hesitation">Tolérer les hésitations</label>
      <div class="actions">
        <button class="btn" type="button" id="plSuivre" title="En plein écran ; la partition avance quand vous jouez">Suivre en jouant</button>
        <button class="btn plein" type="button" id="plImprimer" title="Pages A4 ; « Enregistrer au format PDF » dans la fenêtre d’impression">Imprimer ou PDF</button>
        <button class="btn plein" type="button" id="plPdf" title="PDF gravé par LilyPond" hidden>Télécharger le PDF</button>
        <details class="menu"><summary class="btn">Exporter…</summary><div>
          <button type="button" id="plMei">MEI<span>MuseScore, Sibelius, Verovio</span></button>
          <button type="button" id="plLy">LilyPond<span>LilyPond, Frescobaldi</span></button></div></details>
      </div>
    </form>
    <p class="pt-resume" id="plPartResume" aria-live="polite"></p>
    <div class="pt-pages" id="plPages"></div>`;
  const q = (sel) => hote.querySelector(sel), form = q('#plPartForm');
  let enCours = null, urls = [], vue = '', tour = 0;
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
    return `<b>${ton.charAt(0).toUpperCase() + ton.slice(1)}</b> · ${mes} · noire ≈ ${part.tempo} · ${part.mesures.length} mesure${part.mesures.length > 1 ? 's' : ''}${part.stats.ecartees ? ` · ${part.stats.ecartees} note${part.stats.ecartees > 1 ? 's' : ''} écartée${part.stats.ecartees > 1 ? 's' : ''} (muettes ou trop brèves)` : ''}`;
  }
  // Affiche la partition de la prise ; ne recalcule que si la prise ou ses options ont changé.
  function montrer(p) {
    const cle = JSON.stringify([p.id, p.nom, p.optionsPartition || {}]);
    if (cle === vue) { enCours.p = p; return; }
    const o = p.optionsPartition || {};
    form.mesure.value = o.mesure || ''; form.tonalite.value = o.tonalite || ''; form.tatum.value = o.tatum || ''; form.hesitation.checked = !!o.hesitation;
    form.moteur.value = serveur && localStorage.getItem('partition-moteur') === 'lilypond' ? 'lilypond' : 'verovio';
    calculer(p);
  }
  async function calculer(p) {
    const ici = ++tour, options = optionsDu(form), moteur = serveur ? form.moteur.value : 'verovio';
    vue = JSON.stringify([p.id, p.nom, options]); enCours = { p };
    if (serveur) localStorage.setItem('partition-moteur', moteur);
    q('#plPdf').hidden = moteur !== 'lilypond'; q('#plImprimer').hidden = moteur === 'lilypond';
    q('#plPartResume').textContent = 'Calcul de la partition…';
    q('#plPages').innerHTML = '';
    await new Promise((r) => setTimeout(r, 30)); // laisse le message s'afficher
    if (ici !== tour) return; // une autre prise, ou d'autres options, entre-temps
    let part;
    try {
      part = lisser(lireSmf(p.smf).evenements, options);
      enCours = { p, options, ly: versLilypond(part, { titre: p.nom }), mei: versMei(part, { titre: p.nom }) };
    } catch (e) { q('#plPartResume').textContent = 'Partition impossible : ' + e.message; return; }
    q('#plPartResume').innerHTML = resume(part);
    tele({ ev: 'partition', moteur, options, mesures: part.mesures.length, ecartMoyen: Math.round(part.stats.ecartMoyen * 1000) / 1000 });
    if (JSON.stringify(options) !== JSON.stringify(p.optionsPartition || {})) await garder({ ...p, optionsPartition: options });
    if (ici !== tour) return;
    q('#plPages').innerHTML = `<p class="aide">${moteur === 'lilypond' ? 'Gravure par LilyPond…' : verovio ? '' : 'Chargement de Verovio…'}</p>`;
    let svgs, erreur;
    try { svgs = moteur === 'lilypond' ? (await (await graver('svg')).json()).pages : await graverVerovio(enCours.mei); } catch (e) { erreur = e; }
    if (ici !== tour) return;
    if (erreur) { q('#plPages').innerHTML = `<p class="aide">Gravure impossible : ${esc(erreur.message || String(erreur))}. La partition reste exportable.</p>`; return; }
    urls.forEach(URL.revokeObjectURL);
    urls = svgs.map((svg) => URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' })));
    q('#plPages').innerHTML = urls.map((u, i) => `<img src="${u}" alt="${urls.length > 1 ? `Page ${i + 1} de la partition` : 'Partition'}">`).join('');
  }
  // Verovio : une seule longue page à la largeur de la vue, montrée en image (SVG).
  let verovio = null;
  function chargerVerovio() {
    verovio ??= Promise.all([import(`./verovio/${VEROVIO}/verovio-module.mjs`), import(`./verovio/${VEROVIO}/verovio.mjs`)])
      .then(async ([{ default: creerModule }, { VerovioToolkit }]) => new VerovioToolkit(await creerModule()))
      .catch((e) => { verovio = null; throw e; });
    return verovio;
  }
  async function graverVerovio(mei) {
    const tk = await chargerVerovio();
    const largeur = Math.max(280, Math.min(q('#plPages').clientWidth, 1060)), echelle = largeur < 560 ? 30 : 40;
    tk.setOptions({ scale: echelle, pageWidth: Math.round((largeur * 100) / echelle), pageHeight: 60000, adjustPageHeight: true, pageMarginTop: 40, pageMarginBottom: 40, pageMarginLeft: 20, pageMarginRight: 20, justifyVertically: false, footer: 'none', header: 'none' });
    if (!tk.loadData(mei)) throw new Error('MEI refusé');
    return Array.from({ length: tk.getPageCount() }, (_, i) => tk.renderToSVG(i + 1));
  }
  async function graver(format) {
    const { p, options } = enCours;
    let bin = ''; for (const b of p.smf) bin += String.fromCharCode(b);
    const r = await fetch('api/partition', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ smf: btoa(bin), options, titre: p.nom, format }) });
    if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || 'le serveur a répondu ' + r.status);
    return r;
  }
  form.onsubmit = (e) => { e.preventDefault(); if (document.activeElement === form.mesure) form.mesure.blur(); };
  form.onchange = () => { if (enCours) calculer(enCours.p); };
  const menu = q('.menu');
  document.addEventListener('pointerdown', (e) => { if (!menu.contains(e.target)) menu.open = false; });
  menu.addEventListener('keydown', (e) => { if (e.key === 'Escape') { menu.open = false; menu.querySelector('summary').focus(); } });
  q('#plSuivre').onclick = () => { if (enCours) suivre(enCours.p, optionsDu(form)); };
  const exporter = (quoi, type, ext, nom) => () => { menu.open = false; if (enCours?.[quoi]) { telechargerBlob(new Blob([enCours[quoi]], { type }), `${slugify(enCours.p.nom)}.${ext}`); status(`Partition exportée en ${nom}.`); } };
  q('#plLy').onclick = exporter('ly', 'text/x-lilypond', 'ly', 'LilyPond');
  q('#plMei').onclick = exporter('mei', 'application/mei+xml', 'mei', 'MEI');
  // Impression par le navigateur : des pages A4 gravées par Verovio, imprimées depuis un cadre caché.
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
    } finally { bouton.disabled = false; bouton.focus(); }
    // L'aperçu à l'écran reste celui calculé à sa largeur ; le prochain calcul reprendra ses options.
  };
  q('#plPdf').onclick = async () => {
    if (!enCours?.ly) return;
    q('#plPdf').disabled = true;
    try { telechargerBlob(await (await graver('pdf')).blob(), slugify(enCours.p.nom) + '.pdf'); } catch (e) { status('PDF impossible : ' + e.message); } finally { q('#plPdf').disabled = false; }
  };

  return { montrer, chargerVerovio };
}
