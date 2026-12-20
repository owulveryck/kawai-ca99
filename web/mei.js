// Partition lissée (web/lissage.js) -> MEI (Music Encoding Initiative), le format que grave Verovio.
// Même mise en page que le texte LilyPond (web/gravure.js). Ce que LilyPond calcule seul est écrit
// ici : altérations accidentelles (par mesure et par portée), ligatures (par temps), liaisons de
// prolongation, et notes écrites une octave plus bas sous un 8va.
import { mettreEnPage, epeler, armure as altérationsDeLArmure, VALEUR } from './gravure.js';

const xml = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const ACCID = { '-1': 'f', 0: 'n', 1: 's' };
const CLES = { treble: 'shape="G" line="2"', bass: 'shape="F" line="4"' };

export function versMei(partition, { titre = '', compositeur = '' } = {}) {
  const page = mettreEnPage(partition);
  const { noms, mesures, tonalite, tempo } = page;
  const signe = tonalite.quintes ? `${Math.abs(tonalite.quintes)}${tonalite.quintes > 0 ? 's' : 'f'}` : '0';
  const armure = altérationsDeLArmure(tonalite.quintes);
  let id = 0;
  const nouvelId = (p) => `${p}${++id}`;

  // Pour chaque portée et chaque voix : éléments de chaque mesure, enrichis (identifiants, liaisons,
  // hauteurs écrites). Les altérations se décident ensuite, portée par portée, dans l'ordre du temps.
  const preparer = (p) => {
    const couches = p.tenues ? (p.tenuesEnHaut ? [p.tenues, p.voix] : [p.voix, p.tenues]) : [p.voix];
    return couches.map((parMesure, ic) => {
      const espaces = p.tenues && parMesure === p.tenues;
      const enrichir = (e, im) => {
        if (e.triolet) return { ...e, triolet: e.triolet.map((x) => enrichir(x, im)) };
        if (!e.notes) return { ...e, espace: espaces };
        return { ...e, id: nouvelId('n'), hauteurs: e.notes.map((midi) => { const n = epeler(midi, noms); return { ...n, midi, ecrite: n.octave - (p.ottavas[im] ? 1 : 0) }; }) };
      };
      const mesuresC = parMesure.map((els, im) => els.map((e) => enrichir(e, im)));
      // Liaisons, note par note : seules les hauteurs présentes des deux côtés se lient.
      const suite = mesuresC.flat().flatMap((e) => (e.triolet ? e.triolet : [e]));
      suite.forEach((a, k) => {
        const b = suite[k + 1];
        if (!a.lie || !a.hauteurs || !b?.hauteurs) return;
        for (const h of a.hauteurs) if (b.hauteurs.some((x) => x.midi === h.midi)) h.tie = h.tie === 't' ? 'm' : 'i';
        for (const h of b.hauteurs) if (a.hauteurs.some((x) => x.midi === h.midi)) { h.tie = 't'; h.suite = true; }
      });
      return { espaces, mesures: mesuresC, n: ic + 1 };
    });
  };
  const droite = preparer(page.portees.droite), gauche = preparer(page.portees.gauche);

  // Altérations : l'armure vaut pour toute la mesure ; une altération vaut jusqu'à la barre, pour
  // cette note à cette octave. Une note prolongée par une liaison ne se répète pas.
  for (const couches of [droite, gauche]) {
    mesures.forEach((_, im) => {
      const notes = couches.flatMap((c) => c.mesures[im].flatMap((e) => (e.triolet ? e.triolet : [e]))).filter((e) => e.hauteurs).sort((a, b) => a.debut - b.debut);
      const etat = new Map();
      for (const e of notes) for (const h of e.hauteurs) {
        const cle = h.lettre + h.ecrite, courante = etat.has(cle) ? etat.get(cle) : armure[h.lettre] || 0;
        if (h.suite) continue;
        if (h.alt !== courante) { h.accid = ACCID[h.alt]; etat.set(cle, h.alt); }
      }
    });
  }

  const duree = (u) => { const v = VALEUR.get(u); return `dur="${v.figure}"${v.points ? ` dots="${v.points}"` : ''}`; };
  const noteXml = (h, attrs = '') => `<note pname="${h.lettre}" oct="${h.ecrite}"${h.ecrite !== h.octave ? ` oct.ges="${h.octave}"` : ''}${h.accid ? ` accid="${h.accid}"` : h.alt ? ` accid.ges="${ACCID[h.alt]}"` : ''}${h.tie ? ` tie="${h.tie}"` : ''}${attrs}/>`;
  const elementXml = (e) => {
    if (e.triolet) return `<tuplet num="3" numbase="2">${ligaturer(e.triolet).join('')}</tuplet>`;
    if (!e.hauteurs) return e.espace ? `<space ${duree(e.duree)}/>` : `<rest ${duree(e.duree)}/>`;
    const artic = e.staccato ? '<artic artic="stacc"/>' : '';
    if (e.hauteurs.length === 1) return artic
      ? noteXml(e.hauteurs[0], ` xml:id="${e.id}" ${duree(e.duree)}`).replace('/>', `>${artic}</note>`)
      : noteXml(e.hauteurs[0], ` xml:id="${e.id}" ${duree(e.duree)}`);
    return `<chord xml:id="${e.id}" ${duree(e.duree)}>${e.hauteurs.map((h) => noteXml(h)).join('')}${artic}</chord>`;
  };
  // Ligatures : les croches et plus brèves consécutives d'un même groupe (un temps) sont ligaturées.
  const crochue = (e) => !e.triolet && e.hauteurs && VALEUR.get(e.duree).figure >= 8;
  function ligaturer(els, temps = Infinity) {
    const out = [];
    for (let i = 0; i < els.length; ) {
      if (crochue(els[i])) {
        const groupe = Math.floor((els[i].position ?? 0) / temps);
        let j = i + 1;
        while (j < els.length && crochue(els[j]) && Math.floor((els[j].position ?? 0) / temps) === groupe) j++;
        if (j - i > 1) { out.push(`<beam>${els.slice(i, j).map(elementXml).join('')}</beam>`); i = j; continue; }
      }
      out.push(elementXml(els[i++]));
    }
    return out;
  }

  // 8va : de la première note de la première mesure à la dernière note de la dernière mesure.
  const ottavas = [];
  const ot = page.portees.droite.ottavas;
  for (let i = 0; i < ot.length; i++) {
    if (!ot[i] || ot[i - 1]) continue;
    let j = i; while (ot[j + 1]) j++;
    const ids = droite[0].mesures.slice(i, j + 1).flat().flatMap((e) => (e.triolet ? e.triolet : [e])).filter((e) => e.id).map((e) => e.id);
    if (ids.length) ottavas.push({ mesure: i, debut: ids[0], fin: ids[ids.length - 1] });
  }

  const unite = page.compose ? 'mm.unit="4" mm.dots="1"' : 'mm.unit="4"';
  const mm = page.compose ? Math.round((tempo * 2) / 3) : tempo;
  const figureTempo = page.compose ? '&#xE1D5;&#xE1E7;' : '&#xE1D5;';
  const corps = mesures.map((m, i) => {
    const q = mesures[i - 1];
    // Changements de mesure et de clé : dans un scoreDef avant la mesure (la clé se dessine avant la barre).
    const metrique = q && (q.num !== m.num || q.den !== m.den) ? ` meter.count="${m.num}" meter.unit="${m.den}"` : '';
    const nouvellesCles = [page.portees.droite, page.portees.gauche].map((p, k) => (i > 0 && p.cles[i] !== p.cles[i - 1] ? `<staffDef n="${k + 1}" clef.${CLES[p.cles[i]].replace(' line', ' clef.line')}/>` : '')).join('');
    const changement = metrique || nouvellesCles ? `<scoreDef${metrique}>${nouvellesCles ? `<staffGrp>${nouvellesCles}</staffGrp>` : ''}</scoreDef>` : '';
    const portee = (couches, n) => `<staff n="${n}">${couches.map((c) => `<layer n="${c.n}">${ligaturer(c.mesures[i], m.temps).join('')}</layer>`).join('')}</staff>`;
    const controles = [
      i === 0 ? `<tempo tstamp="1" staff="1" place="above" mm="${mm}" ${unite}><rend glyph.auth="smufl">${figureTempo}</rend> = ${mm}</tempo>` : '',
      ...ottavas.filter((o) => o.mesure === i).map((o) => `<octave staff="1" dis="8" dis.place="above" startid="#${o.debut}" endid="#${o.fin}"/>`),
    ].join('');
    const attrs = `n="${m.anacrouse ? 0 : i + (mesures[0].anacrouse ? 0 : 1)}"${m.anacrouse ? ' metcon="false"' : ''}${i === mesures.length - 1 ? ' right="end"' : ''}`;
    return `${changement}<measure ${attrs}>${portee(droite, 1)}${portee(gauche, 2)}${controles}</measure>`;
  }).join('\n');

  const m0 = mesures[0];
  return `<?xml version="1.0" encoding="UTF-8"?>
<mei xmlns="http://www.music-encoding.org/ns/mei" meiversion="5.1">
<meiHead><fileDesc><titleStmt><title>${xml(titre)}</title>${compositeur ? `<respStmt><persName role="composer">${xml(compositeur)}</persName></respStmt>` : ''}</titleStmt><pubStmt/></fileDesc></meiHead>
<music><body><mdiv><score>
<scoreDef meter.count="${m0.num}" meter.unit="${m0.den}">
<keySig sig="${signe}"/>
<staffGrp symbol="brace" bar.thru="true">
<staffDef n="1" lines="5" clef.${CLES[page.portees.droite.cles[0]].replace(' line', ' clef.line')}/>
<staffDef n="2" lines="5" clef.${CLES[page.portees.gauche.cles[0]].replace(' line', ' clef.line')}/>
</staffGrp>
</scoreDef>
<section>
${corps}
</section>
</score></mdiv></body></music>
</mei>
`;
}
