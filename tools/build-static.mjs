// Construit la version statique de l'interface (pour GitHub Pages) dans dist/ :
//   index.html (marqué <meta name="kawai-statique">), kawai-ca99.js, data/touch-curves.json,
//   presets.json = presets/*.json + presets d'usine Kawai.
// Sans serveur, les presets enregistrés depuis la page vont dans le stockage local du navigateur.
// Usage : node tools/build-static.mjs [dossier de sortie]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { validatePreset } from '../web/kawai-ca99.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.resolve(process.argv[2] || path.join(ROOT, 'dist'));
const r = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');

fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(path.join(OUT, 'data'), { recursive: true });

const html = r('web/index.html');
if (!html.includes('<meta charset="utf-8">')) throw new Error('web/index.html : balise meta charset introuvable');
fs.writeFileSync(path.join(OUT, 'index.html'), html.replace('<meta charset="utf-8">', '<meta charset="utf-8">\n<meta name="kawai-statique" content="1">'));
fs.copyFileSync(path.join(ROOT, 'web/kawai-ca99.js'), path.join(OUT, 'kawai-ca99.js'));
fs.copyFileSync(path.join(ROOT, 'data/touch-curves.json'), path.join(OUT, 'data/touch-curves.json'));
fs.cpSync(path.join(ROOT, 'web/fonts'), path.join(OUT, 'fonts'), { recursive: true });

const mine = fs.readdirSync(path.join(ROOT, 'presets')).filter((f) => f.endsWith('.json')).sort().map((f) => {
  const p = JSON.parse(r('presets/' + f));
  const errs = validatePreset(p);
  if (errs.length) throw new Error(`presets/${f} : ${errs.join(' ; ')}`);
  return { ...p, file: f, source: p.source || 'mine' };
});
const kawai = JSON.parse(r('data/kawai-vt-presets.json'));
fs.writeFileSync(path.join(OUT, 'presets.json'), JSON.stringify([...mine, ...kawai]));
fs.writeFileSync(path.join(OUT, '.nojekyll'), '');

console.log(`Version statique dans ${path.relative(process.cwd(), OUT) || '.'} : ${mine.length} presets + ${kawai.length} presets Kawai.`);
