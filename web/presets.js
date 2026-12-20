// Les presets : liste (serveur, navigateur, presets Kawai), chargement, enregistrement, import et export.
// La fenêtre « Presets » est dans web/index.html. Charger un preset modifie l'état (web/etat.js) ; la page
// redessine et envoie au piano par ses rappels : surChargement(preset, envoyer), surListe().
import * as K from './kawai-ca99.js';
import { $, esc, fr, STATIQUE, tele } from './outils.js';
import { state, defaultsVt } from './etat.js';

export function creerPresets({ rapides, status, surChargement, surListe }) {
  const dlg = $('presets');
  let presets = [], courant = null, modifie = false;
  let titre = { nom: 'Réglage d’usine', desc: 'Le CA99 tel qu’il sort de l’usine.' };

  // Le réglage affiché, sous forme de preset : seuls les paramètres qui s'appliquent au son choisi.
  function actuel() {
    const rendering = K.isRendering(state.sound), vt = {};
    for (const p of K.PARAMS) {
      if (p.system || (p.renderingOnly && !rendering) || (p.renderingHidden && rendering)) continue;
      vt[p.id] = state.vt[p.id];
    }
    const system = Object.keys(state.system).length ? { ...state.system } : undefined;
    return { format: K.PRESET_FORMAT, name: courant?.name || 'Réglage', sound: state.sound, vt, reverb: { ...state.reverb }, system };
  }
  function charger(p, { envoyer = true } = {}) {
    courant = p; modifie = false; titre = { nom: p.name, desc: p.description };
    state.vt = { ...defaultsVt(), ...(p.vt || {}) };
    if (p.sound) {
      state.sound = K.soundByName(p.sound).name;
      const { reverb } = K.soundByName(p.sound);
      state.reverb = { on: true, type: K.REVERB_TYPES[reverb.type].value, depth: reverb.depth };
    }
    if (p.reverb) state.reverb = { ...state.reverb, ...p.reverb };
    if (p.system) state.system = { ...state.system, ...p.system };
    tele({ ev: 'preset', name: p.name });
    renderListe();
    surChargement(p, envoyer);
  }

  // ---------- Listes ----------
  const estCourant = (p) => !!courant && courant.name === p.name && courant.source === p.source;
  function carte(p, i) {
    const errs = p.error ? [p.error] : K.validatePreset(p);
    return `<li><button type="button" class="preset${errs.length ? ' err' : ''}" data-i="${i}" aria-pressed="${estCourant(p)}"${errs.length ? ' disabled' : ''}>
      <b>${esc(p.name)}</b><span>${esc(fr(errs.length ? 'Invalide : ' + errs[0] : p.description || p.sound))}</span></button></li>`;
  }
  function renderListe() {
    const avec = presets.map((p, i) => [p, i]), miens = avec.filter(([p]) => p.source !== 'kawai');
    $('mesPresets').innerHTML = miens.length ? miens.map(([p, i]) => carte(p, i)).join('') : '<li class="aide">Aucun preset pour l’instant. Enregistrez le réglage actuel ci-dessous, ou demandez-en un à Claude.</li>';
    $('presetsKawai').innerHTML = avec.filter(([p]) => p.source === 'kawai').map(([p, i]) => carte(p, i)).join('');
    rapides.innerHTML = miens.filter(([p]) => !p.error && !K.validatePreset(p).length).slice(0, 6)
      .map(([p, i]) => `<button type="button" data-i="${i}" title="${esc(p.name)}"${estCourant(p) ? ' aria-current="true"' : ''}><span>${esc(p.name)}</span></button>`).join('');
  }
  const surClic = (e) => { const b = e.target.closest('[data-i]'); if (b) { dlg.close(); charger(presets[+b.dataset.i]); } };
  dlg.addEventListener('click', surClic); rapides.addEventListener('click', surClic);

  // Version statique : les presets enregistrés vivent dans le stockage local du navigateur.
  const LOCAL_KEY = 'kawai-ca99-presets';
  const locaux = () => { try { return JSON.parse(localStorage.getItem(LOCAL_KEY)) || []; } catch { return []; } };
  let signature = '';
  async function actualiser() {
    try {
      const list = STATIQUE
        ? [...locaux(), ...(await fetch('presets.json').then((r) => r.json()))]
        : await fetch('api/presets').then((r) => r.json());
      const sig = JSON.stringify(list.map((p) => [p.file, p.mtime]));
      if (sig === signature) return;
      signature = sig; presets = list;
      renderListe(); surListe();
    } catch { /* serveur arrêté : on réessaie au prochain tour */ }
  }

  // ---------- Fenêtre ----------
  function ouvrir({ enregistrer = false } = {}) {
    $('blocSauver').open = enregistrer;
    dlg.showModal();
    if (enregistrer) {
      if (courant && courant.source !== 'kawai' && !$('sauverNom').value) { $('sauverNom').value = courant.name; $('sauverDesc').value = courant.description || ''; }
      $('sauverNom').focus(); $('sauverNom').select();
    }
  }
  $('fermerPresets').onclick = () => dlg.close();
  dlg.addEventListener('pointerdown', (e) => { if (e.target === dlg) dlg.close(); });

  $('formSauver').onsubmit = async (e) => {
    e.preventDefault();
    const p = { ...actuel(), name: $('sauverNom').value.trim(), description: $('sauverDesc').value.trim() || undefined, author: 'moi' };
    if (STATIQUE) {
      const enregistre = { ...JSON.parse(JSON.stringify(p)), source: 'local', file: 'local:' + p.name, mtime: Date.now() };
      localStorage.setItem(LOCAL_KEY, JSON.stringify([enregistre, ...locaux().filter((x) => x.name !== p.name)]));
      courant = enregistre;
      status(`Preset « ${p.name} » enregistré dans ce navigateur. Exportez-le pour le garder ailleurs ou le partager.`);
    } else {
      let r;
      try { r = await fetch('api/presets', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(p) }).then((r) => r.json()); } catch { r = { error: 'le serveur ne répond pas' }; }
      if (r.error) return status('Enregistrement impossible : ' + r.error);
      courant = { ...p, source: 'mine' };
      status(`Preset « ${p.name} » enregistré dans presets/${r.file}.`);
    }
    modifie = false; titre = { nom: p.name, desc: p.description };
    $('sauverNom').value = ''; $('sauverDesc').value = '';
    dlg.close(); surListe();
    signature = ''; actualiser();
  };

  // ---------- Export / import ----------
  const slugify = (t) => String(t).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60) || 'reglage';
  $('exporter').onclick = async () => {
    const p = actuel();
    if (courant?.description) p.description = courant.description;
    const json = JSON.stringify(p, null, 2) + '\n';
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
    a.download = slugify(p.name) + '.json';
    a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    let copie = false;
    try { await navigator.clipboard.writeText(json); copie = true; } catch { /* presse-papiers refusé : le fichier suffit */ }
    status(`Réglage exporté dans ${a.download}${copie ? ' et copié dans le presse-papiers' : ''}.`);
  };

  // Adresse -> fichiers à lire : gist (via l'API GitHub), fichier brut, ou fichier d'un dépôt GitHub.
  // Un gist peut contenir plusieurs presets ; un lien « …#file-nom-json » désigne l'un d'eux.
  async function fetchPresetFiles(url) {
    const u = new URL(url);
    const gist = u.hostname === 'gist.github.com' && u.pathname.match(/^\/(?:[^/]+\/)?([0-9a-f]{20,})/i);
    if (gist) {
      const r = await fetch('https://api.github.com/gists/' + gist[1]);
      if (!r.ok) throw new Error(r.status === 404 ? 'gist introuvable (est-il bien public ou « secret » avec ce lien ?)' : 'GitHub a répondu ' + r.status);
      let files = Object.values((await r.json()).files || {});
      const json = files.filter((f) => /\.json$/i.test(f.filename));
      if (json.length) files = json;
      const ancre = u.hash.slice(1).toLowerCase();
      const vise = ancre && files.find((f) => 'file-' + f.filename.toLowerCase().replace(/[^a-z0-9]+/g, '-') === ancre);
      if (vise) files = [vise];
      if (!files.length) throw new Error('ce gist ne contient aucun fichier');
      return Promise.all(files.map(async (f) => ({ text: f.truncated ? await (await fetch(f.raw_url)).text() : f.content, origin: f.filename })));
    }
    if (u.hostname === 'github.com' && u.pathname.includes('/blob/')) {
      u.hostname = 'raw.githubusercontent.com'; u.pathname = u.pathname.replace('/blob/', '/');
    }
    const r = await fetch(u);
    if (!r.ok) throw new Error('le serveur a répondu ' + r.status);
    return [{ text: await r.text(), origin: u.hostname }];
  }
  // Fichiers -> presets valides. Un fichier peut contenir un preset ou une liste de presets.
  function presetsFrom(files) {
    const ok = [], ko = [];
    for (const { text, origin } of files) {
      let data;
      try { data = JSON.parse(text); } catch (e) { ko.push(`${origin} : JSON invalide (${e.message})`); continue; }
      for (const p of Array.isArray(data) ? data : [data]) {
        const { file, mtime, source, ...clean } = p || {};
        const errs = K.validatePreset(clean);
        if (errs.length) ko.push(`${origin}${clean.name ? ' (' + clean.name + ')' : ''} : ${errs[0]}`);
        else ok.push({ preset: clean, origin });
      }
    }
    return { ok, ko };
  }
  function importerPreset({ preset, origin }, { envoyer = true } = {}) {
    dlg.close();
    charger({ ...preset, source: 'import' }, { envoyer });
    $('sauverNom').value = preset.name; $('sauverDesc').value = preset.description || '';
    status(`Preset « ${preset.name} » importé depuis ${origin}.${envoyer ? '' : ' « Envoyer au piano » l’applique.'} « Enregistrer ce réglage » le garde dans vos presets.`);
  }
  let aChoisir = [];
  function importer(files, opts) {
    const { ok, ko } = presetsFrom(files);
    const ignores = ko.length ? ` ${ko.length} ignoré${ko.length > 1 ? 's' : ''} : ${ko.join(' ; ')}` : '';
    aChoisir = ok.length > 1 ? ok : [];
    $('choixImport').innerHTML = aChoisir.map(({ preset, origin }, i) => `<li><button class="preset" type="button" data-import="${i}"><b>${esc(preset.name)}</b><span>${esc(preset.description || origin)}</span></button></li>`).join('');
    $('choixImport').hidden = !aChoisir.length;
    if (!ok.length) throw new Error(ko.join(' ; ') || 'aucun preset trouvé');
    if (ok.length === 1) { importerPreset(ok[0], opts); if (ignores) status($('statut').textContent + ignores); return; }
    if (!dlg.open) ouvrir();
    $('blocImporter').open = true; $('choixImport').scrollIntoView({ block: 'nearest' });
    status(`${ok.length} presets trouvés : choisissez-en un sous « Importer un preset ».${ignores}`);
  }
  $('choixImport').addEventListener('click', (e) => { const b = e.target.closest('[data-import]'); if (b) importerPreset(aChoisir[+b.dataset.import]); });
  $('formImporter').onsubmit = async (e) => {
    e.preventDefault();
    const src = $('importSource').value.trim();
    try {
      importer(/^https?:\/\//i.test(src) ? await fetchPresetFiles(src) : [{ text: src, origin: 'le texte collé' }]);
      $('importSource').value = '';
    } catch (err) { status('Import impossible : ' + err.message); }
  };
  $('importFichierBtn').onclick = () => $('importFichier').click();
  $('importFichier').onchange = async (e) => {
    const f = e.target.files[0]; if (!f) return;
    try { importer([{ text: await f.text(), origin: f.name }]); } catch (err) { status('Import impossible : ' + err.message); }
    e.target.value = '';
  };

  if (STATIQUE) $('titreMiens').textContent = 'Mes presets (dans ce navigateur)';
  // Le skill se télécharge depuis le site publié ; la version locale renvoie vers lui.
  else $('lienSkill').href = 'https://owulveryck.github.io/kawai-ca99/kawai-preset-skill.zip';

  return {
    actuel, actualiser, ouvrir,
    infos: () => ({ ...titre, modifie }),
    marquerModifie() { modifie = true; },
    // Les valeurs affichées ne viennent plus d'un preset (lues sur le piano).
    detacher(nom, desc) { courant = null; modifie = false; titre = { nom, desc }; renderListe(); },
    // Lien de partage : le preset s'affiche ; il ne part au piano que sur demande.
    importerLien: (url) => fetchPresetFiles(url).then((files) => importer(files, { envoyer: false })).catch((err) => status('Import du lien impossible : ' + err.message)),
  };
}
