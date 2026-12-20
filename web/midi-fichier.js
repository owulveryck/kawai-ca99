// Fichiers MIDI standard (SMF) : écriture et lecture, sans dépendance.
// Format d'échange des prises : ce que l’enregistreur garde, exporte, importe et fait jouer au piano.
// Module partagé entre la page (web/enregistreur.js, web/partition.js) et les outils en ligne de commande (lissage, partition).
//
// Un événement est { t, data } : t en millisecondes depuis le début, data = octets d'un message de canal
// (note on/off, contrôleur, program change…). Les temps sont ceux du jeu, non quantifiés : la mesure
// n'est pas connue à l'enregistrement. Le fichier porte donc un tempo conventionnel de 120 à la noire,
// assez fin (960 ticks par noire, soit ~0,52 ms par tick) pour garder le jeu tel quel.

export const DIVISION = 960;        // ticks par noire
export const TEMPO = 500000;        // µs par noire : 120 à la noire

const vlq = (n) => { const o = [n & 0x7F]; while ((n = Math.floor(n / 128)) > 0) o.unshift((n & 0x7F) | 0x80); return o; };
const u32 = (n) => [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];
const ascii = (s) => [...s].map((c) => c.charCodeAt(0));
const utf8 = (s) => [...new TextEncoder().encode(s)];

// Événements -> fichier MIDI de format 0 (une piste). Les événements sont triés par temps.
export function ecrireSmf(evenements, { titre, texte } = {}) {
  const piste = [];
  let dernier = 0;
  const pose = (tick, octets) => { piste.push(...vlq(tick - dernier), ...octets); dernier = tick; };
  const meta = (type, octets) => [0xFF, type, ...vlq(octets.length), ...octets];
  if (titre) pose(0, meta(0x03, utf8(titre)));
  if (texte) pose(0, meta(0x01, utf8(texte)));
  pose(0, meta(0x51, [(TEMPO >> 16) & 255, (TEMPO >> 8) & 255, TEMPO & 255]));
  pose(0, meta(0x58, [4, 2, 24, 8])); // 4/4 par convention
  const tries = evenements.map((e, i) => [e, i]).sort((a, b) => a[0].t - b[0].t || a[1] - b[1]).map(([e]) => e);
  for (const e of tries) pose(Math.max(dernier, Math.round((e.t * 1000 * DIVISION) / TEMPO)), e.data);
  pose(dernier, [0xFF, 0x2F, 0x00]);
  return new Uint8Array([
    ...ascii('MThd'), ...u32(6), 0, 0, 0, 1, DIVISION >> 8, DIVISION & 255,
    ...ascii('MTrk'), ...u32(piste.length), ...piste,
  ]);
}

// Fichier MIDI (format 0 ou 1, d'où qu'il vienne) -> { titre, evenements, chiffrages, tempos, dureeMs, format, pistes }.
// Les pistes sont fusionnées ; les changements de tempo sont appliqués ; SysEx et autres méta-événements écartés.
export function lireSmf(source) {
  const b = source instanceof Uint8Array ? source : new Uint8Array(source);
  let p = 0;
  const fin = () => { if (p > b.length) throw new Error('fichier MIDI tronqué'); };
  const lire32 = () => { const n = ((b[p] << 24) >>> 0) + (b[p + 1] << 16) + (b[p + 2] << 8) + b[p + 3]; p += 4; fin(); return n; };
  const lire16 = () => { const n = (b[p] << 8) + b[p + 1]; p += 2; fin(); return n; };
  const id = () => { const s = String.fromCharCode(b[p], b[p + 1], b[p + 2], b[p + 3]); p += 4; return s; };
  const lireVlq = () => { let n = 0, c; do { c = b[p++]; n = n * 128 + (c & 0x7F); } while (c & 0x80 && p < b.length); fin(); return n; };

  if (b.length < 14 || id() !== 'MThd') throw new Error('ce n’est pas un fichier MIDI');
  const lgEntete = lire32(), format = lire16(), nPistes = lire16(), division = lire16();
  p = 8 + lgEntete;
  if (format > 1) throw new Error('fichier MIDI de format 2 (séquences indépendantes) non pris en charge');

  const bruts = []; // { tick, piste, ordre, data } ou { tick, tempo }
  let titre = '', piste = 0, ordre = 0;
  while (p + 8 <= b.length) {
    const nom = id(), lg = lire32(), finPiste = p + lg;
    if (nom !== 'MTrk') { p = finPiste; continue; }
    if (finPiste > b.length) throw new Error('fichier MIDI tronqué');
    let tick = 0, courant = 0;
    while (p < finPiste) {
      tick += lireVlq();
      let s = b[p];
      if (s & 0x80) p++;
      else if (courant) s = courant; // running status
      else throw new Error('fichier MIDI invalide (octet de données sans statut)');
      if (s === 0xFF) {
        const type = b[p++], l = lireVlq(), d = b.subarray(p, p + l);
        p += l;
        if (type === 0x51 && l === 3) bruts.push({ tick, piste, ordre: ordre++, tempo: (d[0] << 16) | (d[1] << 8) | d[2] });
        else if (type === 0x58 && l >= 2) bruts.push({ tick, piste, ordre: ordre++, chiffrage: { num: d[0], den: 2 ** d[1] } });
        else if (type === 0x03 && !titre && piste === 0) titre = new TextDecoder().decode(d).trim();
        else if (type === 0x2F) break;
      } else if (s === 0xF0 || s === 0xF7) {
        const l = lireVlq(); p += l; courant = 0; // (pas « p += lireVlq() » : p serait lu avant d'avancer)
      } else {
        courant = s;
        const n = (s & 0xF0) === 0xC0 || (s & 0xF0) === 0xD0 ? 1 : 2;
        bruts.push({ tick, piste, ordre: ordre++, data: [s, ...b.subarray(p, p + n)] });
        p += n;
      }
    }
    p = finPiste; piste++;
  }
  fin();

  // Ticks -> millisecondes. SMPTE (division négative) : durée fixe par tick. Sinon : carte des tempos.
  bruts.sort((a, x) => a.tick - x.tick || (a.tempo !== undefined ? -1 : 0) - (x.tempo !== undefined ? -1 : 0) || a.ordre - x.ordre);
  const smpte = division & 0x8000;
  const msParTickSmpte = smpte ? 1000 / ((256 - (division >> 8)) * (division & 0xFF)) : 0;
  let tempo = TEMPO, tickPrec = 0, msPrec = 0;
  const evenements = [], chiffrages = [], tempos = [];
  for (const e of bruts) {
    const ms = smpte ? e.tick * msParTickSmpte : msPrec + ((e.tick - tickPrec) * tempo) / division / 1000;
    tickPrec = e.tick; msPrec = ms;
    if (e.tempo !== undefined) { tempo = e.tempo; tempos.push({ t: ms, noire: 60e6 / e.tempo }); }
    else if (e.chiffrage) chiffrages.push({ t: ms, ...e.chiffrage });
    else evenements.push({ t: ms, data: e.data });
  }
  // chiffrages et tempos : méta-événements du fichier (ceux d'un logiciel de notation sont fiables ;
  // ceux de nos prises sont conventionnels : 4/4 à 120).
  return { titre, evenements, chiffrages, tempos, dureeMs: evenements.length ? evenements[evenements.length - 1].t : 0, format, pistes: nPistes };
}

// Événements -> notes (début, fin, vélocité) et périodes de pédale forte. Base de l'affichage et du lissage.
export function notesDe(evenements) {
  const notes = [], pedale = [], ouvertes = new Map(), pedaleDebut = new Map();
  let duree = 0;
  for (const { t, data: [s, a, v] } of evenements) {
    const type = s & 0xF0, canal = s & 0x0F, cle = canal * 128 + a;
    duree = Math.max(duree, t);
    if (type === 0x90 && v > 0) {
      if (ouvertes.has(cle)) { const n = ouvertes.get(cle); n.fin = t; notes.push(n); } // note rejouée sans relâchement
      ouvertes.set(cle, { note: a, canal, velocite: v, debut: t, fin: t });
    } else if (type === 0x80 || (type === 0x90 && v === 0)) {
      const n = ouvertes.get(cle);
      if (n) { n.fin = t; notes.push(n); ouvertes.delete(cle); }
    } else if (type === 0xB0 && a === 64) {
      if (v >= 64 && !pedaleDebut.has(canal)) pedaleDebut.set(canal, t);
      else if (v < 64 && pedaleDebut.has(canal)) { pedale.push({ debut: pedaleDebut.get(canal), fin: t }); pedaleDebut.delete(canal); }
    }
  }
  for (const n of ouvertes.values()) { n.fin = duree; notes.push(n); }
  for (const d of pedaleDebut.values()) pedale.push({ debut: d, fin: duree });
  notes.sort((a, b) => a.debut - b.debut || a.note - b.note);
  return { notes, pedale, duree };
}
