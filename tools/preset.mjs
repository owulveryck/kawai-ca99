#!/usr/bin/env node
// Outil des presets Kawai CA99 (même module que l'interface : web/kawai-ca99.js).
//   node tools/preset.mjs params              liste des paramètres, valeurs et plages
//   node tools/preset.mjs validate <f.json>…  vérifie un ou plusieurs presets
//   node tools/preset.mjs sysex <f.json>      affiche les messages SysEx que l'interface enverra
import fs from 'fs';
import * as K from '../web/kawai-ca99.js';

const [cmd, ...files] = process.argv.slice(2);
const read = (f) => JSON.parse(fs.readFileSync(f, 'utf8'));

if (cmd === 'params') {
  console.log('Sons :', K.SOUNDS.map((s) => s.name).join(' | '));
  console.log('Réverbération : on true/false, type', K.REVERB_TYPES.map((t) => t.value).join(' | '), ', depth 0…127\n');
  for (const g of K.GROUPS) {
    console.log(`## ${g.label}`);
    for (const p of K.PARAMS.filter((p) => p.group === g.id)) {
      const range = p.kind === 'level' ? `${p.min === 0 ? '0 (Off)' : p.min}…${p.max}${p.default !== undefined ? `, usine ${p.default}` : ''}`
        : p.kind === 'temperament' ? `{ "type": ${p.options.map((o) => o.value).join(' | ')}, "key": ${p.keys.join(' | ')} }`
        : p.options.map((o) => o.value).join(' | ');
      const flag = p.renderingOnly ? ' [SK-EX Rendering seulement]' : p.renderingHidden ? ' [absent sur SK-EX Rendering]' : '';
      console.log(`- ${p.id} (${p.label})${flag} : ${range}\n    ${p.help}`);
    }
    console.log('');
  }
} else if (cmd === 'validate' && files.length) {
  let bad = 0;
  for (const f of files) {
    let errs;
    try { errs = K.validatePreset(read(f)); } catch (e) { errs = ['JSON illisible : ' + e.message]; }
    if (errs.length) { bad++; console.log(`✗ ${f}\n  - ${errs.join('\n  - ')}`); } else console.log(`✓ ${f}`);
  }
  process.exit(bad ? 1 : 0);
} else if (cmd === 'sysex' && files.length === 1) {
  try { console.log(K.presetMessages(read(files[0])).map(K.hex).join('\n')); }
  catch (e) { console.error(e.message); process.exit(1); }
} else {
  console.error('usage : node tools/preset.mjs params | validate <fichier.json>… | sysex <fichier.json>');
  process.exit(2);
}
