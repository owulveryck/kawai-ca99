// Serveur local du réglage Kawai CA99.
//   http://localhost:8000/       interface de réglage (web/index.html)
//   http://localhost:8000/lab    Kawai MIDI Lab (journal MIDI brut)
//   GET  /verovio/<version>/…   Verovio (gravure dans la page), récupéré au premier usage par tools/verovio.mjs
//   GET  /api/presets            liste des presets : presets/*.json + presets d'usine Kawai
//   POST /api/presets            enregistre un preset dans presets/<nom>.json
//   PUT|DELETE /api/enregistrements/<id>.mid   copie sur disque des prises de l'enregistreur (enregistrements/)
//   POST /api/partition  { smf (base64), options, titre, format: 'svg'|'pdf' } -> partition gravée par lilypond
//                        (le .ly est produit ici par web/lissage.js et web/lilypond.js, jamais reçu du navigateur :
//                        LilyPond exécute le code Scheme qu'un .ly peut contenir)
//   GET  /api/partitions         morceaux du dossier partitions/ : .ly déposés là, et partitions préparées
//   GET  /api/partitions/lire?nom=…      la partition préparée
//   POST /api/partitions/preparer {nom}  la prépare (tools/preparer.mjs), à partir du seul .ly déjà sur le disque
//   POST /log                    journal des événements de la page -> lab-events.log
// Écoute uniquement sur 127.0.0.1. Port : variable PORT (8000 par défaut, transféré par ChromeOS).
const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');
const { execFile } = require('child_process');

const PORT = +process.env.PORT || 8000;
const DIR = __dirname;
const PRESETS = path.join(DIR, 'presets');
const LOG = path.join(DIR, 'lab-events.log');
const PRISES = path.join(DIR, 'enregistrements');
const PARTITIONS = path.join(DIR, 'partitions');
const TYPES = { '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8', '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8', '.css': 'text/css; charset=utf-8' };
const STATIC = {
  '/': 'web/index.html',
  '/style.css': 'web/style.css',
  '/outils.js': 'web/outils.js',
  '/etat.js': 'web/etat.js',
  '/planches.js': 'web/planches.js',
  '/piano.js': 'web/piano.js',
  '/reglages.js': 'web/reglages.js',
  '/presets.js': 'web/presets.js',
  '/ca99.svg': 'web/ca99.svg',
  '/kawai-ca99.js': 'web/kawai-ca99.js',
  '/enregistreur.js': 'web/enregistreur.js',
  '/partition.js': 'web/partition.js',
  '/studio.js': 'web/studio.js',
  '/suivi.js': 'web/suivi.js',
  '/lecteur.js': 'web/lecteur.js',
  '/tetes.js': 'web/tetes.js',
  '/justesse.js': 'web/justesse.js',
  '/corrections.js': 'web/corrections.js',
  '/partition-midi.js': 'web/partition-midi.js',
  '/midi-bluetooth.js': 'web/midi-bluetooth.js',
  '/midi-fichier.js': 'web/midi-fichier.js',
  '/lissage.js': 'web/lissage.js',
  '/lilypond.js': 'web/lilypond.js',
  '/gravure.js': 'web/gravure.js',
  '/mei.js': 'web/mei.js',
  '/favicon.svg': 'web/favicon.svg',
  '/apple-touch-icon.png': 'web/apple-touch-icon.png',
  '/lab': 'kawai-midi-lab.html',
  '/data/touch-curves.json': 'data/touch-curves.json',
};

const send = (res, code, body, type = 'application/json; charset=utf-8') =>
  res.writeHead(code, { 'Content-Type': type, 'Cache-Control': 'no-store' }).end(body);
const readBody = (req, max = 1e6) => new Promise((ok, ko) => {
  let b = '';
  req.on('data', (c) => { b += c; if (b.length > max) { ko(new Error('trop volumineux')); req.destroy(); } });
  req.on('end', () => ok(b));
});
const readRaw = (req, max = 32e6) => new Promise((ok, ko) => {
  const parts = []; let n = 0;
  req.on('data', (c) => { n += c.length; if (n > max) { ko(new Error('trop volumineux')); req.destroy(); } else parts.push(c); });
  req.on('end', () => ok(Buffer.concat(parts)));
});
const slug = (s) => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60) || 'preset';

function listPresets() {
  fs.mkdirSync(PRESETS, { recursive: true });
  const mine = fs.readdirSync(PRESETS).filter((f) => f.endsWith('.json')).sort().flatMap((f) => {
    try {
      const p = JSON.parse(fs.readFileSync(path.join(PRESETS, f), 'utf8'));
      return [{ ...p, file: f, source: p.source || 'mine', mtime: fs.statSync(path.join(PRESETS, f)).mtimeMs }];
    } catch (e) { return [{ file: f, name: f, error: 'JSON illisible : ' + e.message, source: 'mine' }]; }
  });
  const kawai = JSON.parse(fs.readFileSync(path.join(DIR, 'data/kawai-vt-presets.json'), 'utf8'));
  return [...mine.sort((a, b) => (b.mtime || 0) - (a.mtime || 0)), ...kawai];
}

// Options de lissage acceptées du navigateur : vérifiées une à une, le reste est ignoré.
function optionsSures(o = {}) {
  const s = {};
  if (typeof o.mesure === 'string' && /^\s*\d{1,2}\/\d{1,2}(\s+\d{1,2}\/\d{1,2})*\s*$/.test(o.mesure)) s.mesure = o.mesure.trim();
  if (typeof o.tonalite === 'string' && /^[a-g](is|es|s)?\s+(majeur|mineur)$/i.test(o.tonalite.trim())) s.tonalite = o.tonalite.trim();
  if ([4, 8, 16].includes(o.tatum)) s.tatum = o.tatum;
  if (typeof o.hesitation === 'number' && o.hesitation > 0 && o.hesitation < 100) s.hesitation = o.hesitation;
  if (Number.isInteger(o.partage) && o.partage > 20 && o.partage < 109) s.partage = o.partage;
  return s;
}
async function graver({ smf, options, titre, format }) {
  const [{ lireSmf }, { lisser }, { versLilypond }] = await Promise.all(['midi-fichier', 'lissage', 'lilypond'].map((m) => import(`./web/${m}.js`)));
  const partition = lisser(lireSmf(Buffer.from(String(smf), 'base64')).evenements, optionsSures(options));
  const ly = versLilypond(partition, { titre: String(titre || '').slice(0, 200) });
  const dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'partition-'));
  try {
    fs.writeFileSync(path.join(dossier, 'partition.ly'), ly);
    const args = format === 'pdf' ? ['--pdf'] : ['-dbackend=svg', '-dno-point-and-click'];
    await new Promise((ok, ko) => execFile('lilypond', ['-l', 'WARNING', ...args, '-o', path.join(dossier, 'partition'), path.join(dossier, 'partition.ly')], { timeout: 120000 }, (e, _o, err) => (e ? ko(new Error(e.code === 'ENOENT' ? 'lilypond n’est pas installé' : String(err || e.message).slice(0, 2000))) : ok())));
    if (format === 'pdf') return { pdf: fs.readFileSync(path.join(dossier, 'partition.pdf')) };
    const pages = fs.readdirSync(dossier).filter((f) => f.endsWith('.svg')).sort((a, b) => (parseInt(a.match(/(\d+)\.svg$/)?.[1] || 0) - parseInt(b.match(/(\d+)\.svg$/)?.[1] || 0))).map((f) => fs.readFileSync(path.join(dossier, f), 'utf8'));
    return { pages };
  } finally { fs.rmSync(dossier, { recursive: true, force: true }); }
}

// Partitions qui suivent le jeu. Un nom n'est accepté que s'il figure dans cette liste.
function listPartitions() {
  let fichiers = [];
  try { fichiers = fs.readdirSync(PARTITIONS); } catch { return []; }
  const date = (f) => { try { return fs.statSync(path.join(PARTITIONS, f)).mtimeMs; } catch { return 0; } };
  const noms = new Set(fichiers.flatMap((f) => f.match(/^([^.].*?)(?:\.ly|\.partition\.json)$/)?.[1] ?? []));
  return [...noms].sort().flatMap((nom) => {
    const source = date(nom + '.ly'), faite = date(nom + '.partition.json');
    return source || faite ? [{ nom, prete: faite > 0 && faite >= source, date: faite }] : [];
  });
}
const preparations = new Map(); // une seule à la fois par morceau
function preparer(nom) {
  if (!preparations.has(nom)) {
    preparations.set(nom, new Promise((ok, ko) => execFile(process.execPath, [path.join(DIR, 'tools/preparer.mjs'), path.join(PARTITIONS, nom + '.ly'), '-o', path.join(PARTITIONS, nom + '.partition.json')], { timeout: 600000 },
      (e, _o, err) => (e ? ko(new Error(String(err || e.message).trim().slice(0, 2000))) : ok()))).finally(() => preparations.delete(nom)));
  }
  return preparations.get(nom);
}

http.createServer(async (req, res) => {
  const url = req.url.split('?')[0];
  try {
    if (req.method === 'POST' && url === '/log') {
      const body = await readBody(req);
      fs.appendFile(LOG, new Date().toISOString() + ' ' + body.replace(/\n/g, ' ') + '\n', () => {});
      return res.writeHead(204).end();
    }
    const prise = url.match(/^\/api\/enregistrements\/([\w-]{1,80})\.mid$/);
    if (prise && req.method === 'PUT') {
      const buf = await readRaw(req);
      if (buf.subarray(0, 4).toString('latin1') !== 'MThd') return send(res, 400, JSON.stringify({ error: 'pas un fichier MIDI' }));
      fs.mkdirSync(PRISES, { recursive: true });
      fs.writeFileSync(path.join(PRISES, prise[1] + '.mid'), buf);
      return res.writeHead(204).end();
    }
    if (prise && req.method === 'DELETE') { fs.rmSync(path.join(PRISES, prise[1] + '.mid'), { force: true }); return res.writeHead(204).end(); }
    if (req.method === 'POST' && url === '/api/partition') {
      // JSON exigé : un autre site ne peut pas l'envoyer à localhost sans requête préalable (CORS), que ce serveur refuse.
      if (!/^application\/json/.test(req.headers['content-type'] || '')) return send(res, 415, JSON.stringify({ error: 'JSON attendu' }));
      if (req.headers.origin && req.headers.origin !== `http://${req.headers.host}`) return send(res, 403, JSON.stringify({ error: 'origine refusée' }));
      const demande = JSON.parse(await readBody(req, 20e6));
      try {
        const r = await graver(demande);
        if (r.pdf) return send(res, 200, r.pdf, 'application/pdf');
        return send(res, 200, JSON.stringify(r));
      } catch (e) { return send(res, 422, JSON.stringify({ error: e.message })); }
    }
    if (req.method === 'GET' && url === '/api/partitions') return send(res, 200, JSON.stringify(listPartitions()));
    if (req.method === 'GET' && url === '/api/partitions/lire') {
      const nom = new URL(req.url, 'http://localhost').searchParams.get('nom');
      const p = listPartitions().find((x) => x.nom === nom && x.date);
      return p ? send(res, 200, fs.readFileSync(path.join(PARTITIONS, nom + '.partition.json'))) : send(res, 404, JSON.stringify({ error: 'partition introuvable' }));
    }
    if (req.method === 'POST' && url === '/api/partitions/preparer') {
      // Mêmes gardes que /api/partition : un autre site ne doit pas pouvoir lancer LilyPond.
      if (!/^application\/json/.test(req.headers['content-type'] || '')) return send(res, 415, JSON.stringify({ error: 'JSON attendu' }));
      if (req.headers.origin && req.headers.origin !== `http://${req.headers.host}`) return send(res, 403, JSON.stringify({ error: 'origine refusée' }));
      const { nom } = JSON.parse(await readBody(req));
      if (!listPartitions().some((x) => x.nom === nom) || !fs.existsSync(path.join(PARTITIONS, nom + '.ly'))) return send(res, 404, JSON.stringify({ error: 'fichier .ly introuvable dans partitions/' }));
      try { await preparer(nom); } catch (e) { return send(res, 422, JSON.stringify({ error: e.message })); }
      return send(res, 200, JSON.stringify(listPartitions().find((x) => x.nom === nom)));
    }
    if (req.method === 'GET' && url === '/api/presets') return send(res, 200, JSON.stringify(listPresets()));
    if (req.method === 'POST' && url === '/api/presets') {
      const p = JSON.parse(await readBody(req));
      if (!p || !p.name) return send(res, 400, JSON.stringify({ error: 'name manquant' }));
      const { file, mtime, source, ...clean } = p;
      const name = slug(p.name) + '.json';
      fs.mkdirSync(PRESETS, { recursive: true });
      fs.writeFileSync(path.join(PRESETS, name), JSON.stringify({ ...clean, source: 'mine' }, null, 2) + '\n');
      return send(res, 200, JSON.stringify({ file: name }));
    }
    if (req.method === 'GET' && /^\/fonts\/[\w.-]+$/.test(url)) {
      const f = path.join(DIR, 'web', url);
      if (fs.existsSync(f)) return send(res, 200, fs.readFileSync(f), TYPES[path.extname(f)] || 'application/octet-stream');
    }
    // Verovio (gravure dans la page) : téléchargé au premier usage par tools/verovio.mjs dans vendor/.
    const vrv = url.match(/^\/verovio\/([\d.]+)\/(verovio(?:-module)?\.mjs)$/);
    if (req.method === 'GET' && vrv) {
      const { obtenirVerovio, VERSION } = await import('./tools/verovio.mjs');
      if (vrv[1] !== VERSION) return send(res, 404, 'introuvable', 'text/plain; charset=utf-8');
      const f = path.join(await obtenirVerovio(), vrv[2]);
      return send(res, 200, fs.readFileSync(f), TYPES['.mjs']);
    }
    if (req.method === 'GET' && STATIC[url]) {
      const f = path.join(DIR, STATIC[url]);
      return send(res, 200, fs.readFileSync(f), TYPES[path.extname(f)] || 'application/octet-stream');
    }
    send(res, 404, 'introuvable', 'text/plain; charset=utf-8');
  } catch (e) {
    send(res, 500, JSON.stringify({ error: e.message }));
  }
}).listen(PORT, '127.0.0.1', () => console.log('Réglage Kawai CA99 : http://localhost:' + PORT + '/  (Lab : /lab)'));
