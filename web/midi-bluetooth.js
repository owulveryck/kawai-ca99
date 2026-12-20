// MIDI par Bluetooth (BLE-MIDI) avec l'API Web Bluetooth de Chrome. La connexion offre la même
// interface que Web MIDI : send(octets, heure) d'un côté, des { data, timeStamp } de l'autre, les
// heures étant celles de performance.now(). Les réglages et l'enregistreur ne voient pas la différence.
//
// Un paquet BLE-MIDI : un en-tête (1 0 + 6 bits hauts de l'heure), puis, devant chaque message, un octet
// d'heure (1 + 7 bits bas). L'heure est en millisecondes sur 13 bits : elle revient à zéro toutes les 8,192 s.
// Un SysEx trop long continue dans les paquets suivants, sans octet d'heure sauf devant le F7 final.
export const SERVICE = '03b80e5a-ede8-4b33-a751-6ce34ec4c700';
export const CARACTERISTIQUE = '7772e5db-3868-4112-a1a9-f2669d106bf3';
export const TAILLE = 20;    // octets par paquet : le minimum garanti (la page ne peut pas connaître la taille négociée)
const PERIODE = 8192;

export const disponible = () => !!globalThis.navigator?.bluetooth?.requestDevice;

// ---------- Codage ----------
// Messages [{ data, t }] dans l'ordre -> paquets (Uint8Array). Les messages courts se partagent un paquet.
export function empaqueter(messages, taille = TAILLE) {
  const paquets = [];
  let p = null, haut = -1;
  const fermer = () => { if (p) paquets.push(Uint8Array.from(p)); p = null; };
  for (const { data, t } of messages) {
    const heure = ((Math.round(t) % PERIODE) + PERIODE) % PERIODE;
    const entete = 0x80 | (heure >> 7), bas = 0x80 | (heure & 0x7F);
    if (data[0] !== 0xF0) {
      if (p && (haut !== entete || p.length + 1 + data.length > taille)) fermer();
      if (!p) { p = [entete]; haut = entete; }
      p.push(bas, ...data);
      continue;
    }
    fermer();
    p = [entete, bas, 0xF0];
    for (const o of data.slice(1, -1)) { if (p.length === taille) { fermer(); p = [entete]; } p.push(o); }
    if (p.length + 2 > taille) { fermer(); p = [entete]; }
    p.push(bas, 0xF7);
    fermer();
  }
  fermer();
  return paquets;
}

// ---------- Décodage ----------
// Rend une fonction (paquet, arrivée) -> [{ data, heure }], heure sur 13 bits. Garde d'un paquet à
// l'autre le SysEx entamé. Dans un paquet, un message peut omettre son statut (running status).
const longueur = (s) => (s < 0xF0 ? ((s & 0xE0) === 0xC0 ? 1 : 2) : { 0xF1: 1, 0xF2: 2, 0xF3: 1 }[s] ?? 0);
export function creerDecodeur() {
  let sysex = null;
  return (octets) => {
    const d = Array.from(octets), out = [];
    if (d.length < 2 || !(d[0] & 0x80)) return out;
    let haut = d[0] & 0x3F, basAvant = -1, heure = haut << 7, statut = 0;
    for (let i = 1; i < d.length; ) {
      if (sysex && d[i] < 0x80) { sysex.push(d[i++]); continue; }
      if (sysex && d[i] === 0xF7 && i === d.length - 1) { out.push({ data: [...sysex, 0xF7], heure }); sysex = null; break; } // F7 sans heure : toléré
      if (d[i] & 0x80) {
        const bas = d[i++] & 0x7F;
        if (bas < basAvant) haut = (haut + 1) & 0x3F; // l'heure a débordé au milieu du paquet
        basAvant = bas; heure = (haut << 7) | bas;
        if (i >= d.length) break;
      }
      if (d[i] & 0x80) {
        const s = d[i];
        if (s >= 0xF8) { out.push({ data: [s], heure }); i++; continue; } // temps réel : même au milieu d'un SysEx
        i++;
        if (s === 0xF7) { if (sysex) out.push({ data: [...sysex, 0xF7], heure }); sysex = null; continue; }
        sysex = null; // un nouveau message interrompt un SysEx inachevé
        if (s === 0xF0) { sysex = [0xF0]; continue; }
        statut = s;
      } else if (sysex) continue;
      if (!statut) { i++; continue; }
      const n = longueur(statut), args = d.slice(i, i + n);
      if (args.length < n || args.some((x) => x & 0x80)) { statut = 0; if (!n) continue; i++; continue; }
      out.push({ data: [statut, ...args], heure });
      i += n;
      if (statut >= 0xF0) statut = 0;
    }
    return out;
  };
}

// Heure du piano (13 bits) -> performance.now(). Le décalage entre les deux horloges est le plus petit
// retard observé ; il remonte lentement pour suivre leur dérive. Si l'heure reçue n'est pas crédible
// (horloge figée, saut), l'heure d'arrivée la remplace.
export function creerHorloge() {
  let decalage = null, vue = 0, derniere = -Infinity, heureAvant = -1, arriveeAvant = 0;
  return (heure, arrivee) => {
    const figee = heure === heureAvant && arrivee - arriveeAvant > 60;
    if (heure !== heureAvant) { heureAvant = heure; arriveeAvant = arrivee; }
    let t = arrivee;
    if (!figee) {
      if (decalage !== null) decalage += (arrivee - vue) * 1e-4;
      const attendue = decalage === null ? heure : arrivee - decalage;
      const deroulee = heure + Math.round((attendue - heure) / PERIODE) * PERIODE;
      const retard = decalage === null ? Infinity : arrivee - (deroulee + decalage);
      if (retard < 0 || retard > 250) decalage = arrivee - deroulee;
      vue = arrivee;
      t = deroulee + decalage;
    }
    derniere = Math.max(derniere, t); // jamais de retour en arrière
    return derniere;
  };
}

// ---------- Connexion ----------
const delai = (promesse, ms, message) => {
  let m;
  return Promise.race([promesse, new Promise((_, ko) => { m = setTimeout(() => ko(new Error(message)), ms); })]).finally(() => clearTimeout(m));
};

// Fenêtre de choix de Chrome (à ouvrir pendant un clic).
export const choisirPiano = () => navigator.bluetooth.requestDevice({ filters: [{ services: [SERVICE] }] });

// Ouvre la connexion à un appareil déjà choisi. Rend { name, send, fermer }.
export async function ouvrirPiano(appareil, { surMessage, surPerte = () => {}, surErreur = () => {} }) {
  let c, ouvert = false;
  const decoder = creerDecodeur(), dater = creerHorloge();
  const recu = () => {
    const arrivee = performance.now(), v = c.value;
    for (const { data, heure } of decoder(new Uint8Array(v.buffer, v.byteOffset, v.byteLength))) surMessage({ data: Uint8Array.from(data), timeStamp: dater(heure, arrivee) });
  };

  // File d'envoi, triée par heure. Web Bluetooth n'accepte qu'une écriture à la fois ; les messages
  // dus en même temps (un accord) partent ensemble.
  const file = [];
  let occupe = false, minuteur = null;
  const pomper = async () => {
    clearTimeout(minuteur);
    if (occupe || !ouvert) return;
    occupe = true;
    try {
      while (ouvert && file.length) {
        const attente = file[0].t - performance.now();
        if (attente > 1) { minuteur = setTimeout(pomper, attente); break; }
        const limite = performance.now() + 1;
        let n = 1;
        while (n < file.length && file[n].t <= limite) n++;
        for (const p of empaqueter(file.splice(0, n))) await (c.properties.writeWithoutResponse ? c.writeValueWithoutResponse(p) : c.writeValueWithResponse(p));
      }
    } catch (e) { file.length = 0; if (ouvert) surErreur(e); }
    finally { occupe = false; }
  };
  const perdu = () => {
    const etait = ouvert;
    ouvert = false; file.length = 0; clearTimeout(minuteur);
    appareil.removeEventListener('gattserverdisconnected', perdu);
    c?.removeEventListener('characteristicvaluechanged', recu);
    if (etait) surPerte();
  };

  appareil.addEventListener('gattserverdisconnected', perdu);
  try {
    const gatt = await delai(appareil.gatt.connect(), 15000, 'le piano ne répond pas');
    const service = await gatt.getPrimaryService(SERVICE);
    c = await service.getCharacteristic(CARACTERISTIQUE);
    c.addEventListener('characteristicvaluechanged', recu);
    await c.startNotifications();
  } catch (e) { perdu(); try { appareil.gatt.disconnect(); } catch { /* jamais connecté */ } throw e; }
  ouvert = true;

  return {
    name: appareil.name || 'piano Bluetooth',
    send(data, t = 0) {
      if (!ouvert) throw new Error('Piano non connecté');
      const m = { data: Array.from(data), t: Math.max(t, performance.now()) };
      let i = file.length;
      while (i && file[i - 1].t > m.t) i--;
      file.splice(i, 0, m);
      pomper();
    },
    // Laisse partir ce qui est dû (la main rendue au piano), puis coupe.
    async fermer() {
      const fin = performance.now() + 500;
      while (ouvert && (occupe || file.length) && performance.now() < fin) await new Promise((r) => setTimeout(r, 10));
      ouvert = false;
      perdu();
      appareil.gatt.disconnect();
    },
  };
}
