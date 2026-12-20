// La liaison avec le CA99 : USB (Web MIDI) ou Bluetooth (web/midi-bluetooth.js), mode application du piano,
// envoi des messages et lecture des réglages. Ce module ne touche pas à la page : il la prévient par ses rappels.
//   surEtat(etat)                  'off' | 'attente' | 'on' (relié) | 'sync' (écran du piano verrouillé) | 'absent'
//   surBluetooth({ relie, occupe })
//   surMessage(ev)                 tout message MIDI reçu (notes, pédales, SysEx)
//   surValeur(m, enLecture)        réglage envoyé par le piano (K.parseIncoming) ; renvoie false s'il est inconnu
//   surAccuse(id)                  le piano a bien reçu ce réglage
//   avantCoupure()                 la liaison va être coupée ou remplacée volontairement
//   journal(sens, octets), status(texte), tele(objet)
import * as K from './kawai-ca99.js';
import * as BT from './midi-bluetooth.js';

export function creerPiano({ surEtat, surBluetooth, surMessage, surValeur, surAccuse, avantCoupure = () => {}, journal, status, tele }) {
  let midi = null, out = null, sansFil = null, appareilBt = null, synced = false, idleTimer = null;

  function envoyer(bytes) {
    if (!out) throw new Error('Piano non connecté');
    out.send(bytes); journal('→', bytes); tele({ ev: 'midi', dir: 'out', hex: K.hex(bytes) });
    armIdle();
  }

  // ---------- Mode application ----------
  let prevenu = false; // l'explication n'est donnée qu'une fois ; ensuite surEtat('sync') suffit
  // Plusieurs réglages peuvent partir en même temps : ils attendent tous la même réponse du piano.
  let synchro = null; // { promesse, fini }
  async function synchroniser() {
    if (synced) return;
    if (synchro) return synchro.promesse;
    envoyer(K.SYNC);
    const s = synchro = {};
    s.promesse = new Promise((ok) => {
      s.fini = () => { clearTimeout(s.minuteur); if (synchro === s) synchro = null; ok(); };
      s.minuteur = setTimeout(s.fini, 400); // le piano répond en ~10 ms
    });
    return s.promesse;
  }
  function armIdle() {
    clearTimeout(idleTimer);
    if (synced) idleTimer = setTimeout(rendre, 20000);
  }
  function rendre() {
    if (!out || !synced) return;
    envoyer(K.ASYNC); setSynced(false); status('Main rendue au piano. Vos réglages restent en place.');
  }
  function setSynced(v) {
    synced = v;
    surEtat(v ? 'sync' : out ? 'on' : 'off');
    if (v && !prevenu) { prevenu = true; status('L’écran du piano est verrouillé pendant les réglages. Il se libère seul au bout de 20 secondes, ou avec « Rendre la main au piano ».'); }
  }

  // ---------- Réception ----------
  function recevoir(ev) {
    surMessage(ev);
    const d = Array.from(ev.data);
    if (d[0] !== 0xF0) return;
    journal('←', d); tele({ ev: 'midi', dir: 'in', hex: K.hex(d) });
    const m = K.parseIncoming(d);
    if (!m) return;
    if (m.type === 'mode' || m.type === 'sync') { setSynced(true); synchro?.fini(); }
    if (m.type === 'param' || m.type === 'end') { envoyer(K.ackTo(d)); valeurRecue(m, d); }
    if (m.type === 'async') { setSynced(false); clearTimeout(idleTimer); status('Le piano a repris la main (écran touché).'); }
    if (m.type === 'ack') {
      let id = m.param;
      if (m.v1 === 0x55 && m.v2 === 0x07) id = 'Reverb';
      if (m.v1 === 0x55 && m.v2 === 0x08) id = 'ReverbType';
      if (m.v1 === 0x55 && m.v2 === 0x03) id = 'ReverbDepth';
      if (id) surAccuse(id);
    }
  }
  let lecture = null;
  function valeurRecue(m, d) {
    if (m.type === 'end') { if (lecture) lecture.done(); return; }
    const connue = surValeur(m, !!lecture);
    if (!lecture) return;
    if (!connue) lecture.unknown.push(K.hex(d.slice(6, -1)));
    lecture.n++; lecture.kick();
  }
  // Demande tous ses réglages au piano : chacun arrive par surValeur. Le piano doit être connecté.
  async function lireTout() {
    try {
      await synchroniser();
      const fin = await new Promise((resolve) => {
        let timer;
        lecture = { n: 0, unknown: [], done: () => resolve('fin'), kick: () => { clearTimeout(timer); timer = setTimeout(() => resolve('silence'), 1500); } };
        timer = setTimeout(() => resolve('rien'), 3000);
        envoyer(K.REQUEST_ALL);
      });
      const { n, unknown } = lecture;
      tele({ ev: 'read-all', end: fin, n, unknown });
      return { n, complet: fin === 'fin' };
    } finally { lecture = null; }
  }

  // ---------- Connexion ----------
  // Au clic, à l'ouverture si Chrome a déjà autorisé le MIDI, et avant tout envoi.
  // auto : envoi déclenché par un simple réglage. Il ne relie pas un piano que l'on vient de déconnecter.
  let coupe = false;
  const usbDisponible = !!navigator.requestMIDIAccess, bluetoothDisponible = BT.disponible();
  async function connecter({ auto = false } = {}) {
    if (out) return true;
    if (auto && (coupe || (!usbDisponible && !appareilBt))) return false;
    if (appareilBt) return relierBluetooth(); // la liaison Bluetooth est tombée : on la reprend
    return connecterUsb();
  }
  async function connecterUsb() {
    if (!usbDisponible) {
      status(bluetoothDisponible ? 'Reliez d’abord le piano par Bluetooth, avec « Connecter le piano ».' : 'Ce navigateur ne peut pas se relier au piano. « Connecter le piano », en haut, explique comment faire.');
      return false;
    }
    coupe = false;
    try {
      if (!midi) surEtat('attente');
      midi = midi || await navigator.requestMIDIAccess({ sysex: true });
      const pick = () => {
        if (appareilBt) return; // en Bluetooth, le câble branché en plus ne compte pas (notes en double)
        const ins = [...midi.inputs.values()], outs = [...midi.outputs.values()];
        const isKawai = (p) => /kawai/i.test(p.manufacturer + ' ' + p.name);
        const i = ins.find(isKawai), o = outs.find(isKawai);
        for (const x of ins) x.onmidimessage = null;
        if (i) i.onmidimessage = recevoir;
        const changedPort = (o || null) !== out;
        out = o || null;
        if (!changedPort) { // aucun changement de port : nouvelle tentative, ou piano toujours absent
          if (!out) { surEtat('absent'); status('Aucun piano Kawai détecté. Vérifiez le câble USB et que le piano est allumé.'); }
          return;
        }
        setSynced(false);
        if (!out) surEtat('absent');
        status(out ? `Connecté à ${o.name}. Les changements partent dès que vous touchez un réglage.` : 'Aucun piano Kawai détecté. Vérifiez le câble USB.');
        tele({ ev: 'ports', found: !!out });
      };
      midi.onstatechange = pick; pick();
    } catch (e) { surEtat('off'); status('Accès MIDI refusé (' + e.name + '). Autorisez le MIDI et les messages SysEx pour cette page.'); }
    return !!out;
  }

  // Bluetooth : même interface que la sortie Web MIDI. Un clic relie, un autre délie.
  let liaisonBt = null; // connexion en cours : connecter() peut être appelé plusieurs fois pendant ce temps
  function relierBluetooth() {
    liaisonBt ??= (async () => {
      coupe = false;
      if (out) avantCoupure();
      surBluetooth({ relie: false, occupe: true });
      rendre(); // l'écran du piano, s'il était verrouillé par la liaison USB
      surEtat('attente');
      try {
        for (const x of midi ? midi.inputs.values() : []) x.onmidimessage = null;
        out = null; synced = false; clearTimeout(idleTimer);
        sansFil = await BT.ouvrirPiano(appareilBt, {
          surMessage: recevoir,
          surPerte: () => {
            sansFil = out = null; clearTimeout(idleTimer); setSynced(false); surEtat('absent'); surBluetooth({ relie: false, occupe: false });
            status('Liaison Bluetooth perdue. Touchez un réglage pour la reprendre, ou choisissez la liaison en haut de la page.');
            tele({ ev: 'bluetooth', etat: 'perdu' });
          },
          surErreur: (e) => { status('Envoi Bluetooth impossible : ' + e.message); tele({ ev: 'bluetooth', etat: 'erreur', message: e.message }); },
        });
        out = sansFil; setSynced(false);
        status(`Connecté à ${out.name} par Bluetooth. Les changements partent dès que vous touchez un réglage.`);
        tele({ ev: 'bluetooth', etat: 'relie' });
      } catch (e) {
        appareilBt = null; surEtat('absent');
        status(`Connexion Bluetooth impossible (${e.message}). Fermez l’application Kawai sur vos autres appareils, puis réessayez.`);
        tele({ ev: 'bluetooth', etat: 'echec', message: e.name + ' ' + e.message });
      } finally { surBluetooth({ relie: !!sansFil, occupe: false }); liaisonBt = null; }
      return !!out;
    })();
    return liaisonBt;
  }
  async function couperBluetooth() {
    const s = sansFil;
    if (!s) return;
    avantCoupure(); rendre();
    sansFil = out = null; clearTimeout(idleTimer); setSynced(false);
    surBluetooth({ relie: false, occupe: false });
    await s.fermer();
  }
  async function basculerBluetooth() {
    if (sansFil) { coupe = true; await couperBluetooth(); return status(DECONNECTE); } // l'appareil reste connu : une lecture ou un envoi le relie
    try { appareilBt = await BT.choisirPiano(); } catch (e) {
      if (e.name !== 'NotFoundError') status('Bluetooth indisponible : ' + e.message);
      return; // fenêtre fermée sans choix : la liaison USB éventuelle reste
    }
    relierBluetooth();
  }

  // Le câble : un clic relie (le Bluetooth, relié ou perdu, est alors abandonné), un autre délie.
  const DECONNECTE = 'Piano déconnecté. Vos réglages restent affichés ici.';
  async function basculerUsb() {
    if (liaisonBt) return;
    if (out && !sansFil) {
      avantCoupure(); rendre();
      coupe = true; midi.onstatechange = null;
      for (const x of midi.inputs.values()) x.onmidimessage = null;
      out = null; clearTimeout(idleTimer); setSynced(false);
      tele({ ev: 'usb', etat: 'delie' });
      return status(DECONNECTE);
    }
    await couperBluetooth();
    appareilBt = null;
    await connecterUsb();
  }

  return {
    connecter, basculerUsb, basculerBluetooth, rendre, synchroniser, envoyer, lireTout,
    sortie: () => out,
    usbDisponible, bluetoothDisponible,
  };
}
