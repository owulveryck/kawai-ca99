// Récupère Verovio (gravure MEI -> SVG en WebAssembly, LGPL-3.0) dans vendor/verovio/<version>/ :
// le paquet npm à une version figée, vérifié par son empreinte SHA-256, dont on ne garde que les deux
// fichiers utiles au navigateur. server.js les sert sous /verovio/ ; tools/build-static.mjs les copie.
// Usage : node tools/verovio.mjs        (ne fait rien si les fichiers sont déjà là)
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

export const VERSION = '6.5.0';
const SHA256 = '47c1d295933a4997390146efc1d6a846f5fab916e88af70b8c2d2b559df23ee9';
const FICHIERS = ['package/dist/verovio-module.mjs', 'package/dist/verovio.mjs', 'package/package.json'];
const RACINE = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
export const DOSSIER = path.join(RACINE, 'vendor', 'verovio', VERSION);

export async function obtenirVerovio() {
  if (fs.existsSync(path.join(DOSSIER, 'verovio-module.mjs'))) return DOSSIER;
  const url = `https://registry.npmjs.org/verovio/-/verovio-${VERSION}.tgz`;
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${url} : ${r.status}`);
  const tgz = Buffer.from(await r.arrayBuffer());
  const empreinte = crypto.createHash('sha256').update(tgz).digest('hex');
  if (empreinte !== SHA256) throw new Error(`verovio-${VERSION}.tgz : empreinte ${empreinte}, attendue ${SHA256}`);
  // Archive tar (blocs de 512 octets) : en-tête (nom, taille en octal), puis le contenu.
  const tar = zlib.gunzipSync(tgz);
  fs.mkdirSync(DOSSIER, { recursive: true });
  for (let p = 0; p + 512 <= tar.length; ) {
    const nom = tar.toString('utf8', p, p + 100).replace(/\0.*$/s, '');
    if (!nom) break;
    const taille = parseInt(tar.toString('utf8', p + 124, p + 136).replace(/\0.*$/s, '').trim() || '0', 8);
    if (FICHIERS.includes(nom)) fs.writeFileSync(path.join(DOSSIER, path.basename(nom)), tar.subarray(p + 512, p + 512 + taille));
    p += 512 + Math.ceil(taille / 512) * 512;
  }
  for (const f of FICHIERS) if (!fs.existsSync(path.join(DOSSIER, path.basename(f)))) throw new Error(`${f} absent de l'archive`);
  return DOSSIER;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  console.log(`Verovio ${VERSION} : ${path.relative(process.cwd(), await obtenirVerovio())}`);
}
