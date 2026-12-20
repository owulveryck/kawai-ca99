// Serveur local du réglage Kawai CA99.
//   http://localhost:8000/       interface de réglage (web/index.html)
//   http://localhost:8000/lab    Kawai MIDI Lab (journal MIDI brut)
//   GET  /api/presets            liste des presets : presets/*.json + presets d'usine Kawai
//   POST /api/presets            enregistre un preset dans presets/<nom>.json
//   PUT|DELETE /api/enregistrements/<id>.mid   copie sur disque des prises de l'enregistreur (enregistrements/)
//   POST /log                    journal des événements de la page -> lab-events.log
// Écoute uniquement sur 127.0.0.1. Port : variable PORT (8000 par défaut, transféré par ChromeOS).
const http = require('http');
const fs = require('fs');
const path = require('path');

const PORT = +process.env.PORT || 8000;
const DIR = __dirname;
const PRESETS = path.join(DIR, 'presets');
const LOG = path.join(DIR, 'lab-events.log');
const PRISES = path.join(DIR, 'enregistrements');
const TYPES = { '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8', '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8', '.css': 'text/css; charset=utf-8' };
const STATIC = {
  '/': 'web/index.html',
  '/kawai-ca99.js': 'web/kawai-ca99.js',
  '/platine.js': 'web/platine.js',
  '/midi-fichier.js': 'web/midi-fichier.js',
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
    if (req.method === 'GET' && STATIC[url]) {
      const f = path.join(DIR, STATIC[url]);
      return send(res, 200, fs.readFileSync(f), TYPES[path.extname(f)] || 'application/octet-stream');
    }
    send(res, 404, 'introuvable', 'text/plain; charset=utf-8');
  } catch (e) {
    send(res, 500, JSON.stringify({ error: e.message }));
  }
}).listen(PORT, '127.0.0.1', () => console.log('Réglage Kawai CA99 : http://localhost:' + PORT + '/  (Lab : /lab)'));
