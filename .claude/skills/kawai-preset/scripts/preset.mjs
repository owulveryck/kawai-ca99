#!/usr/bin/env node
// Outil des presets Kawai CA99 (même module que l'interface : kawai-ca99.js).
//   node preset.mjs params              liste des paramètres, valeurs et plages
//   node preset.mjs complete <f.json>…  complète un preset : tout paramètre absent prend sa valeur d'usine
//   node preset.mjs validate <f.json>…  vérifie un ou plusieurs presets
//   node preset.mjs sysex <f.json>      affiche les messages SysEx que l'interface enverra
// Dans le skill téléchargé, kawai-ca99.js est à côté de ce fichier ; dans le dépôt, c'est web/kawai-ca99.js.
import fs from 'fs';
const K = await import('./kawai-ca99.js').catch(() => import('../../../../web/kawai-ca99.js'));

const [cmd, ...files] = process.argv.slice(2);
const read = (f) => JSON.parse(fs.readFileSync(f, 'utf8'));

if (cmd === 'params') {
  console.log('Sons :', K.SOUNDS.map((s) => s.name).join(' | '));
  console.log('Réverbération : on true/false, type', K.REVERB_TYPES.map((t) => t.value).join(' | '), ', depth 0…127\n');
  for (const g of K.GROUPS) {
    console.log(`## ${g.label}`);
    for (const p of K.PARAMS.filter((p) => p.group === g.id)) {
      const usine = p.id in K.FACTORY_VT ? `, usine ${JSON.stringify(K.FACTORY_VT[p.id]).replace(/"/g, '')}` : '';
      const range = (p.kind === 'level' ? `${p.min === 0 ? '0 (Off)' : p.min}…${p.max}`
        : p.kind === 'temperament' ? `{ "type": ${p.options.map((o) => o.value).join(' | ')}, "key": ${p.keys.join(' | ')} }`
        : p.options.map((o) => o.value).join(' | ')) + usine;
      const flag = p.renderingOnly ? ' [SK-EX Rendering seulement]' : p.renderingHidden ? ' [absent sur SK-EX Rendering]' : '';
      console.log(`- ${p.id} (${p.label})${flag} : ${range}\n    ${p.help}`);
    }
    console.log('');
  }
} else if (cmd === 'complete' && files.length) {
  for (const f of files) {
    fs.writeFileSync(f, JSON.stringify(K.completePreset(read(f)), null, 2) + '\n');
    console.log(`complété : ${f}`);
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
  console.error('usage : node preset.mjs params | complete <fichier.json>… | validate <fichier.json>… | sysex <fichier.json>');
  process.exit(2);
}
