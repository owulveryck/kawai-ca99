// Construit la version statique de l'interface (pour GitHub Pages) dans dist/ :
//   index.html (marqué <meta name="kawai-statique">), les modules de web/ (réglage, enregistreur,
//   lissage, partition), verovio/<version>/ (gravure, tools/verovio.mjs), data/touch-curves.json,
//   presets.json = presets/*.json + presets d'usine Kawai,
//   kawai-preset-skill.zip = le skill Claude kawai-preset, autonome (avec scripts/kawai-ca99.js).
// Sans serveur, les presets enregistrés depuis la page vont dans le stockage local du navigateur.
// Usage : node tools/build-static.mjs [dossier de sortie]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import zlib from 'node:zlib';
import crypto from 'node:crypto';
import { validatePreset, FACTORY_VT } from '../web/kawai-ca99.js';
import { obtenirVerovio, VERSION as VERSION_VEROVIO } from './verovio.mjs';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.resolve(process.argv[2] || path.join(ROOT, 'dist'));
const r = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');

fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(path.join(OUT, 'data'), { recursive: true });

// GitHub Pages laisse les navigateurs garder chaque fichier 10 minutes en cache : sans empreinte,
// une nouvelle page peut tourner avec l'ancien module. Chaque fichier chargé par la page porte donc
// l'empreinte de son contenu (?v=…), et la page elle-même, qui les cite, change avec eux.
const empreinte = (...fichiers) => crypto.createHash('sha256').update(fichiers.map((f) => fs.readFileSync(path.join(ROOT, f))).join('\0')).digest('hex').slice(0, 10);
const v = {
  courbes: empreinte('data/touch-curves.json'),
  presets: empreinte('data/kawai-vt-presets.json', ...fs.readdirSync(path.join(ROOT, 'presets')).filter((f) => f.endsWith('.json')).sort().map((f) => 'presets/' + f)),
  polices: empreinte('web/fonts/fonts.css'),
  style: empreinte('web/style.css'),
  ca99: empreinte('web/ca99.svg'),
};
const remplacer = (texte, origine, paires) => {
  for (const [avant, apres] of paires) {
    if (texte.split(avant).length !== 2) throw new Error(`${origine} : « ${avant} » doit apparaître exactement une fois`);
    texte = texte.replace(avant, apres);
  }
  return texte;
};
let html = remplacer(r('web/index.html'), 'web/index.html', [
  ['<meta charset="utf-8">', '<meta charset="utf-8">\n<meta name="kawai-statique" content="1">'],
  ['href="fonts/fonts.css"', `href="fonts/fonts.css?v=${v.polices}"`],
  ['href="style.css"', `href="style.css?v=${v.style}"`],
]);
// Modules : chaque import './x.js' devient './x.js?v=<empreinte du module tel que publié>'. Les empreintes
// se calculent des feuilles vers la racine : un module change d'adresse dès qu'un module qu'il importe change.
const MODULES = ['kawai-ca99.js', 'outils.js', 'etat.js', 'planches.js', 'midi-bluetooth.js', 'piano.js', 'reglages.js', 'presets.js', 'midi-fichier.js', 'lissage.js', 'gravure.js', 'lilypond.js', 'mei.js', 'enregistreur.js', 'partition.js', 'suivi.js', 'tetes.js', 'justesse.js', 'corrections.js', 'partition-midi.js', 'lecteur.js', 'studio.js'];
const publie = {};
const versionner = (texte, origine) => texte.replace(/from '\.\/([\w-]+\.js)'/g, (m, f) => {
  if (!publie[f]) throw new Error(`${origine} importe ${f}, absent de MODULES ou importé avant d'être publié`);
  return `from './${f}?v=${publie[f].v}'`;
});
for (const f of MODULES) {
  let texte = versionner(r('web/' + f), f);
  if (f === 'presets.js') texte = remplacer(texte, 'web/presets.js', [["fetch('presets.json')", `fetch('presets.json?v=${v.presets}')`]]);
  if (f === 'etat.js') texte = remplacer(texte, 'web/etat.js', [["fetch('data/touch-curves.json')", `fetch('data/touch-curves.json?v=${v.courbes}')`]]);
  publie[f] = { texte, v: crypto.createHash('sha256').update(texte).digest('hex').slice(0, 10) };
  fs.writeFileSync(path.join(OUT, f), texte);
}
html = versionner(html, 'web/index.html').replaceAll('src="ca99.svg"', `src="ca99.svg?v=${v.ca99}"`);
// Verovio, sous un chemin qui porte sa version (la page l'importe à la demande).
if (!publie['partition.js'].texte.includes(`VEROVIO = '${VERSION_VEROVIO}'`)) throw new Error(`web/partition.js n'attend pas Verovio ${VERSION_VEROVIO} (tools/verovio.mjs)`);
const sourceVerovio = await obtenirVerovio();
fs.mkdirSync(path.join(OUT, 'verovio', VERSION_VEROVIO), { recursive: true });
for (const f of ['verovio-module.mjs', 'verovio.mjs']) fs.copyFileSync(path.join(sourceVerovio, f), path.join(OUT, 'verovio', VERSION_VEROVIO, f));
fs.writeFileSync(path.join(OUT, 'index.html'), html);
fs.copyFileSync(path.join(ROOT, 'data/touch-curves.json'), path.join(OUT, 'data/touch-curves.json'));
fs.cpSync(path.join(ROOT, 'web/fonts'), path.join(OUT, 'fonts'), { recursive: true });
for (const f of ['style.css', 'ca99.svg', 'favicon.svg', 'apple-touch-icon.png']) fs.copyFileSync(path.join(ROOT, 'web', f), path.join(OUT, f));

const mine = fs.readdirSync(path.join(ROOT, 'presets')).filter((f) => f.endsWith('.json')).sort().map((f) => {
  const p = JSON.parse(r('presets/' + f));
  const errs = validatePreset(p);
  if (errs.length) throw new Error(`presets/${f} : ${errs.join(' ; ')}`);
  return { ...p, file: f, source: p.source || 'mine' };
});
const kawai = JSON.parse(r('data/kawai-vt-presets.json'));
fs.writeFileSync(path.join(OUT, 'presets.json'), JSON.stringify([...mine, ...kawai]));
fs.writeFileSync(path.join(OUT, '.nojekyll'), '');

// Le réglage d'usine du module doit être celui des presets Kawai.
const usine = kawai.find((p) => p.source === 'kawai')?.vt || {};
for (const [k, v] of Object.entries(usine)) {
  if (JSON.stringify(v) !== JSON.stringify(FACTORY_VT[k])) throw new Error(`FACTORY_VT.${k} diffère de data/kawai-vt-presets.json`);
}

// Skill téléchargeable : dossier kawai-preset/ zippé.
const SKILL = '.claude/skills/kawai-preset';
const skillFiles = [
  ['kawai-preset/SKILL.md', r(SKILL + '/SKILL.md')],
  ['kawai-preset/reference.md', r(SKILL + '/reference.md')],
  ['kawai-preset/scripts/preset.mjs', r(SKILL + '/scripts/preset.mjs')],
  ['kawai-preset/scripts/kawai-ca99.js', r('web/kawai-ca99.js')],
  ['kawai-preset/LICENSE', r('LICENSE')],
];
fs.writeFileSync(path.join(OUT, 'kawai-preset-skill.zip'), zip(skillFiles));

// Zip minimal (deflate), sans dépendance. Date fixe : le zip ne change que si son contenu change.
function zip(files) {
  const local = [], central = [];
  let offset = 0;
  const DOS_TIME = 0, DOS_DATE = (2026 - 1980) << 9 | 1 << 5 | 1;
  for (const [name, text] of files) {
    const data = Buffer.from(text), packed = zlib.deflateRawSync(data), nameBuf = Buffer.from(name);
    const crc = zlib.crc32(data);
    const head = Buffer.alloc(30);
    head.writeUInt32LE(0x04034b50, 0); head.writeUInt16LE(20, 4); head.writeUInt16LE(0x0800, 6); head.writeUInt16LE(8, 8);
    head.writeUInt16LE(DOS_TIME, 10); head.writeUInt16LE(DOS_DATE, 12); head.writeUInt32LE(crc, 14);
    head.writeUInt32LE(packed.length, 18); head.writeUInt32LE(data.length, 22); head.writeUInt16LE(nameBuf.length, 26);
    local.push(head, nameBuf, packed);
    const c = Buffer.alloc(46);
    c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(20, 4); c.writeUInt16LE(20, 6); c.writeUInt16LE(0x0800, 8); c.writeUInt16LE(8, 10);
    c.writeUInt16LE(DOS_TIME, 12); c.writeUInt16LE(DOS_DATE, 14); c.writeUInt32LE(crc, 16);
    c.writeUInt32LE(packed.length, 20); c.writeUInt32LE(data.length, 24); c.writeUInt16LE(nameBuf.length, 28);
    c.writeUInt32LE(offset, 42);
    central.push(c, nameBuf);
    offset += head.length + nameBuf.length + packed.length;
  }
  const cd = Buffer.concat(central), end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(files.length, 8); end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(offset, 16);
  return Buffer.concat([...local, cd, end]);
}

console.log(`Version statique dans ${path.relative(process.cwd(), OUT) || '.'} : ${mine.length} presets + ${kawai.length} presets Kawai.`);
