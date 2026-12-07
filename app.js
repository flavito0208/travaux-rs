'use strict';
/* Travaux Riviera Secrets — appli (PWA).
   Données : serveur Google Apps Script (adresse dans config.js). Rien n'est stocké dans le code.
   Chaque action est d'abord enregistrée sur le téléphone (IndexedDB), puis envoyée : sans réseau, rien n'est perdu. */
const API = window.RS_API || '';
const APP_VERSION = "1.1.1";
const FEAT = {reports: false}; // rapports PDF, carnet et Excel : étape 4

/* ---------- référentiels (identiques au serveur) ---------- */
const ROLE = {admin: 'Administrateur', tech: 'Technicien', emp: 'Employé'};
const CODES = [['PROBLEME', 'PROBLÈME', 'À réparer, payé par le proprio'], ['ENTRETIEN', 'ENTRETIEN', 'À facturer au propriétaire'], ['DEGAT', 'DÉGÂT LOCATAIRE', 'Causé par un locataire'], ['DEMANDE', 'DEMANDE', 'Un achat ou une action'], ['INFO', 'INFO', 'Simple information, mesures…']];
const CODEL = Object.fromEntries(CODES.map(c => [c[0], c[1]]));
const CI = {PROBLEME: 'wrench', DEGAT: 'alert', DEMANDE: 'cart', INFO: 'info', ENTRETIEN: 'hammer'};
const ENT = [['clim', 'Entretien clim', 'snow', 'Air conditioning service'], ['nclim', 'Nettoyage clim', 'spray', 'Air conditioning cleaning'], ['canap', 'Nettoyage canapé / chaises', 'sofa', 'Sofa and chairs cleaning'], ['chaud', 'Chaudière', 'flame', 'Boiler service'], ['detec', 'Détecteurs de fumée', 'smoke', 'Smoke detectors check']];
const FCAT = [['Jardinier', 'leaf'], ['Plombier', 'drop'], ['Électricien', 'bolt'], ['Ménage', 'broom'], ['Nettoyage canapé / chaises', 'sofa'], ['Nettoyage clim', 'snow'], ['Autre', 'wrench']];
const PIECES = ['Cuisine', 'Salle de bain', 'WC', 'Salon', 'Chambre 1', 'Chambre 2', 'Chambre 3', 'Entrée', 'Terrasse', 'Balcon', 'Extérieur', 'Autre'];
const CHARGE = ['Propriétaire', 'Locataire', 'Riviera Secrets'];
const KEYS = [['k1', "Porte d'entrée"], ['k2', 'Boîte aux lettres'], ['k3', 'Badge immeuble'], ['k4', 'Bip portail / garage']];
const DETS = ['Bureau RS', 'Frédéric', 'Propriétaire', 'Boîte à clés'];
const PAYL = c => c === 'Propriétaire' ? 'Le propriétaire' : c === 'Locataire' ? 'Le locataire' : c;
const PAYTAG = c => c === 'Propriétaire' ? 'Payé par le propriétaire' : c === 'Locataire' ? 'Payé par le locataire' : c === 'Riviera Secrets' ? 'Payé par Riviera Secrets' : '';
const paySel = (cur, act) => `<div class="seg">${CHARGE.map(c => `<button data-a="${act}" data-v="${c}" aria-pressed="${cur === c}">${PAYL(c)}</button>`).join('')}</div><p class="hint">${cur === 'Propriétaire' ? 'Facturé au propriétaire.' : cur ? 'Rien n\'est facturé au propriétaire (« Offert » dans son rapport).' : 'À choisir.'}</p>`;
const DEFCH = {PROBLEME: 'Propriétaire', ENTRETIEN: 'Propriétaire', DEGAT: 'Locataire', DEMANDE: 'Propriétaire'};
const ST = {afaire: 'À faire', encours: 'En cours', realise: 'Réalisé'};

/* ---------- état ---------- */
const S = {
  users: [], apts: [], ivs: [], congres: [], frais: [], sent: [], trash: [], taux: 0, reqPhoto: true,
  me: null, token: null, base: null, queue: [], sentOps: [], fid: {},
  view: 'home', p: {}, stack: [], q: '', filt: 'all', tab: 'hist', month: null, cong: null, draft: null, tf: {},
  pick: null, pin: '', pin1: '', step: 'enter', loginMsg: '', busy: false, needLogin: false,
  netDown: false, syncing: false, lastSync: 0, syncErr: '', loaded: false
};

/* ---------- outils ---------- */
const pad = n => String(n).padStart(2, '0');
const td = () => { const d = new Date(); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); };
const hm = () => { const d = new Date(); return pad(d.getHours()) + ':' + pad(d.getMinutes()); };
const nowAt = () => ({d: td(), h: hm()});
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
const fd = s => { if (!s) return ''; const [y, m, d] = String(s).split('-'); return d + '/' + m + '/' + y; };
const eur = n => (Math.round(n * 100) / 100).toLocaleString('fr-FR', {minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2}) + ' €';
const dur = m => { if (m == null) return ''; const h = Math.floor(m / 60), r = m % 60; return h ? (h + ' h' + (r ? ' ' + pad(r) : '')) : r + ' min'; };
const numOrNull = v => { if (v === '' || v == null) return null; const n = Number(String(v).replace(',', '.')); return isNaN(n) ? null : n; };
const uid = p => p + '-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8);
const apt = r => S.apts.find(a => a.ref === Number(r));
const aname = a => a.nom || (a.adr || 'Adresse à confirmer');
const asub = a => a.nom ? (a.adr || '') : (a.secteur || '');
const etage = a => !a.etage ? null : (/^\d+$/.test(a.etage) ? (a.etage === '0' ? 'RDC' : a.etage + (a.etage === '1' ? 'er' : 'e') + ' étage') : a.etage + ' (étage)');
const isAdmin = () => !!S.me && S.me.role === 'admin';
const isTech = () => !!S.me && S.me.role === 'tech';
const open = iv => iv.statut === 'afaire' || iv.statut === 'encours';
const ivOf = r => S.ivs.filter(i => i.ref === r);
const openN = r => S.ivs.filter(i => i.ref === r && open(i)).length;
const urgN = r => S.ivs.filter(i => i.ref === r && open(i) && i.urgent).length;
const FRED = () => (S.users.find(u => u.id === 'fred') || {}).n || 'Frédéric Laborde';
const tpar = iv => iv.tempsPar || iv.saisiPar || (iv.real && iv.real.par) || '';
const billed = iv => tpar(iv) === FRED();
const cost = iv => { if (iv.montant == null && iv.minutes == null) return null; return (iv.montant || 0) + (billed(iv) ? (iv.minutes || 0) / 60 * S.taux : 0); };
const owes = i => !!i.real && i.charge === 'Propriétaire' && i.code !== 'INFO';
const offert = iv => iv.charge === 'Locataire' || iv.charge === 'Riviera Secrets';
const toBill = () => { const g = {}, G = r => g[r] = g[r] || {iv: [], fr: []}; S.ivs.filter(i => owes(i) && !i.refact).forEach(i => G(i.ref).iv.push(i)); S.frais.filter(f => f.charge === 'Propriétaire' && !f.refact).forEach(f => G(f.ref).fr.push(f)); return g; };
const refTxt = iv => !owes(iv) ? '' : iv.refact ? `<span style="flex-basis:100%;color:var(--ok);font-weight:600">Refacturé · rapport du ${fd(iv.refact.date)} (${esc(iv.refact.per)})</span>` : `<span style="flex-basis:100%;color:var(--warn);font-weight:600">Pas encore refacturé</span>`;
const timeTxt = iv => !iv.minutes ? '0 min' : billed(iv) ? `${dur(iv.minutes)} × ${S.taux} €/h` : `${dur(iv.minutes)} de ${esc(tpar(iv).split(' ')[0])} (non facturé)`;
const lastDate = iv => iv.real ? iv.real.date : iv.date;
const ago = s => Math.floor((new Date(td() + 'T12:00:00') - new Date(s + 'T12:00:00')) / 864e5);
const ini = u => (u.p || '?').slice(0, 1) + ((u.n || '').split(' ')[1] || '').slice(0, 1);
const uOf = n => { n = n || ''; return S.users.find(u => u.n === n) || S.users.find(u => n.includes(u.n)) || S.users.find(u => u.p && n.startsWith(u.p)) || null; };
const okRef = k => typeof k === 'string' && /^(L:[\w-]{6,80}|[-\w]{25,})$/.test(k);
const IC={
 back:'<path d="M15 5l-7 7 7 7"/>',home:'<path d="M3 11l9-7 9 7"/><path d="M5 10v10h14V10"/>',plus:'<path d="M12 5v14M5 12h14"/>',
 list:'<path d="M9 6h11M9 12h11M9 18h11"/><path d="M4 6h.01M4 12h.01M4 18h.01"/>',chart:'<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
 gear:'<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',
 cam:'<path d="M3 8h4l2-3h6l2 3h4v11H3z"/><circle cx="12" cy="13" r="4"/>',img:'<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="2"/><path d="M21 17l-5-5-9 8"/>',
 mic:'<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/>',search:'<circle cx="11" cy="11" r="7"/><path d="M21 21l-5-5"/>',
 x:'<path d="M6 6l12 12M18 6L6 18"/>',wifi:'<path d="M2 9a15 15 0 0 1 20 0M5 13a10 10 0 0 1 14 0M8.5 16.5a5 5 0 0 1 7 0"/><path d="M12 20h.01"/>',
 cloud:'<path d="M7 18a5 5 0 1 1 1-9.9A6 6 0 0 1 19 10a4 4 0 0 1 0 8z"/><path d="M3 3l18 18"/>',lock:'<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>',
 send:'<path d="M22 2L11 13M22 2l-7 20-4-9-9-4z"/>',
 wrench:'<path d="M14.7 6.3a4 4 0 0 0 5 5l-9.4 9.4a2.1 2.1 0 0 1-3-3z"/><path d="M14.7 6.3a4 4 0 0 1 5-3.3l-2.6 2.6.4 2.3 2.3.4 2.6-2.6a4 4 0 0 1-3.3 5"/>',
 alert:'<path d="M10.3 3.9L1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/><path d="M12 9v4M12 17h.01"/>',
 cart:'<circle cx="9" cy="20" r="1.5"/><circle cx="18" cy="20" r="1.5"/><path d="M2 3h3l2.7 12.4a2 2 0 0 0 2 1.6h7.7a2 2 0 0 0 2-1.6L21 8H6"/>',
 ruler:'<path d="M3 17L17 3l4 4L7 21z"/><path d="M7 13l2 2M10 10l2 2M13 7l2 2"/>',info:'<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.5h.01"/>',
 snow:'<path d="M12 2v20M4.9 4.9l14.2 14.2M2 12h20M4.9 19.1L19.1 4.9"/><path d="M9 3l3 3 3-3M9 21l3-3 3 3M3 9l3 3-3 3M21 9l-3 3 3 3"/>',
 spray:'<path d="M9 9h6v12H9zM10 9V6h4v3M14 6l3-2M17 7h2M17 4h2"/>',sofa:'<path d="M4 11V8a3 3 0 0 1 3-3h10a3 3 0 0 1 3 3v3"/><path d="M2 13a2 2 0 0 1 4 0v2h12v-2a2 2 0 0 1 4 0v5H2zM5 18v2M19 18v2"/>',
 flame:'<path d="M12 22a7 7 0 0 0 7-7c0-4-3-6-4-9-1 2-2 3-3 3 0-2-1-4-3-6 0 4-4 7-4 12a7 7 0 0 0 7 7z"/>',smoke:'<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="3"/><path d="M12 3v2M12 19v2"/>',
 leaf:'<path d="M11 20A7 7 0 0 1 4 13c0-6 6-10 16-10 0 10-4 16-10 16"/><path d="M4 21c4-6 7-9 11-11"/>',drop:'<path d="M12 2.7l5.7 5.7a8 8 0 1 1-11.4 0z"/>',
 bolt:'<path d="M13 2L4 14h7l-1 8 9-12h-7z"/>',broom:'<path d="M14 3l7 7M11 6l7 7-5 5c-2 2-6 2-8 0s-2-6 0-8z"/><path d="M5 18l-3 3"/>',
 hammer:'<path d="M15 12l-8.5 8.5a2.1 2.1 0 0 1-3-3L12 9"/><path d="M17.6 15L22 10.6 13.4 2 9 6.4z"/>',user:'<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',check:'<path d="M5 12l5 5 9-10"/>',chat:'<path d="M21 12a8 8 0 0 1-11.6 7.1L4 21l1.9-5.4A8 8 0 1 1 21 12z"/>',file:'<path d="M14 3H6v18h12V7z"/><path d="M14 3v4h4"/>',down:'<path d="M12 3v12M6 10l6 6 6-6M4 21h16"/>',filter:'<path d="M3 5h18l-7 8v6l-4 2v-8z"/>',folder:'<path d="M3 6a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',cal:'<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>',euro:'<path d="M18 6a7 7 0 1 0 0 12M4 10h10M4 14h10"/>'};
const ic=(n,s=24)=>`<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${IC[n]}</svg>`;
const avHTML = (u, sz) => { if (!u) return ''; const st = `width:${sz}px;height:${sz}px;font-size:${Math.round(sz * .4)}px`; return okRef(u.photo) ? `<span class="avi" data-av="${esc(u.photo)}" aria-hidden="true" style="${st}">${esc(ini(u))}</span>` : `<span class="avi" aria-hidden="true" style="${st}">${esc(ini(u))}</span>`; };
// photo ou PDF : un clic l'ouvre en grand (visionneuse)
const pic = (k, alt) => !okRef(k) ? '' : MIME[k] === 'application/pdf' ? pdfTile(k, alt) : `<img data-src="${esc(k)}" alt="${esc(alt)}" role="button" tabindex="0">`;

/* ---------- stockage sur le téléphone (IndexedDB) ---------- */
const DB = (() => {
  let p;
  const opn = () => p || (p = new Promise((res, rej) => {
    const r = indexedDB.open('rs-travaux', 1);
    r.onupgradeneeded = () => { const d = r.result; d.createObjectStore('kv'); d.createObjectStore('blobs'); d.createObjectStore('img'); d.createObjectStore('outbox', {keyPath: 'seq', autoIncrement: true}); };
    r.onsuccess = () => res(r.result); r.onerror = () => { p = null; rej(r.error); };
  }));
  const run = async (st, mode, fn) => { const d = await opn(); return new Promise((res, rej) => { const t = d.transaction(st, mode), s = t.objectStore(st); let out; const q = fn(s); if (q) q.onsuccess = () => { out = q.result; }; t.oncomplete = () => res(out); t.onerror = () => rej(t.error); t.onabort = () => rej(t.error || new Error('Écriture annulée')); }); };
  return {
    get: (st, k) => run(st, 'readonly', s => s.get(k)),
    set: (st, k, v) => run(st, 'readwrite', s => s.put(v, k)),
    add: (st, v) => run(st, 'readwrite', s => s.add(v)),
    put: (st, v) => run(st, 'readwrite', s => s.put(v)),
    del: (st, k) => run(st, 'readwrite', s => s.delete(k)),
    all: st => run(st, 'readonly', s => s.getAll()),
    keys: st => run(st, 'readonly', s => s.getAllKeys())
  };
})();

/* ---------- serveur ---------- */
const netErr = m => { const e = new Error(m || 'Pas de réseau'); e.net = true; return e; };
const isSessionErr = e => /Session expirée|Accès coupé/.test(e && e.message || '');
async function api(action, data = {}, timeout = 45000) {
  if (!API) throw netErr('Adresse du serveur manquante');
  const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), timeout);
  try {
    const r = await fetch(API, {method: 'POST', body: JSON.stringify(Object.assign({action, token: S.token}, data)), headers: {'Content-Type': 'text/plain;charset=utf-8'}, redirect: 'follow', signal: ctl.signal, cache: 'no-store'});
    if (!r.ok) throw netErr('Serveur indisponible (' + r.status + ')');
    let j; try { j = await r.json(); } catch (e) { throw netErr('Réponse du serveur illisible'); }
    if (!j || !j.ok) { const e = new Error((j && j.error) || 'Erreur du serveur'); e.server = true; throw e; }
    return j;
  } catch (e) { if (e.server || e.net) throw e; throw netErr(e.name === 'AbortError' ? 'Réseau trop lent' : 'Pas de réseau'); }
  finally { clearTimeout(t); }
}
const b64 = blob => new Promise((res, rej) => { const f = new FileReader(); f.onload = () => res(String(f.result).split(',')[1] || ''); f.onerror = () => rej(f.error); f.readAsDataURL(blob); });
const fromB64 = (data, mime) => { const s = atob(data), u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); return new Blob([u], {type: mime || 'image/jpeg'}); };

/* ---------- photos : compression, stockage, affichage ---------- */
async function compress(file, max = 1600, q = 0.8) {
  const url = URL.createObjectURL(file);
  try {
    const im = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = url; });
    const k = Math.min(1, max / Math.max(im.naturalWidth, im.naturalHeight));
    const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(im.naturalWidth * k)); c.height = Math.max(1, Math.round(im.naturalHeight * k));
    c.getContext('2d').drawImage(im, 0, 0, c.width, c.height);
    const b = await new Promise(res => c.toBlob(res, 'image/jpeg', q));
    return b && b.size ? b : file;
  } catch (e) { return file; } finally { URL.revokeObjectURL(url); }
}
async function keepFile(file, kind) {
  const isPdf = file.type === 'application/pdf' || (!file.type && /\.pdf$/i.test(file.name || ''));
  if (!isPdf && !/^image\//.test(file.type || 'image/')) throw new Error('Format non accepté (photo ou PDF)');
  // tickets et factures gardés plus nets : ils doivent rester lisibles (et lisibles par la lecture automatique)
  const tk = kind === 'ticket' || kind === 'facture';
  const blob = isPdf ? (file.type ? file : new Blob([file], {type: 'application/pdf'})) : await compress(file, tk ? 2400 : 1600, tk ? 0.85 : 0.8);
  if (blob.size > 12 * 1024 * 1024) throw new Error('Fichier trop lourd (12 Mo max)');
  const cid = uid('ph'), mime = isPdf ? 'application/pdf' : (blob.type || 'image/jpeg');
  await DB.set('blobs', cid, {blob, mime, kind, t: Date.now(), name: file.name || ''});
  MIME['L:' + cid] = mime;
  return 'L:' + cid;
}
const URLS = {}, PEND = {}, FAIL = {}, IMGQ = [], MIME = {}; let imgBusy = 0, imgIdx = null, idxT = null;
const isPdfK = k => MIME[k] === 'application/pdf';
function idxTouch(fid) { (async () => { try { imgIdx = imgIdx || (await DB.get('kv', 'imgidx')) || {}; imgIdx[fid] = Date.now(); clearTimeout(idxT); idxT = setTimeout(() => DB.set('kv', 'imgidx', imgIdx).catch(() => {}), 3000); } catch (e) {} })(); }
function srcFor(k) {
  if (URLS[k]) return Promise.resolve(URLS[k]);
  if (PEND[k]) return PEND[k];
  return PEND[k] = resolveSrc(k).then(u => { delete PEND[k]; if (u) URLS[k] = u; return u; }, () => { delete PEND[k]; return null; });
}
async function resolveSrc(k) {
  const av = k.startsWith('A:'); let key = k.startsWith('A:L:') ? k.slice(2) : k;
  if (key.startsWith('L:')) {
    const cid = key.slice(2);
    if (!S.fid[cid]) { const b = await DB.get('blobs', cid); if (!b || !b.blob) return null; MIME[k] = b.mime || b.blob.type || 'image/jpeg'; return URL.createObjectURL(b.blob); }
    key = (av ? 'A:' : '') + S.fid[cid];
  }
  let blob = null; const c = await DB.get('img', key); if (c && c.blob) blob = c.blob;
  if (!blob) {
    if (!navigator.onLine || (FAIL[key] && Date.now() - FAIL[key] < 300000)) return null;
    blob = await fetchImg(key); if (!blob) { FAIL[key] = Date.now(); return null; }
  }
  idxTouch(key);
  MIME[k] = blob.type || 'image/jpeg';
  return URL.createObjectURL(blob);
}
function fetchImg(fid) { return new Promise(res => { IMGQ.push({fid, avatar: fid.startsWith('A:'), res}); pump(); }); }
async function pump() {
  while (imgBusy < 3 && IMGQ.length) {
    const j = IMGQ.shift(); imgBusy++;
    (async () => {
      try { const r = await api(j.avatar ? 'avatar' : 'photo', {fileId: j.fid.replace(/^A:/, '')}, 60000); const blob = fromB64(r.data, r.mime); try { await DB.set('img', j.fid, {blob, t: Date.now()}); } catch (x) {} j.res(blob); }
      catch (e) { j.res(null); }
      finally { imgBusy--; pump(); }
    })();
  }
}
const IO = 'IntersectionObserver' in window ? new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { IO.unobserve(e.target); loadEl(e.target); } }), {rootMargin: '400px'}) : null;
const pdfTile = (k, alt) => `<span class="pdft" data-src="${esc(k)}" role="button" tabindex="0" aria-label="Ouvrir le PDF (${esc(alt || 'document')})">${ic('file', 30)}<b>PDF</b><small>${esc(alt || '')}</small></span>`;
function loadEl(el) {
  if (el.dataset.src) {
    const k = el.dataset.src;
    srcFor(k).then(u => {
      if (!u) { el.classList.add('miss'); return; }
      if (isPdfK(k)) { if (el.parentNode) el.outerHTML = pdfTile(k, el.getAttribute('alt')); return; }
      el.src = u;
    }).catch(() => el.classList.add('miss'));
  }
  else if (el.dataset.av) { srcFor('A:' + el.dataset.av).then(u => { if (u) { el.style.backgroundImage = `url("${u}")`; el.classList.add('has'); } }).catch(() => {}); }
}
function hydrate(root = document) {
  root.querySelectorAll('img[data-src]:not([src]):not(.miss),[data-av]:not(.has)').forEach(el => { if (el.dataset.seen) return; el.dataset.seen = '1'; if (IO) IO.observe(el); else loadEl(el); });
}

/* ---------- visionneuse : photo en grand ou PDF (pdf.js, hébergé avec l'appli) ---------- */
let VW = null, PDFJS = null;
function pdfLib() {
  if (!PDFJS) PDFJS = import('./pdf.min.mjs').then(m => { m.GlobalWorkerOptions.workerSrc = 'pdf.worker.min.mjs'; return m; }).catch(e => { PDFJS = null; throw e; });
  return PDFJS;
}
// clic sur une vignette : toutes les vignettes du même bloc (carte, liste de photos) forment la galerie
function viewerFrom(el) {
  const box = el.closest('[data-gal]') || el.closest('.card') || el.closest('.sheet') || el.parentNode;
  const els = [...box.querySelectorAll('[data-src]')].filter(x => !x.classList.contains('miss'));
  const keys = els.map(x => x.dataset.src), caps = els.map(x => x.getAttribute('alt') || (x.querySelector('small') || {}).textContent || '');
  openViewer(keys, Math.max(0, els.indexOf(el)), caps);
}
function openViewer(keys, idx, caps) {
  if (!keys.length) return;
  closeViewer(true);
  const w = document.createElement('div'); w.className = 'vw'; w.setAttribute('role', 'dialog'); w.setAttribute('aria-modal', 'true'); w.setAttribute('aria-label', 'Visionneuse');
  w.innerHTML = `<div class="vwbar"><span class="vwc" aria-live="polite"></span><a class="vwb" data-v="dl" aria-label="Télécharger ou partager" title="Télécharger">${ic('down', 22)}</a><button class="vwb" data-v="x" aria-label="Fermer" title="Fermer">${ic('x', 24)}</button></div>
  <div class="vws"></div>${keys.length > 1 ? `<button class="vwn vp" data-v="p" aria-label="Précédent">${ic('back', 28)}</button><button class="vwn vn" data-v="n" aria-label="Suivant">${ic('back', 28)}</button>` : ''}`;
  document.body.appendChild(w); document.body.classList.add('vwopen');
  VW = {w, keys, caps: caps || [], i: idx, tok: 0, z: false};
  try { history.pushState({rs: 1, vw: 1}, ''); VW.hist = true; } catch (e) {}
  w.addEventListener('click', e => {
    const b = e.target.closest('[data-v]');
    if (b) { const v = b.dataset.v; if (v === 'x') { e.preventDefault(); uiCloseViewer(); } if (v === 'p') vwGo(-1); if (v === 'n') vwGo(1); if (v === 'dl' && !b.getAttribute('href')) e.preventDefault(); return; }
    const im = e.target.closest('.vwz img');
    if (im) { const now = Date.now(); if (VW.lastTap && now - VW.lastTap < 320) { vwZoom(e); VW.lastTap = 0; } else VW.lastTap = now; return; }
    if (e.target.classList.contains('vws') || e.target.classList.contains('vwz')) uiCloseViewer();
  });
  let sx = 0, sy = 0, st = 0;
  w.addEventListener('touchstart', e => { if (e.touches.length !== 1) { st = 0; return; } sx = e.touches[0].clientX; sy = e.touches[0].clientY; st = Date.now(); }, {passive: true});
  w.addEventListener('touchend', e => { if (!st || VW.z || VW.keys.length < 2) return; const t = e.changedTouches[0], dx = t.clientX - sx, dy = t.clientY - sy; if (Date.now() - st < 700 && Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.5 && !(window.visualViewport && window.visualViewport.scale > 1.05)) vwGo(dx < 0 ? 1 : -1); st = 0; }, {passive: true});
  vwShow();
  w.querySelector('[data-v=x]').focus({preventScroll: true});
}
function vwGo(d) { if (!VW || VW.keys.length < 2) return; VW.i = (VW.i + d + VW.keys.length) % VW.keys.length; vwShow(); }
function vwZoom(e) {
  const z = VW.w.querySelector('.vwz'); if (!z) return; VW.z = !VW.z; z.classList.toggle('on', VW.z);
  if (VW.z) { const im = z.querySelector('img'), r = im.getBoundingClientRect(); const fx = (e.clientX - r.left) / r.width, fy = (e.clientY - r.top) / r.height; requestAnimationFrame(() => { z.scrollLeft = im.offsetWidth * fx - z.clientWidth / 2; z.scrollTop = im.offsetHeight * fy - z.clientHeight / 2; }); }
}
async function vwShow() {
  const V = VW; if (!V) return; const tok = ++V.tok, k = V.keys[V.i], cap = V.caps[V.i] || '';
  V.z = false;
  const stage = V.w.querySelector('.vws'), dl = V.w.querySelector('[data-v=dl]');
  V.w.querySelector('.vwc').textContent = (cap ? cap + ' · ' : '') + (V.keys.length > 1 ? (V.i + 1) + ' / ' + V.keys.length : '');
  stage.innerHTML = `<p class="vwmsg">Chargement…</p>`; dl.removeAttribute('href');
  const u = await srcFor(k).catch(() => null);
  if (VW !== V || V.tok !== tok) return;
  if (!u) { stage.innerHTML = `<p class="vwmsg">${navigator.onLine ? 'Ce fichier ne peut pas être affiché pour l\'instant. Réessayez dans un moment.' : 'Pas de réseau : ce fichier n\'est pas encore sur ce téléphone.'}</p>`; return; }
  const pdf = isPdfK(k), name = (cap || (pdf ? 'document' : 'photo')).replace(/[^\wÀ-ÿ -]+/g, '').trim().replace(/\s+/g, '-') + (pdf ? '.pdf' : '.jpg');
  dl.href = u; dl.setAttribute('download', name);
  if (!pdf) { stage.innerHTML = `<div class="vwz"><img src="${u}" alt="${esc(cap || 'Photo')}"></div>`; return; }
  stage.innerHTML = `<p class="vwmsg">Ouverture du PDF…</p>`;
  try {
    const lib = await pdfLib(); const data = await (await fetch(u)).arrayBuffer();
    const doc = await lib.getDocument({data, isEvalSupported: false}).promise;
    if (VW !== V || V.tok !== tok) { doc.destroy(); return; }
    stage.innerHTML = `<div class="vwpdf" tabindex="0" aria-label="PDF, ${doc.numPages} page${doc.numPages > 1 ? 's' : ''}"></div>`;
    const box = stage.firstChild, W = Math.min(box.clientWidth - 16, 1000), n = Math.min(doc.numPages, 40), dpr = Math.min(window.devicePixelRatio || 1, 2);
    for (let p = 1; p <= n; p++) {
      const page = await doc.getPage(p), v1 = page.getViewport({scale: 1}), vp = page.getViewport({scale: W / v1.width * dpr});
      const c = document.createElement('canvas'); c.width = Math.floor(vp.width); c.height = Math.floor(vp.height); c.style.width = Math.floor(vp.width / dpr) + 'px'; c.setAttribute('aria-label', 'Page ' + p);
      box.appendChild(c);
      await page.render({canvasContext: c.getContext('2d'), canvas: c, viewport: vp}).promise;
      if (VW !== V || V.tok !== tok) { doc.destroy(); return; }
    }
    if (doc.numPages > n) box.insertAdjacentHTML('beforeend', `<p class="vwmsg">${doc.numPages - n} pages de plus : utilisez « Télécharger ».</p>`);
  } catch (e) { if (VW === V && V.tok === tok) stage.innerHTML = `<p class="vwmsg">Ce PDF ne peut pas s'afficher ici.<br>Touchez la flèche en haut pour le télécharger et l'ouvrir.</p>`; }
}
function closeViewer(silent) { if (!VW) return; const V = VW; VW = null; V.w.remove(); document.body.classList.remove('vwopen'); if (!silent && V.hist) { try { history.back(); } catch (e) {} } }
function uiCloseViewer() { if (!VW) return; if (VW.hist) { try { history.back(); return; } catch (e) {} } closeViewer(true); }
document.addEventListener('click', e => {
  // une vignette (photo ou PDF) s'ouvre en grand, même posée sur une carte cliquable
  const t = e.target.closest && e.target.closest('[data-src]');
  if (!t || t.closest('.vw') || e.target.closest('[data-a=delph]')) return;
  e.preventDefault(); e.stopPropagation(); viewerFrom(t);
}, true);
document.addEventListener('keydown', e => {
  if (VW) { if (e.key === 'Escape') { e.preventDefault(); uiCloseViewer(); } else if (e.key === 'ArrowLeft') vwGo(-1); else if (e.key === 'ArrowRight') vwGo(1); return; }
  const t = e.target;
  if ((e.key === 'Enter' || e.key === ' ') && t && t.matches && t.matches('[data-src][role=button],[role=button][data-a]')) { e.preventDefault(); t.click(); }
});

/* ---------- données : serveur + actions en attente ---------- */
function rebuild() {
  const d = S.base ? JSON.parse(JSON.stringify(S.base)) : {};
  S.apts = d.apts || []; S.ivs = d.ivs || []; S.congres = d.congres || []; S.frais = d.frais || []; S.sent = d.sent || [];
  S.taux = d.taux || 0; S.reqPhoto = d.reqPhoto !== false; S.trash = d.trash || [];
  if (d.users && d.users.length) S.users = d.users;
  S.sentOps.forEach(op => applyOp(op, false));
  S.queue.forEach(op => applyOp(op, op.failed ? 'failed' : true));
}
function applyOp(op, pend) {
  const d = op.data, me = op.who;
  const mark = o => { if (pend) o.pending = pend; };
  switch (op.type) {
    case 'createIv': {
      if (S.ivs.some(i => i.id === d.iv.id)) break;
      const iv = Object.assign({auteur: me, statut: d.iv.code === 'INFO' ? 'info' : 'afaire', real: null, en: '', montant: null, minutes: null, ticket: [], tempsPar: '', saisiPar: '', refact: null, wa: false, direct: false, comments: [], nbwa: 0}, JSON.parse(JSON.stringify(d.iv)));
      if (!iv.desc) iv.desc = CODEL[iv.code] + ' (photo)';
      mark(iv); S.ivs.push(iv); break;
    }
    case 'updateIv': {
      const iv = S.ivs.find(i => i.id === d.id); if (!iv) break; const p = d.patch, at = p.at || {d: td(), h: hm()};
      if (p.statut === 'realise' && iv.statut !== 'realise' && !iv.real) iv.real = {par: me, date: at.d, heure: at.h, desc: '', en: '', photos: []};
      if (p.statut) iv.statut = p.statut;
      if (p.real) { if (!iv.real) iv.real = {par: me, date: at.d, heure: at.h, desc: '', en: '', photos: []}; if (p.real.desc !== undefined) iv.real.desc = p.real.desc; if (p.real.photos) iv.real.photos = iv.real.photos.concat(p.real.photos.filter(x => !iv.real.photos.includes(x))); }
      if (p.ticket) iv.ticket = (iv.ticket || []).concat(p.ticket.filter(x => !(iv.ticket || []).includes(x)));
      if (p.charge !== undefined) iv.charge = p.charge;
      if (p.montant !== undefined || p.minutes !== undefined) { if (p.montant !== undefined) iv.montant = numOrNull(p.montant); if (p.minutes !== undefined) iv.minutes = numOrNull(p.minutes); iv.saisiPar = me; if (p.tempsPar) iv.tempsPar = p.tempsPar; }
      mark(iv); break;
    }
    case 'addComment': {
      const iv = S.ivs.find(i => i.id === d.c.ivId); if (!iv) break;
      if (!iv.comments.some(c => c.id === d.c.id)) { const c = {id: d.c.id, t: d.c.t, who: me, d: d.c.at.d, h: d.c.at.h}; mark(c); iv.comments.push(c); }
      if (d.c.encours && iv.statut === 'afaire') iv.statut = 'encours';
      if (pend) iv.pending = iv.pending || pend; break;
    }
    case 'entDone': {
      const e = ENT.find(x => x[0] === d.item); const a = apt(d.ref);
      if (!S.ivs.some(i => i.id === d.id)) { const iv = {id: d.id, ref: Number(d.ref), code: 'ENTRETIEN', piece: null, desc: null, en: '', auteur: me, date: d.at.d, heure: d.at.h, urgent: false, statut: 'realise', charge: 'Propriétaire', photos: [], real: {par: me, date: d.at.d, heure: d.at.h, desc: (e ? e[1] : 'Entretien') + ' effectué', en: (e ? e[3] : 'Maintenance') + ' done', photos: d.photos.slice()}, ticket: (d.ticket || []).slice(), montant: d.montant ?? null, minutes: null, tempsPar: '', saisiPar: (d.montant != null || (d.ticket || []).length) ? me : '', refact: null, wa: false, direct: true, comments: [], nbwa: 0}; mark(iv); S.ivs.push(iv); }
      if (a) a.info[d.item + '_last'] = d.at.d; break;
    }
    case 'saveApt': { const a = apt(d.ref); if (a) Object.entries(d.fields).forEach(([k, v]) => { if (v === '' || v == null) delete a.info[k]; else a.info[k] = /^k\d$/.test(k) ? Number(v) : v; }); break; }
    case 'saveSetting': if (d.key === 'taux_horaire_frederic') S.taux = Number(d.value); if (d.key === 'photo_apres_obligatoire') S.reqPhoto = d.value === 'OUI'; break;
    case 'addFrais': if (!S.frais.some(f => f.id === d.f.id)) { const f = Object.assign({refact: null}, d.f, {montant: numOrNull(d.f.montant)}); mark(f); S.frais.push(f); } break;
    case 'setAvatar': { const u = S.users.find(x => x.id === op.uid); if (u) u.photo = 'L:' + d.cid; break; }
    // corbeille : l'élément disparaît de l'appli (il reste dans la base, restaurable)
    case 'deleteItem': {
      if (d.kind === 'iv') S.ivs = S.ivs.filter(i => i.id !== d.id); else S.frais = S.frais.filter(f => f.id !== d.id);
      S.trash = S.trash.filter(x => x.id !== d.id).concat([{kind: d.kind, id: d.id, ref: d.ref, label: d.label || '', date: d.date || '', d: td(), by: me, pending: pend}]); break;
    }
    case 'restoreItem': { const x = S.trash.find(t => t.id === d.id); if (x) { x.restoring = pend || true; } break; }
    case 'updateFrais': { const f = S.frais.find(x => x.id === d.f.id); if (f) { Object.assign(f, {date: d.f.date, four: d.f.four, cat: d.f.cat, montant: numOrNull(d.f.montant), charge: d.f.charge, com: d.f.com}); if (d.f.pj) f.pj = d.f.pj; mark(f); } break; }
  }
}
const OPLAB = {createIv: 'Signalement', updateIv: 'Mise à jour', addComment: 'Commentaire', entDone: 'Entretien', saveApt: 'Fiche', saveSetting: 'Réglage', addFrais: 'Frais annexe', setAvatar: 'Photo de profil', deleteItem: 'Suppression', restoreItem: 'Restauration', updateFrais: 'Frais modifié'};
async function queue(type, data, ref, opts = {}) {
  const op = {type, data, ref: ref || null, label: (opts.label || OPLAB[type]) + (ref ? ' · Réf ' + ref : ''), uid: S.me.id, who: S.me.n, created: Date.now(), tries: 0};
  try { op.seq = await DB.add('outbox', op); }
  catch (e) { alertSheet('Enregistrement impossible', 'Le téléphone n\'a pas pu garder cette action (mémoire pleine ou navigation privée ?). Rien n\'a été envoyé : réessayez après avoir libéré de la place.'); return false; }
  S.queue.push(op); rebuild();
  if (opts.render !== false) render();
  sync();
  return true;
}
async function loadQueue() { try { S.queue = (await DB.all('outbox')) || []; } catch (e) { S.queue = S.queue || []; } }
async function setBase(b) {
  const base = {apts: b.apts, ivs: b.ivs, users: b.users, congres: b.congres, reqPhoto: b.reqPhoto, taux: b.taux, frais: b.frais, sent: b.sent, trash: b.trash, me: b.me};
  S.base = base; if (b.me) S.me = Object.assign({}, S.me, {id: b.me.id, p: b.me.p, n: b.me.n, role: b.me.role, photo: b.me.photo});
  try { await DB.set('kv', 'cache', base); await DB.set('kv', 'session', {token: S.token, me: S.me}); await DB.set('kv', 'users', b.users.map(u => ({id: u.id, p: u.p, n: u.n, role: u.role, photo: u.photo, hasPin: u.hasPin}))); } catch (e) {}
}

/* ---------- envoi au serveur ---------- */
async function upload(cid, ref, kind) {
  if (S.fid[cid]) return S.fid[cid];
  const b = await DB.get('blobs', cid); if (!b) throw new Error('Photo introuvable sur le téléphone');
  const r = await api('uploadPhoto', {cid, ref, kind: b.kind === 'avant' || b.kind === 'apres' || b.kind === 'ticket' || b.kind === 'facture' ? b.kind : kind, mime: b.mime, data: await b64(b.blob)}, 180000);
  S.fid[cid] = r.fileId; await DB.set('kv', 'fidmap', S.fid);
  try { await DB.set('img', r.fileId, {blob: b.blob, t: Date.now()}); await DB.del('blobs', cid); } catch (e) {}
  return r.fileId;
}
async function sendOp(op) {
  const d = JSON.parse(JSON.stringify(op.data));
  const R = async (list, ref, kind) => { const out = []; for (const x of list || []) out.push(String(x).startsWith('L:') ? await upload(x.slice(2), ref, kind) : x); return out; };
  switch (op.type) {
    case 'createIv': d.iv.photos = await R(d.iv.photos, d.iv.ref, 'avant'); return api('createIv', {iv: d.iv});
    case 'updateIv': if (d.patch.real && d.patch.real.photos) d.patch.real.photos = await R(d.patch.real.photos, op.ref, 'apres'); if (d.patch.ticket) d.patch.ticket = await R(d.patch.ticket, op.ref, 'ticket'); return api('updateIv', {id: d.id, patch: d.patch});
    case 'addComment': return api('addComment', {c: d.c});
    case 'entDone': d.photos = await R(d.photos, d.ref, 'apres'); if (d.ticket) d.ticket = await R(d.ticket, d.ref, 'ticket'); return api('entDone', d);
    case 'saveApt': return api('saveApt', d);
    case 'saveSetting': return api('saveSetting', d);
    case 'addFrais': if (d.f.pj) d.f.pj = (await R([d.f.pj], d.f.ref, 'facture'))[0]; return api('addFrais', {f: d.f});
    case 'updateFrais': if (d.f.pj) d.f.pj = (await R([d.f.pj], d.f.ref, 'facture'))[0]; return api('updateFrais', {f: d.f});
    case 'deleteItem': return api('deleteItem', {kind: d.kind, id: d.id});
    case 'restoreItem': return api('restoreItem', {kind: d.kind, id: d.id});
    case 'setAvatar': {
      const b = await DB.get('blobs', d.cid); if (!b) throw new Error('Photo introuvable sur le téléphone');
      const r = await api('setAvatar', {mime: b.mime, data: await b64(b.blob)}, 120000);
      S.fid[d.cid] = r.fileId; try { await DB.set('kv', 'fidmap', S.fid); await DB.set('img', 'A:' + r.fileId, {blob: b.blob, t: Date.now()}); await DB.del('blobs', d.cid); } catch (e) {}
      return r;
    }
  }
  throw new Error('Action inconnue');
}
let syncP = null, syncTimer = null;
function sync() { return syncP || (syncP = doSync().finally(() => { syncP = null; })); }
async function doSync() {
  if (!S.token || !S.me) return;
  clearTimeout(syncTimer); S.syncing = true; paintNet();
  let net = false;
  try {
    const ops = (await DB.all('outbox')) || [];
    for (const op of ops) {
      if (op.failed || op.uid !== S.me.id) continue;
      try {
        await sendOp(op);
        await DB.del('outbox', op.seq); S.sentOps.push(op);
        S.queue = S.queue.filter(o => o.seq !== op.seq);
        try { await DB.set('kv', 'sentOps', S.sentOps); } catch (e) {}
      } catch (e) {
        if (e.net) { net = true; break; }
        if (isSessionErr(e)) { S.needLogin = true; break; }
        op.tries = (op.tries || 0) + 1; op.err = e.message; if (op.tries >= 3) op.failed = true;
        try { await DB.put('outbox', op); } catch (x) {}
        if (!op.failed) break;
      }
    }
    if (!net && !S.needLogin) {
      const b = await api('bootstrap');
      await setBase(b); S.sentOps = []; try { await DB.set('kv', 'sentOps', []); } catch (e) {}
      S.lastSync = Date.now(); S.syncErr = '';
    }
  } catch (e) { if (e.net) net = true; else if (isSessionErr(e)) S.needLogin = true; else S.syncErr = e.message; }
  S.netDown = net; S.syncing = false;
  await loadQueue(); rebuild(); if (S.base) S.loaded = true;
  if (S.needLogin) { S.pick = S.users.find(u => u.id === S.me.id) || S.me; S.step = 'enter'; S.pin = ''; S.loginMsg = 'Session expirée : retapez votre code.'; render(); return; }
  softRender();
  if (S.queue.some(o => !o.failed)) syncTimer = setTimeout(sync, net ? 20000 : 15000);
}

/* ---------- affichage ---------- */
function toast(t) { const o = document.querySelector('.toast'); if (o) o.remove(); const d = document.createElement('div'); d.className = 'toast'; d.setAttribute('role', 'status'); d.textContent = t; document.body.appendChild(d); setTimeout(() => d.remove(), 3600); }
function go(v, p = {}) { S.stack.push([S.view, S.p, S.tab]); S.view = v; S.p = p; if (v === 'apt') { S.tab = 'hist'; if (S.tf.apt) S.tf.apt.lim = {}; } try { history.pushState({rs: 1}, ''); } catch (e) {} render(); window.scrollTo(0, 0); }
function back() { const b = S.stack.pop(); if (!b) { S.view = 'home'; S.p = {}; } else { [S.view, S.p, S.tab] = b; } render(); }
function uiBack() { if (S.stack.length) { try { history.back(); return; } catch (e) {} } back(); }
function root(v) { S.stack = []; S.view = v; S.p = {}; render(); window.scrollTo(0, 0); }
function netBanner() {
  const n = S.queue.length, f = S.queue.filter(o => o.failed).length;
  if (f) return `<button class="net bad" data-a="menu">${ic('alert', 20)} ${f} envoi${f > 1 ? 's' : ''} refusé${f > 1 ? 's' : ''} par le serveur · toucher pour voir</button>`;
  if (n && (S.netDown || !navigator.onLine)) return `<div class="net" role="status">${ic('cloud', 20)} Hors réseau — ${n} envoi${n > 1 ? 's' : ''} en attente, rien n'est perdu</div>`;
  if (n) return `<div class="net okb" role="status">${ic('send', 20)} Envoi en cours (${n})…</div>`;
  if (S.netDown || !navigator.onLine) return `<div class="net" role="status">${ic('cloud', 20)} Hors réseau — données du ${S.lastSync ? new Date(S.lastSync).toLocaleString('fr-FR', {day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit'}) : 'dernier passage'}</div>`;
  return '';
}
function paintNet() { const el = document.getElementById('netb'); if (el) { el.innerHTML = netBanner(); } }
function shell(body, title, sub, showBack) {
  const u = S.me;
  return `<header class="top">${showBack ? `<button class="ib" data-a="back" aria-label="Retour">${ic('back')}</button>` : `<img src="logo-rs.png" alt="Riviera Secrets">`}
  <div class="t">${esc(title)}${sub ? `<small>${esc(sub)}</small>` : ''}</div>
  <button class="av" data-a="menu" aria-label="Menu de ${esc(u.n)}">${avHTML(S.users.find(x => x.id === u.id) || u, 40)}</button></header>
  <div id="netb">${netBanner()}</div>
  <main>${body}</main>
  <nav class="nav" aria-label="Navigation">${navItems()}</nav>`;
}
function navItems() {
  const v = S.view; const b = (id, lab, icn, cur) => `<button data-a="root" data-v="${id}" ${cur ? 'aria-current="page"' : ''}>${ic(icn)}<span>${lab}</span></button>`;
  const fab = `<button class="fab" data-a="new" aria-label="Nouveau signalement">${ic('plus', 30)}<span>Nouveau signalement</span></button>`;
  const brand = `<div class="navbrand"><img src="logo-rs.png" alt="">Riviera Secrets<small>Travaux &amp; entretien</small></div>`;
  const home = b('home', 'Appartements', 'home', v === 'home' || v === 'apt');
  const tasks = b('tasks', isTech() ? 'Mes tâches' : 'Tâches', 'list', v === 'tasks');
  if (isAdmin()) return brand + home + tasks + fab + b('dash', 'Tableau', 'chart', v === 'dash' || v === 'refact') + b('settings', 'Réglages', 'gear', v === 'settings');
  return brand + home + fab + tasks;
}

/* ---------- connexion ---------- */
function vLogin() {
  const u = S.pick;
  if (!u) {
    const list = S.users.length ? `<div class="who">${S.users.map(x => `<button data-a="pick" data-id="${esc(x.id)}">${avHTML(x, 40)}<span><b>${esc(x.p)}</b><span>${ROLE[x.role] || ''}</span></span></button>`).join('')}</div>`
      : `<div class="empty">${S.busy ? 'Chargement…' : 'Connexion internet nécessaire pour la première ouverture.'}</div>${S.busy ? '' : `<button class="btn s w" data-a="reusers" style="margin-top:10px">Réessayer</button>`}`;
    return `<div class="lhero"><div class="brand"><img src="logo-rs.png" alt="">Riviera Secrets</div><div><div class="eyebrow">Cannes · Côte d'Azur</div><h1>Travaux &amp; entretien, <em>en toute sérénité.</em></h1></div></div>
    <div class="login"><p class="lab">Qui êtes-vous ?</p>${list}${S.loginMsg ? `<p class="err" role="alert">${esc(S.loginMsg)}</p>` : ''}</div>`;
  }
  const t = S.step === 'new1' ? 'Choisissez votre code à 4 chiffres' : S.step === 'new2' ? 'Retapez le même code pour confirmer' : 'Tapez votre code à 4 chiffres';
  const canChange = !S.needLogin || !S.queue.length;
  return `<div class="login">${canChange ? `<button class="btn s" data-a="unpick">${ic('back', 20)} Changer</button>` : ''}
  <div style="display:flex;align-items:center;gap:14px;margin-top:18px">${avHTML(u, 64)}<div><h1 style="margin:0">Bonjour <em>${esc(u.p)}</em></h1><p class="sub" style="margin:0">${t}</p></div></div>
  <div class="dots" aria-label="${S.pin.length} chiffres saisis">${[0, 1, 2, 3].map(i => `<i class="${i < S.pin.length ? 'on' : ''}"></i>`).join('')}</div>
  ${S.loginMsg ? `<p class="err" role="alert">${esc(S.loginMsg)}</p>` : ''}
  <div class="pin">${[1, 2, 3, 4, 5, 6, 7, 8, 9, '', 0, '⌫'].map(k => k === '' ? '<span></span>' : `<button data-a="key" data-k="${k}" aria-label="${k === '⌫' ? 'Effacer' : k}" ${S.busy ? 'disabled' : ''}>${k}</button>`).join('')}</div>
  <p class="hint" style="text-align:center">${S.busy ? 'Connexion…' : S.step === 'enter' ? 'Code oublié ? Flavio ou Melody peuvent le réinitialiser.' : 'Ce code vous sera demandé à chaque connexion. Ne le donnez à personne.'}</p></div>`;
}
async function loadUsers() {
  S.busy = true; render();
  try { const r = await api('users'); S.users = r.users; try { await DB.set('kv', 'users', r.users); } catch (e) {} S.loginMsg = ''; }
  catch (e) { if (!S.users.length) S.loginMsg = e.net ? '' : e.message; }
  S.busy = false; render();
}
async function doLogin(pin) {
  const u = S.pick; S.busy = true; render();
  try {
    const r = await api('login', {id: u.id, pin});
    S.token = r.token; S.me = r.me; S.needLogin = false; S.loginMsg = ''; S.pin = ''; S.pin1 = '';
    await DB.set('kv', 'session', {token: S.token, me: S.me}).catch(() => {});
    if (r.firstPin) toast('Code enregistré. Il vous sera demandé à chaque connexion.');
    S.busy = false; S.view = S.view || 'home';
    if (!S.base || (S.base.me && S.base.me.id !== S.me.id)) { S.base = null; S.loaded = false; S.view = 'home'; S.stack = []; }
    render(); await sync();
  } catch (e) {
    S.busy = false; S.pin = '';
    S.loginMsg = e.net ? 'Pas de réseau : la connexion demande internet.' : e.message;
    if (S.step === 'new2') { S.step = 'new1'; S.pin1 = ''; }
    render();
  }
}

/* ---------- écrans ---------- */
function loadingView() { return shell(S.netDown || !navigator.onLine ? `<div class="empty">Pas de réseau : les données se chargeront dès son retour.</div><button class="btn s w" data-a="resync" style="margin-top:10px">Réessayer</button>` : S.syncErr ? `<div class="empty">Chargement impossible : ${esc(S.syncErr)}</div><button class="btn s w" data-a="resync" style="margin-top:10px">Réessayer</button>` : `<div class="empty">Chargement des appartements…</div>`, 'Travaux', 'Riviera Secrets', false); }
function vHome() {
  const q = S.q.trim().toLowerCase();
  let L = S.apts.filter(a => !q || String(a.ref).includes(q) || (a.adr || '').toLowerCase().includes(q) || (a.nom || '').toLowerCase().includes(q) || (a.secteur || '').toLowerCase().includes(q));
  if (S.filt === 'open') L = L.filter(a => openN(a.ref)); if (S.filt === 'urg') L = L.filter(a => urgN(a.ref));
  const tot = S.ivs.filter(open).length, na = S.apts.filter(x => openN(x.ref)).length, nu = S.apts.filter(x => urgN(x.ref)).length;
  return shell(`<div class="hhero"><div class="eyebrow">Riviera Secrets · Cannes</div><h1>Bonjour <em>${esc(S.me.p)}</em>.</h1><p>${S.apts.length} biens · ${tot} tâche${tot > 1 ? 's' : ''} ouverte${tot > 1 ? 's' : ''}${nu ? ` · ${nu} urgence${nu > 1 ? 's' : ''}` : ''}</p></div><label class="search">${ic('search')}<input id="q" type="search" placeholder="Réf, rue, villa…" value="${esc(S.q)}" aria-label="Rechercher un appartement" autocomplete="off"></label>
  <div class="chips" role="group" aria-label="Filtre"><button class="chip" data-a="filt" data-f="all" aria-pressed="${S.filt === 'all'}">Tous (${S.apts.length})</button><button class="chip" data-a="filt" data-f="open" aria-pressed="${S.filt === 'open'}">Avec tâches (${na})</button><button class="chip" data-a="filt" data-f="urg" aria-pressed="${S.filt === 'urg'}">Urgences (${nu})</button></div>
  <div class="list">${L.map(a => { const o = openN(a.ref), u = urgN(a.ref); return `<button class="apt" data-a="apt" data-r="${a.ref}"><span class="ref">${a.ref}</span><span class="ad"><b>${esc(aname(a))}</b><span>${esc(asub(a))}</span></span><span class="pills">${u ? `<span class="pill u" title="Urgences">${u}</span>` : ''}${o ? `<span class="pill o" title="Tâches ouvertes">${o}</span>` : ''}</span></button>`; }).join('') || '<div class="empty">Aucun appartement ne correspond.</div>'}</div>
  <p class="hint">Pastille bleue : tâches ouvertes · rouge : urgences.</p>`, 'Appartements', `${S.apts.length} biens · ${tot} tâches ouvertes`);
}
function photos(arr, label) { arr = (arr || []).filter(okRef); if (!arr.length) return ''; return `<div class="ph">${arr.map(p => pic(p, label)).join('')}</div>`; }
function costLine(iv) {
  if (iv.code === 'INFO') return '';
  const tk = (iv.ticket || []).length;
  if (isAdmin()) {
    const c = cost(iv);
    return `<div class="cost"><span>${c == null ? '<span class="unk">Aucun ticket ni temps saisi</span>' : `Fournitures ${eur(iv.montant || 0)} + ${timeTxt(iv)}`}</span><b>${c == null ? '—' : eur(c)}</b><span style="flex-basis:100%">${offert(iv) ? `<span style="color:var(--ok);font-weight:700">Offert</span> · ` : ''}À la charge de : <b>${esc(iv.charge || '—')}</b></span>${refTxt(iv)}</div>`;
  }
  if (iv.montant != null || iv.minutes != null) return `<div class="cost"><span>Ticket ${iv.montant != null ? eur(iv.montant) : '—'} · temps ${dur(iv.minutes) || '—'}${iv.saisiPar ? ' · saisi par ' + esc(iv.saisiPar.split(' ')[0]) : ''}</span></div>`;
  return '';
}
function ivCard(iv, tap = true) {
  const st = iv.statut === 'info' ? '' : `<span class="tag s-${iv.statut}">${ST[iv.statut] || ''}</span>`;
  const real = iv.real, rp = real ? (real.photos || []).filter(okRef) : [], bp = (iv.photos || []).filter(okRef), nbwa = iv.nbwa || 0;
  const ba = real && !iv.direct && iv.code !== 'ENTRETIEN' && (bp.length || nbwa || rp.length);
  const before = bp.length ? photos(bp, 'Photo avant') : (nbwa ? `<div class="nophoto">${ic('img', 18)} ${nbwa} photo${nbwa > 1 ? 's' : ''} restée${nbwa > 1 ? 's' : ''} sur WhatsApp</div>` : '');
  const after = real ? (rp.length ? photos(rp, 'Photo après') : `<div class="nophoto">Pas de photo après</div>`) : '';
  const who = iv.direct && real ? real.par : iv.auteur;
  const pend = iv.pending === 'failed' ? '<span class="tag urgt">Envoi refusé</span>' : iv.pending ? '<span class="tag pend">En attente d\'envoi</span>' : '';
  const tks = (iv.ticket || []).filter(okRef);
  return `<div class="card ${tap ? 'tap' : ''}" ${tap ? `data-a="iv" data-id="${esc(iv.id)}" role="button" tabindex="0" aria-label="Ouvrir : ${esc(String((iv.direct && real ? real.desc : iv.desc) || '').slice(0, 80))}"` : ''}>
  <div class="ch"><span class="tag c-${iv.code}">${ic(CI[iv.code] || 'info', 14)}${CODEL[iv.code] || iv.code}</span>${st}${iv.urgent ? '<span class="tag urgt">URGENT</span>' : ''}${pend}${iv.code !== 'INFO' && iv.charge ? `<span class="tag c-INFO">${PAYTAG(iv.charge)}</span>` : ''}${tap && S.view !== 'apt' ? `<span class="tag c-INFO">Réf ${iv.ref}</span>` : ''}</div>
  <div class="ttl">${esc(iv.direct && real ? real.desc : iv.desc)}</div>
  <div class="meta">${avHTML(uOf(who), 22)}<span>${esc(who)} · ${esc(iv.piece || 'Pièce non précisée')} · ${fd(iv.date)} ${esc(iv.heure || '')}</span></div>
  ${iv.direct ? photos(rp, 'Photo') : ba ? `<div class="ba"><figure><figcaption>AVANT</figcaption>${before || '<div class="nophoto">Pas de photo</div>'}</figure><figure><figcaption>APRÈS</figcaption>${after}</figure></div>` : before}
  ${real && !iv.direct ? `<div class="done"><b style="color:var(--ok)">Réalisé</b> le ${fd(real.date)} par ${esc(real.par)}${real.desc ? ' : ' + esc(real.desc) : ''}</div>` : ''}
  ${iv.comments.length ? (() => { const c = iv.comments[iv.comments.length - 1]; return `<div class="done" style="display:flex;gap:6px;align-items:flex-start">${ic('chat', 16)}<span>${iv.statut === 'encours' ? '<b style="color:var(--warn)">En cours</b> · ' : ''}<b>${esc(String(c.who).split(' ')[0])}</b> : ${esc(c.t)}${iv.comments.length > 1 ? ` <span class="x">(+${iv.comments.length - 1})</span>` : ''}</span></div>`; })() : ''}
  ${costLine(iv)}${tks.length ? `<div class="tkrow"><span class="lab">${tks.length > 1 ? 'Tickets / factures' : 'Ticket / facture'}</span><div class="ph sm">${tks.map((k, n) => pic(k, tks.length > 1 ? 'Ticket ' + (n + 1) : 'Ticket')).join('')}</div></div>` : ''}${iv.wa ? '<div class="src">Importé de WhatsApp</div>' : ''}</div>`;
}
function vApt() {
  const a = apt(S.p.ref); if (!a) { S.view = 'home'; return vHome(); }
  const L = ivOf(a.ref).slice().sort((x, y) => (lastDate(y) + (y.real ? y.real.heure : y.heure)).localeCompare(lastDate(x) + (x.real ? x.real.heure : x.heure)));
  const o = openN(a.ref), sent = S.sent.filter(s => s.ref === a.ref), fr = S.frais.filter(f => f.ref === a.ref);
  const tabs = `<div class="tabs" role="tablist"><button role="tab" data-a="tab" data-t="hist" aria-selected="${S.tab === 'hist'}">Historique</button><button role="tab" data-a="tab" data-t="infos" aria-selected="${S.tab === 'infos'}">Fiche</button>${isAdmin() ? `<button role="tab" data-a="tab" data-t="envois" aria-selected="${S.tab === 'envois'}">Envois</button>` : ''}</div>`;
  let body = '';
  if (S.tab === 'hist') {
    const act = `<div class="acts"><button class="btn p" data-a="new" data-r="${a.ref}">${ic('plus', 20)} Signaler</button>${isAdmin() ? `<button class="btn s" data-a="frais" data-r="${a.ref}">${ic('euro', 20)} Frais annexe</button>` : `<button class="btn s" data-a="tab" data-t="infos">${ic('lock', 20)} Codes &amp; clés</button>`}</div>`;
    const rep = isAdmin() && FEAT.reports ? `<div class="acts"><button class="btn s" data-a="rep" data-k="equipe" data-r="${a.ref}">${ic('send', 20)} Rapport équipe</button><button class="btn s" data-a="rep" data-k="proprio" data-r="${a.ref}">${ic('file', 20)} Rapport propriétaire</button></div><button class="btn s w" data-a="rep" data-k="carnet" data-r="${a.ref}" style="margin:0 0 14px">${ic('sofa', 20)} Carnet d'entretien annuel</button>` : '';
    body = act + rep + (fr.length || L.length ? taskBoard('apt', L, {infos: true, frais: isAdmin() ? fr : null}) : '<div class="empty">Aucune intervention pour l\'instant.<br>Le bouton « Signaler » crée la première.</div>');
  } else if (S.tab === 'infos') body = vInfos(a, a.info || {});
  else body = `<h2>Rapports et carnets envoyés</h2>${sent.length ? sent.map(s => `<div class="row"><span><b>${s.kind === 'carnet' ? 'Carnet d\'entretien' : s.kind === 'proprio' ? 'Rapport propriétaire' : 'Rapport équipe'}</b><br><span class="x">${esc(s.per)} · ${esc(s.dest)}</span></span><span class="x">${fd(s.date)}<br>${s.draft ? 'Brouillon dans le Gmail de ' + esc(s.box || '') : 'Envoyé'}</span></div>`).join('') : '<div class="empty">Aucun rapport envoyé pour cet appartement.</div>'}`;
  const head = `<div class="hero"><div class="r">Réf ${a.ref}</div><div class="a">${esc(a.nom ? a.nom + ' · ' : '')}${esc(a.adr || 'Adresse à confirmer')}</div><div class="m">${[etage(a), a.secteur, o ? o + ' tâche' + (o > 1 ? 's' : '') + ' ouverte' + (o > 1 ? 's' : '') : 'Aucune tâche ouverte'].filter(Boolean).map(esc).join(' · ')}</div>${isAdmin() && a.owner ? `<div class="m">Propriétaire (IMO) : ${esc(a.owner)}</div>` : ''}</div>`;
  return shell(head + tabs + body, 'Réf ' + a.ref, a.nom || a.adr || '', true);
}
function fv(v) { return v || v === 0 ? esc(v) : '<span class="unk">À renseigner</span>'; }
function vInfos(a, inf) {
  const ed = isAdmin();
  const F = (id, lab, ph) => ed ? `<div class="f"><label for="i_${id}">${lab}</label><input class="inp" id="i_${id}" data-info="${id}" value="${esc(inf[id] || '')}" placeholder="${ph || ''}" autocomplete="off"></div>` : `<dt>${lab}</dt><dd>${fv(inf[id])}</dd>`;
  const sg = (id, lab, opts) => `<div class="f"><span class="lab">${lab}</span><div class="seg">${opts.map(o => `<button ${ed ? `data-a="iset" data-k="${id}" data-v="${esc(o)}"` : 'disabled'} aria-pressed="${inf[id] === o}">${esc(o)}</button>`).join('')}</div>${!inf[id] && !ed ? '<div class="hint">À renseigner</div>' : ''}${inf[id] && !opts.includes(inf[id]) ? `<div class="hint">${esc(inf[id])}</div>` : ''}</div>`;
  return `<p class="priv">${ic('lock', 16)} Visible par toute l'équipe${ed ? ', modifiable par Flavio et Melody' : ''}. N'apparaît jamais dans les rapports propriétaires.</p>
  <div class="card"><dl class="info"><dt>Adresse (fichier IMO)</dt><dd>${fv(a.adr)}</dd><dt>Étage (fichier IMO)</dt><dd>${fv(etage(a))}</dd></dl>${sg('asc', 'Ascenseur', ['Oui', 'Non'])}</div>
  <h2>Codes d'accès</h2><div class="card">${ed ? '' : '<dl class="info">'}${F('digi', 'Digicode', 'ex. A1234')}${F('portail', 'Portail')}${F('badge', 'Badge')}${ed ? '' : '</dl>'}</div>
  <h2>Clés</h2><div class="card">${KEYS.map(([k, n]) => `<div class="row"><span>${esc(n)}</span>${ed ? `<span class="cnt"><button data-a="key-" data-k="${k}" aria-label="Retirer une clé ${esc(n)}">−</button><b>${inf[k] || 0}</b><button data-a="key+" data-k="${k}" aria-label="Ajouter une clé ${esc(n)}">+</button></span>` : `<b>${inf[k] || '—'}</b>`}</div>`).join('')}
  ${sg('det', 'Qui détient les clés', DETS)}</div>
  <h2>Wi-Fi</h2><div class="card">${ed ? '' : '<dl class="info">'}${F('ssid', 'Nom du réseau')}${F('wpw', 'Mot de passe')}${ed ? '' : '</dl>'}</div>
  <h2>Infos utiles</h2><div class="card">${ed ? '' : '<dl class="info">'}${F('compt', 'Compteurs (eau, élec, gaz)')}${F('poub', 'Local poubelles')}${F('park', 'Place de parking')}${F('cons', 'Consignes particulières')}${ed ? '' : '</dl>'}</div>
  <h2>Entretien et nettoyage</h2><div class="card">${ENT.map(([id, l, icn]) => `<div class="ent"><div class="eh">${ic(icn, 20)}<span style="flex:1">${l}</span><button class="chip" data-a="entdone" data-k="${id}" style="min-height:40px;font-size:14px">${ic('check', 16)} Fait aujourd'hui</button></div>
  ${ed ? `<div class="ed"><div><label for="${id}_last">Dernier passage</label><input class="inp" type="date" id="${id}_last" data-info="${id}_last" value="${esc(inf[id + '_last'] || '')}"></div><div><label for="${id}_next">Prochaine échéance</label><input class="inp" type="date" id="${id}_next" data-info="${id}_next" value="${esc(inf[id + '_next'] || '')}"></div></div>` : `<div class="meta">Dernier passage : ${inf[id + '_last'] ? fd(inf[id + '_last']) : '<span class="unk">aucun</span>'} · Prochaine échéance : ${inf[id + '_next'] ? fd(inf[id + '_next']) : '<span class="unk">non fixée</span>'}</div>`}</div>`).join('')}<p class="hint">« Fait aujourd'hui » note le passage dans l'historique. Rappel 30 jours avant chaque échéance.</p></div>`;
}
function vIv() {
  const iv = S.ivs.find(i => i.id === S.p.id); if (!iv) { S.view = 'home'; return vHome(); }
  const a = apt(iv.ref);
  let acts = '';
  if (open(iv)) acts = `<div class="acts">${iv.statut === 'afaire' ? `<button class="btn s" data-a="encours">En cours</button>` : '<span></span>'}<button class="btn p" data-a="realise">Réalisé</button></div>`;
  if (iv.statut === 'realise') acts = `<button class="btn s w" data-a="realise" style="margin-bottom:12px">${isAdmin() ? 'Modifier ticket, temps et photos' : 'Compléter ticket et temps'}</button>`;
  const adm = iv.code !== 'INFO' ? `<h2>Qui paie ?</h2>${paySel(iv.charge, 'charge')}` : '';
  const hist = `<h2>Commentaires</h2>${iv.comments.length ? `<div class="card">${iv.comments.map(c => `<div class="row" style="align-items:flex-start"><span style="display:flex;gap:10px">${avHTML(uOf(c.who), 28)}<span><b>${esc(String(c.who).split(' ')[0])}</b> <span class="x">${fd(c.d)}${c.h ? ' ' + esc(c.h) : ''}${c.pending ? ' · en attente d\'envoi' : ''}</span><br>${esc(c.t)}</span></span></div>`).join('')}</div>` : '<p class="sub">Aucun commentaire pour l\'instant.</p>'}
  <div class="f"><label for="cm" class="vis">Nouveau commentaire</label><div class="mic"><textarea class="inp" id="cm" placeholder="Écrire un commentaire…"></textarea><button class="ib" data-a="mic" aria-label="Dicter">${ic('mic')}</button></div></div>
  <button class="btn s w" data-a="addcm">${ic('chat', 20)} Ajouter le commentaire</button>`;
  const del = canDelIv(iv) ? `<button class="btn s w del" data-a="ivdel" style="margin-top:22px">${ic('x', 20)} Supprimer ${iv.code === 'INFO' ? 'cette info' : 'ce signalement'}</button><p class="hint">${isAdmin() ? 'Il part dans la corbeille (Réglages) : vous pourrez le restaurer.' : 'Possible tant qu\'il n\'est pas réalisé. Flavio et Melody peuvent le restaurer.'}</p>` : '';
  return shell(acts + ivCard(iv, false) + adm + hist + del, `Réf ${a ? a.ref : iv.ref}`, CODEL[iv.code] || '', true);
}
// suppression : Flavio et Melody tout (sauf ce qui est déjà refacturé) ; un employé seulement son propre signalement pas encore réalisé
const canDelIv = iv => !iv.refact && (isAdmin() || (!!S.me && iv.auteur === S.me.n && !iv.wa && iv.statut !== 'realise'));
function photoPicker(key) {
  const L = (S.draft && S.draft[key]) || [];
  const nm = key === 'tk' ? 'Ticket' : 'Photo';
  // trois façons d'ajouter : appareil photo, galerie, ou fichier PDF (facture, rapport d'entretien…)
  return `<div class="pbtn p3"><label class="btn s">${ic('cam', 20)} Photo<input class="vis" type="file" accept="image/*" capture="environment" data-ph="${key}"></label><label class="btn s">${ic('img', 20)} Galerie<input class="vis" type="file" accept="image/*" multiple data-ph="${key}"></label><label class="btn s">${ic('file', 20)} PDF<input class="vis" type="file" accept="application/pdf,.pdf,image/*" multiple data-ph="${key}"></label></div>
  ${L.length ? `<div class="phs" data-gal="1">${L.map((u, i) => `<div class="th">${pic(u, nm + ' ' + (i + 1))}<button data-a="delph" data-k="${key}" data-i="${i}" aria-label="Retirer ${nm.toLowerCase()} ${i + 1}">${ic('x', 16)}</button></div>`).join('')}</div><p class="hint" style="margin-top:4px">Touchez une vignette pour la voir en grand.</p>` : ''}`;
}
function micField(id, label, ph, val) { return `<div class="f"><label for="${id}">${label} <span class="opt">(facultatif)</span></label><div class="mic"><textarea class="inp" id="${id}" data-d="${id}" placeholder="${ph}">${esc(val || '')}</textarea><button class="ib" data-a="mic" aria-label="Dicter">${ic('mic')}</button></div></div>`; }
const newOk = d => !!(d.ref && d.code && (d.av.length || (d.desc || '').trim()) && (d.code === 'INFO' || d.charge));
function vNew() {
  const d = S.draft; const a = d.ref ? apt(d.ref) : null; const ok = newOk(d);
  return shell(`<div class="f"><span class="lab">Appartement</span><button class="picker" data-a="pickapt">${a ? `<b>${a.ref}</b><span>${esc(aname(a))}</span>` : `<b style="font-size:17px;color:var(--bd)">Choisir l'appartement</b>`}</button></div>
  <div class="f"><span class="lab">Photos</span>${photoPicker('av')}</div>
  <div class="f"><span class="lab">Code</span><div class="codes">${CODES.map(c => `<button data-a="code" data-v="${c[0]}" aria-pressed="${d.code === c[0]}">${ic(CI[c[0]], 26)}<span>${c[1]}<small>${c[2]}</small></span></button>`).join('')}</div></div>
  ${d.code && d.code !== 'INFO' ? `<div class="f"><span class="lab">Qui paie ?</span>${paySel(d.charge, 'dpay')}</div>` : ''}
  <div class="f"><button class="urgsw" role="switch" aria-checked="${d.urgent}" data-a="urg"><span><b>${d.urgent ? 'Urgent' : 'Pas urgent'}</b><br><span class="hint" style="margin:0">${d.urgent ? 'Flavio et Melody sont prévenus par e-mail tout de suite' : 'Touchez pour marquer urgent'}</span></span><span class="knob"></span></button></div>
  <div class="f"><span class="lab">Pièce <span class="opt">(facultatif)</span></span><div class="chips" style="margin:0">${PIECES.map(p => `<button class="chip" data-a="piece" data-v="${p}" aria-pressed="${d.piece === p}">${p}</button>`).join('')}</div></div>
  ${micField('desc', 'Description courte', 'ex. Fuite sous l\'évier', d.desc)}
  <button class="btn p w" data-a="send" ${ok ? '' : 'disabled'}>${ic('send', 20)} Envoyer le signalement</button>
  <p class="hint" id="okhint" style="text-align:center">${ok ? 'Tout est prêt.' : 'Il faut un appartement, un code et une photo ou une description.'}</p>`, 'Nouveau signalement', 'Photo, code, envoyer', true);
}
function vTasks() {
  const sub = S.p.sub || 'list';
  const L = S.ivs.filter(open).sort((x, y) => (y.urgent - x.urgent) || x.date.localeCompare(y.date));
  const tabs = `<div class="tabs" role="tablist"><button role="tab" data-a="tsub" data-t="list" aria-selected="${sub === 'list'}">Tâches (${L.length} à faire)</button><button role="tab" data-a="tsub" data-t="tour" aria-selected="${sub === 'tour'}">Tournée de la semaine</button></div>`;
  let body = '';
  if (sub === 'list') body = taskBoard('tasks', S.ivs.filter(i => i.code !== 'INFO' && i.statut !== 'info'), {infos: false, frais: null});
  else {
    const g = {}; L.forEach(iv => { const a = apt(iv.ref) || {secteur: ''}; const k = (a.secteur || 'Sans secteur').toLowerCase().replace(/^rue\s+/, '').replace(/[’']/g, "'").trim(); (g[k] = g[k] || {lab: a.secteur || 'Sans secteur', refs: {}}); g[k].refs[iv.ref] = (g[k].refs[iv.ref] || 0) + 1; });
    body = `<p class="sub">Appartements avec une tâche ouverte, regroupés par secteur (colonne « Secteur » du fichier IMO).</p>` + (Object.keys(g).length ? Object.values(g).map(s => `<div class="card"><div class="ttl">${esc(s.lab)}</div>${Object.entries(s.refs).map(([r, n]) => `<button class="apt" data-a="apt" data-r="${r}" style="margin-top:8px"><span class="ref">${r}</span><span class="ad"><b>${esc(apt(+r) ? aname(apt(+r)) : '')}</b></span><span class="pills"><span class="pill o">${n}</span></span></button>`).join('')}</div>`).join('') : '<div class="empty">Aucune tâche ouverte.</div>');
  }
  return shell(tabs + body, isTech() ? 'Mes tâches' : 'Tâches', `${L.length} à faire · urgentes en premier`);
}
/* ---------- tâches : dossiers « À faire » / « Réalisées » et filtres (urgent, à faire, réalisée, mois, période) ---------- */
const TF0 = () => ({st: 'all', per: 'all', m: null, from: '', to: '', open: {todo: true}, lim: {}});
const tfOf = c => S.tf[c] || (S.tf[c] = TF0());
const PER = [['all', 'Toute période'], ['m0', 'Ce mois-ci'], ['m1', 'Le mois dernier'], ['d90', 'Les 3 derniers mois'], ['y0', 'Cette année'], ['mon', 'Un mois précis…'], ['rng', 'Une période précise…']];
const ymdOf = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
const monthName = (y, m) => new Date(y, m - 1, 15).toLocaleDateString('fr-FR', {month: 'long', year: 'numeric'});
function perRange(f) {
  const t = new Date(), y = t.getFullYear(), m = t.getMonth() + 1, ms = (yy, mm) => [yy + '-' + pad(mm) + '-01', yy + '-' + pad(mm) + '-' + pad(new Date(yy, mm, 0).getDate())];
  switch (f.per) {
    case 'm0': return ms(y, m);
    case 'm1': return m === 1 ? ms(y - 1, 12) : ms(y, m - 1);
    case 'd90': return [ymdOf(new Date(t.getTime() - 90 * 864e5)), td()];
    case 'y0': return [y + '-01-01', y + '-12-31'];
    case 'mon': { const [yy, mm] = f.m || [y, m]; return ms(yy, mm); }
    case 'rng': { if (!f.from && !f.to) return null; let a = f.from || '0000-01-01', b = f.to || '9999-12-31'; if (a > b) [a, b] = [b, a]; return [a, b]; }
  }
  return null;
}
function perLabel(f) {
  if (f.per === 'mon') { const t = new Date(), [y, m] = f.m || [t.getFullYear(), t.getMonth() + 1]; return monthName(y, m); }
  if (f.per === 'rng') { const R = perRange(f); return R ? (f.from && f.to ? 'du ' + fd(R[0]) + ' au ' + fd(R[1]) : f.from ? 'depuis le ' + fd(f.from) : 'jusqu\'au ' + fd(f.to)) : 'toute période'; }
  return (PER.find(p => p[0] === f.per) || PER[0])[1].toLowerCase();
}
function taskBoard(c, items, o) {
  const f = tfOf(c), R = perRange(f), inR = d => !R || (!!d && d >= R[0] && d <= R[1]);
  const todo = items.filter(i => open(i) && inR(i.date)).sort((x, y) => (y.urgent - x.urgent) || x.date.localeCompare(y.date) || String(x.heure).localeCompare(String(y.heure)));
  const done = items.filter(i => i.statut === 'realise' && inR(lastDate(i))).sort((x, y) => (lastDate(y) + (y.real ? y.real.heure : '')).localeCompare(lastDate(x) + (x.real ? x.real.heure : '')));
  const info = o.infos ? items.filter(i => i.statut === 'info' && inR(i.date)).sort((x, y) => (y.date + y.heure).localeCompare(x.date + x.heure)) : [];
  const fr = o.frais ? o.frais.filter(x => inR(x.date)).sort((x, y) => String(y.date).localeCompare(String(x.date))) : null;
  const urg = todo.filter(i => i.urgent);
  const st = f.st === 'info' && !o.infos ? 'all' : f.st;
  const chip = (v, lab, n, cls) => `<button class="chip${cls ? ' ' + cls : ''}" data-a="tfst" data-c="${c}" data-v="${v}" aria-pressed="${st === v}">${lab}${n == null ? '' : ` <span class="cnt">${n}</span>`}</button>`;
  const bar = `<div class="tfbar"><div class="chips tfst" role="group" aria-label="Afficher">${chip('all', 'Tout')}${chip('urg', 'Urgent', urg.length, urg.length ? 'urgc' : '')}${chip('todo', 'À faire', todo.length)}${chip('done', 'Réalisées', done.length)}${o.infos ? chip('info', 'Infos', info.length) : ''}</div>
  <div class="tfper"><label class="persel">${ic('cal', 18)}<span class="vis">Période</span><select data-tf="per" data-c="${c}">${PER.map(p => `<option value="${p[0]}" ${f.per === p[0] ? 'selected' : ''}>${p[1]}</option>`).join('')}</select></label>
  ${f.per === 'mon' ? (() => { const t = new Date(), [y, m] = f.m || [t.getFullYear(), t.getMonth() + 1]; return `<div class="mstep"><button class="btn s" data-a="tfmon" data-c="${c}" data-d="-1" aria-label="Mois précédent">‹</button><b>${monthName(y, m)}</b><button class="btn s" data-a="tfmon" data-c="${c}" data-d="1" aria-label="Mois suivant">›</button></div>`; })() : ''}
  ${f.per === 'rng' ? `<div class="rng"><label>Du<input class="inp" type="date" data-tf="from" data-c="${c}" value="${esc(f.from)}"></label><label>Au<input class="inp" type="date" data-tf="to" data-c="${c}" value="${esc(f.to)}"></label></div>` : ''}
  ${f.per !== 'all' || st !== 'all' ? `<button class="lnk" data-a="tfreset" data-c="${c}">Tout afficher</button>` : ''}</div></div>`;
  const folder = (k, lab, icn, list, render, empty) => {
    const forced = st === k || (st === 'urg' && k === 'todo'), isOpen = forced || !!f.open[k], lim = f.lim[k] || 30, n = list.length;
    return `<section class="fold${isOpen ? ' on' : ''}${k === 'todo' ? ' todo' : ''}" data-fold="${k}"><button class="foldh" data-a="fold" data-c="${c}" data-k="${k}" aria-expanded="${isOpen}" ${forced ? 'aria-disabled="true"' : ''}>${ic(icn, 20)}<b>${lab}</b><span class="pill${k === 'todo' && n ? ' o' : ''}">${n}</span>${k === 'todo' && urg.length && st !== 'urg' ? `<span class="pill u" title="Urgentes">${urg.length} urgente${urg.length > 1 ? 's' : ''}</span>` : ''}<span class="chev" aria-hidden="true">${ic('back', 18)}</span></button>
    ${isOpen ? (n ? `<div class="cards">${list.slice(0, lim).map(render).join('')}</div>${n > lim ? `<button class="btn s w more" data-a="tfmore" data-c="${c}" data-k="${k}">Afficher ${Math.min(30, n - lim)} de plus (${n - lim} restante${n - lim > 1 ? 's' : ''})</button>` : ''}` : `<div class="empty">${empty}</div>`) : ''}</section>`;
  };
  const per = R ? ' sur la période (' + perLabel(f) + ')' : '';
  let html = bar;
  if (st === 'urg') html += folder('todo', 'Urgentes à faire', 'alert', urg, iv => ivCard(iv), 'Aucune tâche urgente à faire' + per + '.');
  else {
    if (st === 'all' || st === 'todo') html += folder('todo', 'À faire', 'list', todo, iv => ivCard(iv), 'Aucune tâche à faire' + per + '.');
    if (st === 'all' || st === 'done') html += folder('done', 'Réalisées', 'check', done, iv => ivCard(iv), 'Aucune tâche réalisée' + per + '.');
    if (o.infos && (st === 'all' || st === 'info')) html += folder('info', 'Infos et mesures', 'info', info, iv => ivCard(iv), 'Aucune info' + per + '.');
    if (fr && st === 'all') html += folder('frais', 'Frais annexes', 'euro', fr, fraisCard, 'Aucun frais annexe' + per + '.');
  }
  return html;
}
function fraisCard(f) {
  return `<div class="card tap" data-a="fr" data-id="${esc(f.id)}" role="button" tabindex="0" aria-label="Ouvrir le frais ${esc(f.four)}"><div class="ch"><span class="tag c-DEMANDE">FRAIS ANNEXE</span><span class="tag c-INFO">${esc(f.cat)}</span>${f.pending ? '<span class="tag pend">En attente d\'envoi</span>' : ''}</div><div class="ttl">${esc(f.four)}</div><div class="meta">${fd(f.date)}${f.com ? ' · ' + esc(f.com) : ''}</div><div class="cost"><span>À la charge de : <b>${esc(f.charge)}</b></span><b>${f.montant == null ? '—' : eur(f.montant)}</b></div>${okRef(f.pj) ? `<div class="tkrow" data-gal="1"><span class="lab">Facture</span><div class="ph sm">${pic(f.pj, 'Facture')}</div></div>` : ''}</div>`;
}
function vFraisD() {
  const f = S.frais.find(x => x.id === S.p.id); if (!f) { S.view = 'home'; return vHome(); }
  const a = apt(f.ref), row = (l, v) => `<dt>${l}</dt><dd>${v}</dd>`;
  const locked = !!f.refact;
  return shell(`<div class="card"><div class="ch"><span class="tag c-DEMANDE">FRAIS ANNEXE</span><span class="tag c-INFO">${esc(f.cat)}</span>${f.pending ? '<span class="tag pend">En attente d\'envoi</span>' : ''}</div>
  <div class="ttl" style="font-size:20px">${esc(f.four)}</div>
  <div style="font-family:var(--serif);font-size:38px;font-weight:600;line-height:1.1;margin:6px 0">${f.montant == null ? '—' : eur(f.montant)}</div>
  <dl class="info">${row('Appartement', a ? `Réf ${a.ref} · ${esc(aname(a))}` : 'Réf ' + f.ref)}${row('Date', fd(f.date))}${row('Catégorie', esc(f.cat))}${row('À la charge de', `<b>${esc(f.charge)}</b>${f.charge !== 'Propriétaire' ? ' (rien n\'est facturé au propriétaire)' : ''}`)}${row('Commentaire', f.com ? esc(f.com) : '<span class="unk">Aucun</span>')}${row('Refacturé', f.refact ? 'Oui, rapport du ' + fd(f.refact.date) : 'Pas encore')}</dl>
  ${okRef(f.pj) ? `<div class="tkrow" data-gal="1"><span class="lab">Facture</span><div class="ph">${pic(f.pj, 'Facture')}</div><p class="hint">Touchez la facture pour la voir en grand.</p></div>` : '<p class="hint">Aucune facture jointe.</p>'}</div>
  ${locked ? '<p class="hint">Déjà refacturé dans un rapport envoyé : ni modification ni suppression possibles.</p>' : `<div class="acts"><button class="btn s" data-a="fedit">${ic('file', 20)} Modifier</button><button class="btn s del" data-a="fdel">${ic('x', 20)} Supprimer</button></div>`}`, 'Frais annexe', a ? 'Réf ' + a.ref : '', true);
}
function inMonth(s, y, m) { return s && s.startsWith(y + '-' + pad(m)); }
function vDash() {
  const today = new Date();
  if (!S.month) S.month = [today.getFullYear(), today.getMonth() + 1]; const [y, m] = S.month;
  const mn = new Date(y, m - 1, 15).toLocaleDateString('fr-FR', {month: 'long', year: 'numeric'});
  const R = S.ivs.filter(i => i.real && inMonth(i.real.date, y, m)), F = S.frais.filter(f => inMonth(f.date, y, m) && f.montant != null);
  const teamMin = R.filter(i => i.minutes).reduce((s, i) => s + i.minutes, 0); const byP = {}; R.filter(i => i.minutes).forEach(i => byP[tpar(i)] = (byP[tpar(i)] || 0) + i.minutes); const mxP = Math.max(1, ...Object.values(byP));
  const refa = R.filter(i => i.charge === 'Propriétaire' && i.code !== 'INFO').reduce((s, i) => s + (cost(i) || 0), 0) + F.filter(f => f.charge === 'Propriétaire').reduce((s, f) => s + f.montant, 0);
  const offW = w => R.filter(i => i.charge === w).reduce((s, i) => s + (cost(i) || 0), 0) + F.filter(f => f.charge === w).reduce((s, f) => s + f.montant, 0); const offLoc = offW('Locataire'), offRS = offW('Riviera Secrets'), off = offLoc + offRS;
  const byA = {}; R.filter(i => i.minutes).forEach(i => byA[i.ref] = (byA[i.ref] || 0) + i.minutes); const mx = Math.max(1, ...Object.values(byA));
  const KW = [['Ampoules / spots', /ampoule|spot/i], ["Chasse d'eau", /chasse d.eau/i], ['Bondes', /bonde/i], ['Fuites', /fuite/i], ['Rideaux', /rideau/i], ['Joints', /joint/i]];
  const rec = KW.map(([l, re]) => { const hits = S.ivs.filter(i => re.test((i.desc || '') + ' ' + (i.real ? i.real.desc : ''))); return {l, n: hits.length, refs: [...new Set(hits.map(h => h.ref))]}; }).filter(x => x.n >= 2).sort((a, b) => b.n - a.n);
  const old = S.ivs.filter(i => open(i) && ago(i.date) > 3).length, noT = S.ivs.filter(i => i.statut === 'realise' && i.code !== 'INFO' && i.montant == null && i.minutes == null).length;
  const nextC = S.congres.map(c => ({c, al: new Date(new Date(c[1] + 'T12:00:00') - 30 * 864e5)})).find(x => new Date(x.c[1] + 'T12:00:00') > today);
  const apOpen = new Set(S.ivs.filter(open).map(i => i.ref)).size;
  const quiet = S.apts.filter(a => !S.ivs.some(i => i.ref === a.ref && ago(lastDate(i)) <= 90)).length;
  const dts = t => t.toLocaleDateString('fr-FR', {day: 'numeric', month: 'long'});
  const TB = toBill(), TBk = Object.keys(TB); let tbSum = 0, tbN = 0, tbMiss = 0; TBk.forEach(r => { TB[r].iv.forEach(i => { tbN++; const c = cost(i); if (c == null) tbMiss++; else tbSum += c; }); TB[r].fr.forEach(f => { tbN++; tbSum += f.montant || 0; }); });
  const upc = S.congres.map((c, i) => ({c, i})).filter(x => new Date(x.c[2] + 'T23:59:00') >= today); if (S.cong == null || !upc.some(x => x.i === S.cong)) S.cong = (upc[0] || {i: 0}).i; const C = S.congres[S.cong];
  let congHtml = '<div class="empty">Aucun congrès à venir dans la base.</div>';
  if (C) {
    const blk = S.apts.map(a => { const o = openN(a.ref), inf = a.info || {}, late = ENT.filter(([id]) => inf[id + '_next'] && inf[id + '_next'] < C[1]).map(e => e[1]); return {a, o, late}; }).filter(x => x.o || x.late.length).sort((p, q) => q.o - p.o);
    const ready = S.apts.length - blk.length, pct = S.apts.length ? Math.round(ready / S.apts.length * 100) : 0;
    congHtml = `<div class="chips" role="group" aria-label="Congrès" style="flex-wrap:nowrap;overflow-x:auto;padding-bottom:4px">${upc.map(x => `<button class="chip" style="flex:none" data-a="cong" data-i="${x.i}" aria-pressed="${x.i === S.cong}">${esc(x.c[0])}</button>`).join('')}</div>
    <div class="card"><div style="display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap"><b>${esc(C[0])}</b><span class="x">du ${fd(C[1])} au ${fd(C[2])}${C[3] ? ' (' + esc(C[3]) + ')' : ''}</span></div>
    <div style="display:flex;align-items:baseline;gap:10px;margin:6px 0"><span style="font-family:var(--serif);font-size:46px;font-weight:600;line-height:1;white-space:nowrap">${pct} %</span><span class="x">${ready} appartements prêts sur ${S.apts.length}</span></div>
    <div style="height:12px;border-radius:6px;background:var(--surf);overflow:hidden" role="img" aria-label="${pct} % prêts"><i style="display:block;height:100%;width:${pct}%;background:var(--ok)"></i></div>
    <p class="hint">Prêt = aucune tâche ouverte et aucun entretien dont l'échéance tombe avant le congrès.</p>
    ${blk.length ? `<p class="lab" style="margin:12px 0 0">À traiter avant le congrès (${blk.length})</p><div class="list" style="margin-top:6px">${blk.map(x => `<button class="apt" data-a="apt" data-r="${x.a.ref}"><span class="ref">${x.a.ref}</span><span class="ad"><b>${[x.o ? x.o + ' tâche' + (x.o > 1 ? 's' : '') + ' ouverte' + (x.o > 1 ? 's' : '') : '', x.late.length ? x.late.join(', ') + ' à faire' : ''].filter(Boolean).map(esc).join(' · ')}</b><span>${esc(aname(x.a))}</span></span></button>`).join('')}</div>` : ''}</div>`;
  }
  const ents = (() => { const L = []; S.apts.forEach(a => { const inf = a.info || {}; ENT.forEach(([id, l]) => { const n = inf[id + '_next']; if (n && ago(n) >= -60) L.push({r: a.ref, l, n}); }); }); L.sort((p, q) => p.n.localeCompare(q.n)); return L.length ? `<div class="card">${L.map(e => `<div class="row"><span><b>Réf ${e.r}</b> · ${esc(e.l)}</span><span class="x" style="white-space:nowrap">${fd(e.n)}${ago(e.n) > 0 ? ' (en retard)' : ''}</span></div>`).join('')}</div>` : '<div class="empty">Aucune échéance dans les 60 jours. Les dates se saisissent dans la fiche de chaque appartement (onglet Fiche, Entretien et nettoyage).</div>'; })();
  return shell(`<button class="card tap" data-a="refact" style="border-color:var(--warn)"><div class="ch"><span class="tag pend">${ic('euro', 14)} RESTE À REFACTURER</span></div><div style="font-family:var(--serif);font-size:38px;font-weight:600;line-height:1.05">${eur(tbSum)}</div><div class="meta"><span>${tbN} intervention${tbN > 1 ? 's' : ''} et frais dans ${TBk.length} appartement${TBk.length > 1 ? 's' : ''}${tbMiss ? ` · <b style="color:var(--warn)">${tbMiss} sans montant saisi</b>` : ''}</span></div><div class="hint">Voir le détail ›</div></button>
  <h2>Prêt pour le congrès</h2>${congHtml}
  <h2>Activité du mois</h2>
  <div class="acts" style="grid-template-columns:52px minmax(0,1fr) 52px;align-items:center"><button class="btn s" data-a="mon" data-d="-1" aria-label="Mois précédent">‹</button><b style="text-align:center;font-size:18px;text-transform:capitalize">${mn}</b><button class="btn s" data-a="mon" data-d="1" aria-label="Mois suivant">›</button></div>
  <div class="kpis"><div class="kpi"><div class="v">${R.length}</div><div class="l">interventions réalisées</div></div><div class="kpi"><div class="v">${dur(teamMin) || '0 h'}</div><div class="l">heures passées (équipe)</div></div><div class="kpi"><div class="v">${eur(refa)}</div><div class="l">refacturable aux propriétaires</div></div><div class="kpi g"><div class="v">${eur(off)}</div><div class="l">non facturé au propriétaire<br>locataire ${eur(offLoc)} · RS ${eur(offRS)}</div></div></div>
  <h2>Heures par personne</h2>${Object.keys(byP).length ? Object.entries(byP).sort((p, q) => q[1] - p[1]).map(([p, v]) => `<div class="bar" style="grid-template-columns:92px minmax(0,1fr) 64px"><b>${esc(String(p).split(' ')[0] || '—')}</b><i style="width:${v / mxP * 100}%"></i><span class="n">${dur(v)}</span></div>`).join('') : '<div class="empty">Aucun temps saisi ce mois-ci.</div>'}
  <h2>Heures par appartement</h2>${Object.keys(byA).length ? Object.entries(byA).sort((p, q) => q[1] - p[1]).map(([r, v]) => `<div class="bar"><b>Réf ${r}</b><i style="width:${v / mx * 100}%"></i><span class="n">${dur(v)}</span></div>`).join('') : '<div class="empty">Aucun temps saisi ce mois-ci.</div>'}
  <h2>Pannes qui reviennent</h2><div class="card">${rec.map(r => `<div class="row"><span><b>${esc(r.l)}</b><br><span class="x">Réf ${r.refs.join(', ')}</span></span><b>${r.n}×</b></div>`).join('') || '<div class="x">Rien de répété pour l\'instant.</div>'}</div>
  <p class="hint">Seul le temps de Frédéric est facturé (taux réglable dans les réglages).</p>
  <h2>Entretiens à venir</h2>${ents}
  <h2>Prochaines alertes</h2><div class="card">
  <div class="row"><span><b>Dimanche soir</b><br><span class="x">À Flavio : ${old} tâche${old > 1 ? 's' : ''} ouverte${old > 1 ? 's' : ''} depuis plus de 3 jours, ${noT} intervention${noT > 1 ? 's' : ''} sans ticket. À Frédéric : sa liste et sa tournée.</span></span></div>
  ${nextC ? `<div class="row"><span><b>${esc(nextC.c[0])}</b> du ${dts(new Date(nextC.c[1] + 'T12:00:00'))} au ${dts(new Date(nextC.c[2] + 'T12:00:00'))}<br><span class="x">Alerte le ${dts(nextC.al)} : aujourd'hui ${apOpen} appartement${apOpen > 1 ? 's ont' : ' a'} un problème ouvert.</span></span></div>` : ''}
  <div class="row"><span><b>1er du mois</b><br><span class="x">Résumé envoyé par e-mail à Flavio et Melody.</span></span></div>
  <div class="row"><span><b>Tous les 3 mois</b><br><span class="x">${quiet} appartement${quiet > 1 ? 's' : ''} sans activité depuis 90 jours.</span></span></div></div>`, 'Tableau de bord', 'Visible par Flavio et Melody', false);
}
function vRefact() {
  const rows = Object.entries(toBill()).map(([r, g]) => { let s = 0, miss = 0; g.iv.forEach(i => { const c = cost(i); c == null ? miss++ : s += c; }); g.fr.forEach(f => s += f.montant || 0); return {a: apt(+r), r, g, s, miss}; }).sort((x, y) => y.s - x.s || (y.g.iv.length + y.g.fr.length) - (x.g.iv.length + x.g.fr.length));
  const tot = rows.reduce((t, x) => t + x.s, 0), miss = rows.reduce((t, x) => t + x.miss, 0);
  return shell(`<p class="sub">Interventions réalisées et frais à la charge du propriétaire qui ne figurent encore dans aucun rapport propriétaire envoyé. Ils sortent de la liste dès que le rapport part.</p>
  <div class="kpis" style="margin-bottom:14px"><div class="kpi"><div class="v">${eur(tot)}</div><div class="l">montants déjà saisis</div></div><div class="kpi"><div class="v" style="color:var(--warn)">${miss}</div><div class="l">interventions sans ticket ni temps</div></div></div>
  ${rows.length ? `<div class="cards">${rows.map(x => `<div class="card"><div style="display:flex;justify-content:space-between;gap:8px;align-items:baseline"><button class="lnk" data-a="apt" data-r="${x.r}" style="font-family:var(--serif);font-size:26px;font-weight:600">Réf ${x.r}</button><b style="white-space:nowrap">${eur(x.s)}</b></div><div class="meta"><span>${esc(x.a ? (x.a.nom || x.a.adr || '') : '')}${x.a && x.a.owner ? ' · ' + esc(x.a.owner) : ''}</span></div>
  ${x.g.iv.slice().sort((p, q) => p.real.date.localeCompare(q.real.date)).map(i => `<div class="row"><span>${fd(i.real.date)} · ${esc(i.real.desc || i.desc)}</span><span class="x" style="white-space:nowrap">${cost(i) == null ? 'à compléter' : eur(cost(i))}</span></div>`).join('')}${x.g.fr.map(f => `<div class="row"><span>${fd(f.date)} · ${esc(f.cat)} · ${esc(f.four)}</span><span class="x" style="white-space:nowrap">${f.montant == null ? '—' : eur(f.montant)}</span></div>`).join('')}
  ${FEAT.reports ? `<button class="btn p w" data-a="rep" data-k="proprio" data-r="${x.r}" style="margin-top:8px">${ic('file', 20)} Préparer le rapport propriétaire</button>` : ''}</div>`).join('')}</div>` : '<div class="empty">Tout est refacturé.</div>'}`, 'Reste à refacturer', 'Pour Melody et Flavio', true);
}
function vSettings() {
  return shell(`<h2 style="margin-top:4px">Utilisateurs et rôles</h2><div class="card">${S.users.map(u => `<div class="row"><span style="display:flex;gap:10px;align-items:center">${avHTML(u, 36)}<span><b>${esc(u.n)}</b><br><span class="x">${esc(u.mail || '')}${u.hasPin === false ? ' · code pas encore créé' : ''}</span></span></span><span style="display:flex;flex-direction:column;align-items:flex-end;gap:6px"><span class="tag ${u.role === 'admin' ? 'c-DEMANDE' : u.role === 'tech' ? 'c-PROBLEME' : 'c-INFO'}">${ROLE[u.role] || ''}</span>${u.hasPin ? `<button class="lnk" data-a="resetpin" data-id="${esc(u.id)}">Réinitialiser le code</button>` : ''}</span></div>`).join('')}<p class="hint">Chacun choisit son code à 4 chiffres à sa première connexion. Un code oublié se réinitialise ici ; la personne en choisit un nouveau à la connexion suivante.</p></div>
  <h2>Taux horaire</h2><div class="card"><div class="f" style="margin:0"><label for="taux">Taux horaire de Frédéric</label><div class="money"><input class="inp" id="taux" inputmode="decimal" value="${esc(S.taux)}"><span>€ / h</span></div><p class="hint">Changer le taux recalcule le coût de toutes les interventions, y compris les anciennes. Le temps des autres employés est enregistré mais pas facturé.</p></div></div>
  <h2>Règles</h2><div class="card"><button class="urgsw okc" role="switch" aria-checked="${S.reqPhoto}" data-a="reqph"><span><b>Photo « après » obligatoire</b><br><span class="hint" style="margin:0">Pour passer une tâche en Réalisé ou noter un entretien</span></span><span class="knob"></span></button></div>
  <h2>Alertes</h2><div class="card">${[['Urgence', 'E-mail immédiat à Flavio et Melody'], ['Dimanche soir', 'E-mail : tâches de plus de 3 jours et interventions sans ticket (Flavio) ; liste et tournée (Frédéric)'], ['Entretien', '30 jours avant chaque échéance : clim, nettoyage clim, canapé / chaises, chaudière, détecteurs'], ['Congrès', '30 jours avant : appartements avec un problème ouvert'], ['Tous les 3 mois', 'Appartements sans aucune activité'], ['Chaque mois', 'Résumé par e-mail direct à Flavio et Melody'], ['Fin d\'année', 'Bilan des frais par propriétaire pour Melody'], ['Chaque semaine', 'Claude cherche les factures prestataires dans Gmail']].map(([a, b]) => `<div class="row"><span><b>${a}</b><br><span class="x">${b}</span></span></div>`).join('')}</div>
  <h2>Congrès</h2><div class="card">${S.congres.map(c => `<div class="row"><span><b>${esc(c[0])}</b>${c[3] ? `<br><span class="x">${esc(c[3])}</span>` : ''}</span><span class="x" style="white-space:nowrap">${fd(c[1]).slice(0, 5)} → ${fd(c[2])}</span></div>`).join('')}<p class="hint">Liste tenue dans l'onglet « Congrès » de la base.</p></div>
  <h2>Corbeille</h2><div class="card">${S.trash.length ? S.trash.slice().sort((x, y) => String(y.d).localeCompare(String(x.d))).map(x => `<div class="row"><span><b>Réf ${x.ref}</b> · ${x.kind === 'frais' ? 'Frais annexe' : 'Signalement'}<br><span class="x">${esc(x.label)}${x.date ? ' · du ' + fd(x.date) : ''}<br>Supprimé le ${fd(x.d)}${x.by ? ' par ' + esc(String(x.by).split(' ')[0]) : ''}${x.pending ? ' · en attente d\'envoi' : ''}</span></span>${x.restoring ? '<span class="x">Restauration…</span>' : `<button class="btn s" data-a="restore" data-k="${x.kind}" data-id="${esc(x.id)}" style="min-height:44px">Restaurer</button>`}</div>`).join('') : '<p class="x" style="margin:0">La corbeille est vide.</p>'}<p class="hint">Un élément supprimé disparaît de l'appli et des totaux, mais reste dans la base : il peut être restauré ici.</p></div>
  <h2>Appartements</h2><div class="card"><p class="x" style="margin:0">${S.apts.length} appartements suivis (onglet « Appartements » de la base).</p></div>
  <p class="hint" style="text-align:center">Version ${APP_VERSION}</p>`, 'Réglages', 'Flavio et Melody', false);
}
function vFrais() {
  const d = S.draft; const a = d.ref ? apt(d.ref) : null; const ok = fraisOk(d);
  return shell(`<div class="f"><span class="lab">Appartement</span><button class="picker" data-a="pickapt" ${d.edit ? 'disabled' : ''}>${a ? `<b>${a.ref}</b><span>${esc(aname(a))}</span>` : `<b style="font-size:17px;color:var(--bd)">Choisir l'appartement</b>`}</button></div>
  <div class="f"><label for="fdate">Date</label><input class="inp" type="date" id="fdate" data-d="date" value="${esc(d.date)}"></div>
  <div class="f"><label for="four">Fournisseur</label><input class="inp" id="four" data-d="four" value="${esc(d.four || '')}" placeholder="Nom de l'entreprise" autocomplete="off"></div>
  <div class="f"><span class="lab">Catégorie</span><div class="seg">${FCAT.map(([c, i]) => `<button data-a="fcat" data-v="${c}" aria-pressed="${d.cat === c}">${ic(i, 18)} ${c}</button>`).join('')}</div></div>
  <div class="f"><label for="fmt">Montant</label><div class="money"><input class="inp" id="fmt" inputmode="decimal" data-d="montant" value="${esc(d.montant)}" placeholder="0"><span>€</span></div></div>
  <div class="f"><span class="lab">À la charge de</span><div class="seg">${CHARGE.map(c => `<button data-a="fch" data-v="${c}" aria-pressed="${d.charge === c}">${c}</button>`).join('')}</div></div>
  <div class="f"><span class="lab">Facture (PDF ou photo)</span>${!d.pj && okRef(d.pjOld) ? `<div class="phs" data-gal="1"><div class="th">${pic(d.pjOld, 'Facture')}</div></div><p class="hint" style="margin-bottom:8px">Facture actuelle. Pour la changer, joignez-en une autre.</p>` : ''}<label class="btn s w">${ic('file', 20)} ${d.pj ? esc(d.pjName || 'Fichier joint') : d.pjOld ? 'Remplacer la facture' : 'Joindre la facture'}<input class="vis" type="file" accept="image/*,application/pdf,.pdf" data-pj="1"></label>${d.pj ? `<div class="phs" data-gal="1">${`<div class="th">${pic(d.pj, 'Facture')}</div>`}</div><button class="lnk" data-a="delpj" style="margin-top:6px">Retirer le fichier</button>` : '<p class="hint">Joignez-la en premier : fournisseur, date et montant sont lus automatiquement.</p>'}<div class="ocrbox">${fraisHint(d)}</div></div>
  ${micField('com', 'Commentaire', '', d.com)}
  <button class="btn p w" data-a="fsave" ${ok ? '' : 'disabled'}>${d.edit ? 'Enregistrer les modifications' : 'Enregistrer le frais'}</button>
  <p class="hint" id="okhint" style="text-align:center">${ok ? 'Tout est prêt.' : 'Il faut un appartement, un fournisseur, une catégorie et un montant.'}</p>`, d.edit ? 'Modifier le frais' : 'Frais annexe', 'Jardinier, artisan, ménage…', true);
}
const fraisOk = d => { const m = numOrNull(d.montant); return !!(d.ref && d.cat && (d.four || '').trim() && m !== null && m >= 0 && /^\d{4}-\d{2}-\d{2}$/.test(d.date || '')); };

/* ---------- fenêtres du bas ---------- */
function sheet(html) {
  document.querySelectorAll('.sheetbg').forEach(x => x.remove());
  const w = document.createElement('div'); w.className = 'sheetbg'; w.innerHTML = `<div class="sheet" role="dialog" aria-modal="true"><div class="grab"></div>${html}</div>`;
  w.addEventListener('click', e => { if (e.target === w) closeSheet(w); }); document.body.appendChild(w); hydrate(w); return w;
}
function closeSheet(w) { if (w && w.parentNode) w.remove(); if (S.dirty) { S.dirty = false; render(); } }
function alertSheet(title, text) { const w = sheet(`<h2>${esc(title)}</h2><p>${esc(text)}</p><button class="btn p w" data-s="ok">OK</button>`); w.querySelector('[data-s]').addEventListener('click', () => closeSheet(w)); }
function confirmSheet(title, text, okLabel, fn) { const w = sheet(`<h2>${esc(title)}</h2><p>${esc(text)}</p><div class="acts"><button class="btn s" data-s="no">Annuler</button><button class="btn p" data-s="ok">${esc(okLabel)}</button></div>`); w.addEventListener('click', e => { const b = e.target.closest('[data-s]'); if (!b) return; closeSheet(w); if (b.dataset.s === 'ok') fn(); }); }
function aptSheet() {
  const w = sheet(`<h2>Choisir l'appartement</h2><label class="search">${ic('search')}<input id="aq" type="search" placeholder="Réf ou rue" autocomplete="off" aria-label="Rechercher"></label><div class="list" id="al" style="margin-top:10px"></div>`);
  const f = () => { const q = w.querySelector('#aq').value.toLowerCase(); w.querySelector('#al').innerHTML = S.apts.filter(a => !q || String(a.ref).includes(q) || (a.adr || '').toLowerCase().includes(q) || (a.nom || '').toLowerCase().includes(q)).map(a => `<button class="apt" data-r="${a.ref}"><span class="ref">${a.ref}</span><span class="ad"><b>${esc(aname(a))}</b></span></button>`).join('') || '<div class="empty">Aucun appartement.</div>'; }; f();
  w.querySelector('#aq').addEventListener('input', f);
  w.querySelector('#al').addEventListener('click', e => { const b = e.target.closest('[data-r]'); if (!b) return; S.draft.ref = +b.dataset.r; closeSheet(w); render(); });
}
function menuSheet() {
  const u = S.users.find(x => x.id === S.me.id) || S.me; const Q = S.queue, F = Q.filter(o => o.failed);
  const st = Q.length ? `<p class="sub" style="margin:0 0 8px">${Q.length - F.length ? `${Q.length - F.length} envoi${Q.length - F.length > 1 ? 's' : ''} en attente${S.netDown || !navigator.onLine ? ' (hors réseau, envoi automatique au retour du réseau)' : ''}.` : ''}</p>` : `<p class="sub" style="margin:0 0 8px">${ic('check', 16)} Tout est envoyé${S.lastSync ? ' · mis à jour à ' + new Date(S.lastSync).toLocaleTimeString('fr-FR', {hour: '2-digit', minute: '2-digit'}) : ''}.</p>`;
  const fl = F.length ? `<h2>Envois refusés par le serveur</h2>${F.map(o => `<div class="card" style="margin-bottom:8px"><b>${esc(o.label)}</b><div class="x">${new Date(o.created).toLocaleString('fr-FR', {day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit'})} · ${esc(o.err || '')}</div><div class="acts" style="margin-top:8px"><button class="btn s" data-m="drop" data-q="${o.seq}">Abandonner</button><button class="btn p" data-m="retry" data-q="${o.seq}">Réessayer</button></div></div>`).join('')}` : '';
  const w = sheet(`<div style="display:flex;gap:14px;align-items:center;margin-bottom:12px">${avHTML(u, 64)}<div><h2 style="margin:0">${esc(S.me.n)}</h2><p class="sub" style="margin:0">${ROLE[S.me.role] || ''}</p></div></div>
  <label class="btn s w" style="margin-bottom:10px">${ic('cam', 20)} ${u.photo ? 'Changer ma photo' : 'Ajouter ma photo'}<input class="vis" type="file" accept="image/*" data-avatar="1"></label>
  ${st}${fl}
  <button class="btn s w" data-m="sync" style="margin-bottom:8px">${ic('send', 20)} ${Q.length ? 'Envoyer maintenant' : 'Actualiser'}</button>
  <button class="btn s w" data-m="who" ${Q.length ? 'disabled' : ''}>Changer d'utilisateur</button>${Q.length ? '<p class="hint">Possible une fois tous les envois partis.</p>' : ''}
  <p class="hint" style="text-align:center">Version ${APP_VERSION}</p>`);
  w.addEventListener('click', async e => {
    const b = e.target.closest('[data-m]'); if (!b || b.disabled) return; const m = b.dataset.m;
    if (m === 'sync') { closeSheet(w); toast('Envoi et mise à jour…'); await sync(); toast(S.netDown ? 'Pas de réseau : nouvel essai automatique' : 'À jour'); }
    if (m === 'who') { closeSheet(w); confirmSheet('Changer d\'utilisateur', 'Vous serez déconnecté de cet appareil.', 'Se déconnecter', logout); }
    if (m === 'retry') { const o = S.queue.find(x => x.seq === +b.dataset.q); if (o) { o.failed = false; o.tries = 0; o.err = ''; await DB.put('outbox', o).catch(() => {}); } closeSheet(w); rebuild(); render(); sync(); }
    if (m === 'drop') { const o = S.queue.find(x => x.seq === +b.dataset.q); closeSheet(w); if (o) confirmSheet('Abandonner cet envoi ?', `« ${o.label} » ne sera jamais enregistré dans la base. Cette action est définitive.`, 'Abandonner', async () => { await DB.del('outbox', o.seq).catch(() => {}); await loadQueue(); rebuild(); render(); toast('Envoi abandonné'); }); }
  });
  w.addEventListener('change', async e => {
    const f = e.target.dataset.avatar && e.target.files[0]; if (!f) return;
    try {
      const im = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = URL.createObjectURL(f); });
      const c = document.createElement('canvas'), z = 320; c.width = c.height = z; const k = Math.min(im.naturalWidth, im.naturalHeight);
      c.getContext('2d').drawImage(im, (im.naturalWidth - k) / 2, (im.naturalHeight - k) / 2, k, k, 0, 0, z, z);
      const blob = await new Promise(r => c.toBlob(r, 'image/jpeg', .85)); const cid = uid('av');
      await DB.set('blobs', cid, {blob, mime: 'image/jpeg', kind: 'avatar', t: Date.now()});
      closeSheet(w); if (await queue('setAvatar', {cid}, null)) toast('Photo de profil enregistrée');
    } catch (err) { toast('Photo illisible, essayez une autre'); }
  });
}
async function logout() {
  try { await api('logout'); } catch (e) {}
  S.token = null; S.me = null; S.base = null; S.loaded = false; S.pick = null; S.pin = ''; S.step = 'enter'; S.view = 'home'; S.stack = []; S.draft = null;
  try { await DB.del('kv', 'session'); await DB.del('kv', 'cache'); } catch (e) {}
  rebuild(); render(); loadUsers();
}
function ivSheet(kind) {
  const iv = S.ivs.find(i => i.id === S.p.id); if (!iv) return;
  if (kind === 'encours') {
    const w = sheet(`<h2>Passer en cours</h2>${micField('cmt', 'Commentaire', 'ex. Pièce commandée, je repasse jeudi', '')}<button class="btn p w" data-s="ok">Valider</button>`);
    w.querySelector('[data-s]').addEventListener('click', async () => {
      const t = w.querySelector('#cmt').value.trim(); closeSheet(w);
      const ok = t ? await queue('addComment', {c: {id: uid('cm'), ivId: iv.id, t, encours: true, at: nowAt()}}, iv.ref, {label: 'En cours + commentaire'}) : await queue('updateIv', {id: iv.id, patch: {statut: 'encours'}}, iv.ref, {label: 'En cours'});
      if (ok) toast('Tâche en cours');
    });
    w.querySelector('[data-a=mic]').addEventListener('click', micHint); return;
  }
  const me = S.me.n;
  S.draft = {ap: [], tk: [], montant: iv.montant ?? '', mtBase: iv.montant ?? null, minutes: iv.minutes, desc: iv.real ? iv.real.desc || '' : '', tp: iv.tempsPar || (isTech() ? FRED() : me), sheet: true};
  const need = () => S.reqPhoto && !iv.real && !S.draft.ap.length;
  const w = sheet('');
  const draw = () => {
    const d = S.draft;
    w.querySelector('.sheet').innerHTML = `<div class="grab"></div><h2>${iv.real ? 'Compléter' : 'Marquer réalisé'}</h2>
    <div class="f"><span class="lab">Photos « après »${S.reqPhoto && !iv.real ? ' <span class="opt">(obligatoire)</span>' : ''}</span>${photoPicker('ap')}</div>
    ${micField('rdesc', 'Ce qui a été fait', 'ex. Joint refait', d.desc)}
    <div class="f"><span class="lab">Ticket ou facture (photo ou PDF)</span>${photoPicker('tk')}<p class="hint">Le montant est lu automatiquement sur le ticket.</p></div>
    <div class="f"><label for="mt">Montant du ticket</label><div class="money"><input class="inp" id="mt" inputmode="decimal" placeholder="0" value="${esc(d.montant)}"><span>€</span></div><div class="ocrbox">${tkHint(d)}</div><button class="chip" data-s="zero" style="margin-top:8px">Aucun achat : 0 €</button></div>
    ${isTech() ? '' : `<div class="f"><span class="lab">Intervention faite par</span><div class="seg"><button data-s="tp" data-v="${esc(me)}" aria-pressed="${d.tp === me}">${avHTML(S.users.find(u => u.id === S.me.id) || S.me, 22)} Moi</button><button data-s="tp" data-v="${esc(FRED())}" aria-pressed="${d.tp === FRED()}">${avHTML(uOf(FRED()), 22)} Frédéric</button></div><p class="hint">Seul le temps de Frédéric est facturé au propriétaire.</p></div>`}
    <div class="f"><span class="lab">Temps passé</span><div class="seg">${[15, 30, 60, 120].map(m => `<button data-s="min" data-v="${m}" aria-pressed="${d.minutes === m}">${dur(m)}</button>`).join('')}</div><div class="money" style="margin-top:8px"><input class="inp" id="mm" inputmode="numeric" placeholder="Autre durée" value="${d.minutes != null && ![15, 30, 60, 120].includes(d.minutes) ? d.minutes : ''}" aria-label="Autre durée en minutes"><span>min</span></div></div>
    <button class="btn p w" data-s="ok" ${need() ? 'disabled' : ''}>Enregistrer</button>${need() ? '<p class="hint" style="text-align:center">Ajoutez au moins une photo « après » pour passer en Réalisé.</p>' : ''}`;
    hydrate(w);
  };
  draw();
  tkWatch(S.draft, () => tkUpd(w));
  w.addEventListener('input', e => { if (e.target.id === 'mt' && S.draft) { S.draft.montant = e.target.value; S.draft.mtManual = e.target.value.trim() !== ''; S.draft.mtAuto = false; tkUpd(w); } });
  const grab = () => { const d = S.draft, q = s => w.querySelector(s); if (q('#rdesc')) d.desc = q('#rdesc').value; if (q('#mt')) d.montant = q('#mt').value; if (q('#mm') && q('#mm').value.trim()) { const v = parseInt(q('#mm').value, 10); if (!isNaN(v)) d.minutes = v; } };
  w.addEventListener('change', e => { if (e.target.dataset.ph) { grab(); addPh(e.target, draw); } });
  w.addEventListener('click', async e => {
    const b = e.target.closest('[data-s],[data-a]'); if (!b) return; const d = S.draft;
    if (b.dataset.a === 'delph') { grab(); const x = d[b.dataset.k].splice(+b.dataset.i, 1)[0]; dropPh(x); if (d.tkr) { delete d.tkr[x]; tkApply(d); } draw(); return; }
    if (b.dataset.a === 'mic') { micHint(); return; }
    if (b.dataset.s === 'zero') { grab(); d.montant = '0'; d.mtManual = true; d.mtAuto = false; draw(); return; }
    if (b.dataset.s === 'usetk') { grab(); d.mtManual = false; tkApply(d); draw(); return; }
    if (b.dataset.s === 'tp') { grab(); d.tp = b.dataset.v; draw(); return; }
    if (b.dataset.s === 'min') { grab(); d.minutes = +b.dataset.v; draw(); return; }
    if (b.dataset.s === 'ok') {
      grab(); if (need()) { toast('Photo « après » obligatoire'); return; }
      const m = String(d.montant ?? '').trim();
      if (m !== '' && (numOrNull(m) === null || numOrNull(m) < 0)) { toast('Montant invalide'); return; }
      if (d.minutes != null && (d.minutes < 0 || d.minutes > 1440)) { toast('Temps invalide'); return; }
      const patch = {};
      if (!iv.real) { patch.statut = 'realise'; patch.at = nowAt(); }
      const desc = (d.desc || '').trim();
      if (!iv.real || desc !== (iv.real.desc || '') || d.ap.length) patch.real = {desc: desc || (iv.real ? iv.real.desc : '') || 'Réalisé', photos: d.ap.slice()};
      if (d.tk.length) patch.ticket = d.tk.slice();
      const nm = m === '' ? iv.montant : numOrNull(m);
      if (nm !== iv.montant) patch.montant = nm;
      if (d.minutes !== iv.minutes && d.minutes != null) patch.minutes = d.minutes;
      if (patch.montant !== undefined || patch.minutes !== undefined) patch.tempsPar = d.tp;
      else if (d.tp !== (iv.tempsPar || d.tp) && iv.minutes != null) { patch.minutes = iv.minutes; patch.tempsPar = d.tp; }
      if (!Object.keys(patch).length) { closeSheet(w); S.draft = null; return; }
      closeSheet(w); S.draft = null;
      if (await queue('updateIv', {id: iv.id, patch}, iv.ref, {label: patch.statut ? 'Réalisé' : 'Ticket, temps et photos'})) toast(navigator.onLine ? (patch.statut ? 'Intervention réalisée' : 'Enregistré') : 'Enregistré sur le téléphone, envoi au retour du réseau');
    }
  });
}
function entSheet(k) {
  const r = S.p.ref, e = ENT.find(x => x[0] === k); S.draft = {ap: [], tk: [], montant: '', mtBase: null, sheet: true}; const w = sheet('');
  const draw = () => { const d = S.draft, need = S.reqPhoto && !d.ap.length; w.querySelector('.sheet').innerHTML = `<div class="grab"></div><h2>${esc(e[1])}</h2><p class="sub">Réf ${r} · aujourd'hui</p>
    <div class="f"><span class="lab">Photo « après » ou rapport PDF${S.reqPhoto ? ' <span class="opt">(obligatoire)</span>' : ''}</span>${photoPicker('ap')}</div>
    <div class="f"><span class="lab">Facture ou ticket du prestataire <span class="opt">(facultatif)</span></span>${photoPicker('tk')}<p class="hint">Photo ou PDF : le montant est lu automatiquement.</p></div>
    <div class="f"><label for="mt">Montant <span class="opt">(facultatif)</span></label><div class="money"><input class="inp" id="mt" inputmode="decimal" placeholder="0" value="${esc(d.montant)}"><span>€</span></div><div class="ocrbox">${tkHint(d)}</div></div>
    <button class="btn p w" data-s="ok" ${need ? 'disabled' : ''}>${ic('check', 20)} Noter comme fait</button>${need ? '<p class="hint" style="text-align:center">Ajoutez au moins une photo « après » (ou le rapport PDF).</p>' : ''}`; hydrate(w); };
  draw();
  tkWatch(S.draft, () => tkUpd(w));
  const grab = () => { const mt = w.querySelector('#mt'); if (mt && S.draft) S.draft.montant = mt.value; };
  w.addEventListener('input', ev => { if (ev.target.id === 'mt' && S.draft) { S.draft.montant = ev.target.value; S.draft.mtManual = ev.target.value.trim() !== ''; S.draft.mtAuto = false; tkUpd(w); } });
  w.addEventListener('change', ev => { if (ev.target.dataset.ph) { grab(); addPh(ev.target, draw); } });
  w.addEventListener('click', async ev => {
    const bt = ev.target.closest('[data-s],[data-a]'); if (!bt) return; const d = S.draft;
    if (bt.dataset.a === 'delph') { grab(); const x = d[bt.dataset.k].splice(+bt.dataset.i, 1)[0]; dropPh(x); if (d.tkr) { delete d.tkr[x]; tkApply(d); } draw(); return; }
    if (bt.dataset.s === 'usetk') { grab(); d.mtManual = false; tkApply(d); draw(); return; }
    if (bt.dataset.s === 'ok') {
      grab(); if (S.reqPhoto && !d.ap.length) { toast('Photo « après » obligatoire'); return; }
      const m = String(d.montant ?? '').trim(); if (m !== '' && (numOrNull(m) === null || numOrNull(m) < 0)) { toast('Montant invalide'); return; }
      const photosL = d.ap.slice(), tk = d.tk.slice(); closeSheet(w); S.draft = null;
      if (await queue('entDone', {ref: r, item: k, id: uid('en'), photos: photosL, ticket: tk, montant: m === '' ? null : numOrNull(m), at: nowAt()}, r, {label: e[1]})) toast(e[1] + ' noté dans l\'historique');
    }
  });
}
/* ---------- lecture automatique des tickets et factures (serveur : reconnaissance de texte Google Drive) ---------- */
async function readTk(key) {
  if (!String(key).startsWith('L:')) return {err: 'envoye'};
  let b = null; try { b = await DB.get('blobs', key.slice(2)); } catch (e) {}
  if (!b || !b.blob) return {err: 'introuvable'};
  if (!navigator.onLine) return {err: 'net'};
  try { return await api('readTicket', {mime: b.mime, data: await b64(b.blob)}, 90000); }
  catch (e) { return {err: e.net ? 'net' : (e.message || 'erreur')}; }
}
const tkLine = r => [r.four, r.date ? fd(r.date) : '', r.montant != null ? eur(r.montant) : ''].filter(Boolean).join(' · ');
const frNum = v => String(Math.round(v * 100) / 100).replace('.', ',');
function tkWatch(d, upd) {
  d.tkr = d.tkr || {};
  d.onTicket = keys => { keys.forEach(k => { d.tkr[k] = 'wait'; readTk(k).then(r => { if (S.draft !== d) return; d.tkr[k] = r; tkApply(d); upd(); }); }); upd(); };
}
function tkSum(d) {
  const L = (d.tk || []).map(k => d.tkr && d.tkr[k]).filter(r => r && r !== 'wait' && !r.err && r.montant != null);
  return L.length ? Math.round(L.reduce((t, r) => t + r.montant, 0) * 100) / 100 : null;
}
// montant proposé = montant déjà saisi avant (s'il y en a un) + montants lus ; jamais écrit par-dessus une saisie à la main
function tkApply(d) {
  const t = tkSum(d);
  d.mtSug = t == null ? null : Math.round(((d.mtBase || 0) + t) * 100) / 100;
  if (d.mtManual) return;
  if (d.mtSug != null) { d.montant = frNum(d.mtSug); d.mtAuto = true; }
  else if (d.mtAuto) { d.montant = d.mtBase != null ? frNum(d.mtBase) : ''; d.mtAuto = false; }
}
function tkHint(d) {
  const keys = (d.tk || []).filter(k => d.tkr && d.tkr[k]); if (!keys.length) return '';
  const rows = keys.map(k => {
    const r = d.tkr[k], n = d.tk.length > 1 ? 'Ticket ' + (d.tk.indexOf(k) + 1) + ' : ' : '';
    if (r === 'wait') return `<li>${n}<span class="spin" aria-hidden="true"></span>lecture du ticket…</li>`;
    if (r.err) return `<li>${n}${r.err === 'net' ? 'pas de réseau, lecture automatique impossible : saisissez le montant.' : 'lecture automatique impossible : saisissez le montant.'}</li>`;
    return `<li>${n}${tkLine(r) ? 'lu sur le ticket : <b>' + esc(tkLine(r)) + '</b>' : 'rien de lisible sur ce ticket'}${r.montant == null ? ' — montant non trouvé, à saisir' : r.sur ? '' : ' (montant incertain)'}</li>`;
  }).join('');
  const t = tkSum(d); let foot = '';
  if (t != null) {
    if (!d.mtManual) foot = `<p>Montant rempli automatiquement${d.mtBase ? ` : ${eur(d.mtBase)} déjà saisi + ${eur(t)}` : ''}. <b>Vérifiez-le</b> avant d'enregistrer.</p>`;
    else if (numOrNull(d.montant) !== d.mtSug) foot = `<button class="chip" data-s="usetk" type="button">Mettre ${eur(d.mtSug)} (lu sur ${keys.length > 1 ? 'les tickets' : 'le ticket'})</button>`;
  }
  return `<div class="ocr" role="status"><ul>${rows}</ul>${foot}</div>`;
}
// fenêtre « Réalisé » ou « Entretien » : mise à jour du montant et du message sans redessiner (ce qu'on tape n'est pas perdu)
function tkUpd(w) {
  const d = S.draft; if (!d) return;
  const h = w.querySelector('.ocrbox'); if (h) h.innerHTML = tkHint(d);
  const mt = w.querySelector('#mt'); if (mt && document.activeElement !== mt && !d.mtManual) mt.value = d.montant ?? '';
}
function fraisHint(d) {
  if (!d.pj || !d.ocr) return '';
  if (d.ocr === 'wait') return `<div class="ocr" role="status"><span class="spin" aria-hidden="true"></span>Lecture de la facture…</div>`;
  if (d.ocr.err) return `<div class="ocr" role="status">${d.ocr.err === 'net' ? 'Pas de réseau : lecture automatique impossible, remplissez les champs.' : 'Lecture automatique impossible : remplissez les champs.'}</div>`;
  const F = {four: 'fournisseur', date: 'date', montant: 'montant', cat: 'catégorie', com: 'n° de facture ou devis'}, set = (d.ocrSet || []).map(k => F[k]);
  return `<div class="ocr" role="status">${tkLine(d.ocr) ? 'Lu sur la facture : <b>' + esc(tkLine(d.ocr)) + '</b>.' : 'Rien de lisible sur ce fichier.'}${set.length ? ` Rempli automatiquement : ${set.join(', ')}. <b>Vérifiez</b> avant d'enregistrer.` : ''}${d.ocr.montant != null && !d.ocr.sur ? ' Montant incertain.' : ''}</div>`;
}
function fraisOcr(d, ref) {
  d.ocr = 'wait'; d.ocrSet = []; paintFrais();
  readTk(ref).then(r => {
    if (S.draft !== d || d.pj !== ref) return;
    d.ocr = r; const set = [];
    if (!r.err) {
      if (r.four && !(d.four || '').trim()) { d.four = r.four; set.push('four'); }
      if (r.date && !d.dateManual && r.date !== d.date) { d.date = r.date; set.push('date'); }
      if (r.montant != null && String(d.montant ?? '').trim() === '') { d.montant = frNum(r.montant); set.push('montant'); }
      if (r.cat && !d.cat) { d.cat = r.cat; set.push('cat'); }
      if (r.numero && !(d.com || '').trim()) { d.com = (r.piece || 'Facture') + ' n° ' + r.numero; set.push('com'); }
    }
    d.ocrSet = set; paintFrais();
  });
}
function paintFrais() {
  if (S.view !== 'frais' || !S.draft) return; const d = S.draft, ae = document.activeElement;
  [['fdate', 'date'], ['four', 'four'], ['fmt', 'montant'], ['com', 'com']].forEach(([id, k]) => { const el = document.getElementById(id); if (el && el !== ae && el.value !== String(d[k] ?? '')) el.value = d[k] ?? ''; });
  A.querySelectorAll('[data-a=fcat]').forEach(b => b.setAttribute('aria-pressed', String(d.cat === b.dataset.v)));
  const h = A.querySelector('.ocrbox'); if (h) h.innerHTML = fraisHint(d);
  const b = A.querySelector('[data-a=fsave]'), ok = fraisOk(d); if (b) b.disabled = !ok;
  const hi = document.getElementById('okhint'); if (hi) hi.textContent = ok ? 'Tout est prêt.' : 'Il faut un appartement, un fournisseur, une catégorie et un montant.';
}
function micHint() { toast('Touchez le micro du clavier pour dicter : le texte s\'écrit tout seul.'); }
async function addPh(input, cb) {
  const fs = [...input.files], k = input.dataset.ph, kind = k === 'av' ? 'avant' : k === 'tk' ? 'ticket' : 'apres'; input.value = '';
  if (!fs.length || !S.draft) return;
  const d = S.draft; d[k] = d[k] || [];
  toast(fs.length > 1 ? 'Préparation des photos…' : 'Préparation de la photo…');
  let bad = 0;
  const added = [];
  for (const f of fs) { try { const r = await keepFile(f, kind); d[k].push(r); added.push(r); } catch (e) { bad++; } }
  if (bad) toast(bad + ' fichier' + (bad > 1 ? 's' : '') + ' non enregistré' + (bad > 1 ? 's' : '') + ' (photo ou PDF uniquement, ou mémoire du téléphone pleine)');
  else document.querySelector('.toast') && document.querySelector('.toast').remove();
  if (S.draft === d) cb();
  if (k === 'tk' && added.length && S.draft === d && d.onTicket) d.onTicket(added);
}
function dropPh(ref) { if (ref && String(ref).startsWith('L:')) DB.del('blobs', ref.slice(2)).catch(() => {}); }

/* ---------- rendu et événements ---------- */
const A = document.getElementById('app');
function render() {
  A.classList.toggle('out', !S.me || S.needLogin);
  if (!S.me || S.needLogin) { A.innerHTML = vLogin(); hydrate(A); return; }
  if (!S.loaded && !S.apts.length) { A.innerHTML = loadingView(); return; }
  if ((S.view === 'dash' || S.view === 'settings' || S.view === 'refact' || S.view === 'fdet') && !isAdmin()) S.view = 'home';
  if ((S.view === 'new' || S.view === 'frais') && !S.draft) S.view = 'home';
  const V = {home: vHome, apt: vApt, iv: vIv, new: vNew, tasks: vTasks, dash: vDash, settings: vSettings, frais: vFrais, refact: vRefact, fdet: vFraisD}[S.view] || vHome;
  A.innerHTML = V(); hydrate(A);
}
function softRender() {
  const ae = document.activeElement, typing = ae && /^(INPUT|TEXTAREA|SELECT)$/.test(ae.tagName) && A.contains(ae);
  if (document.querySelector('.sheetbg') || typing || S.view === 'new' || S.view === 'frais') { S.dirty = true; paintNet(); return; }
  const y = window.scrollY; render(); window.scrollTo(0, y);
}
A.addEventListener('input', e => {
  const t = e.target;
  if (t.id === 'q') { S.q = t.value; const pos = t.selectionStart; render(); const n = document.getElementById('q'); n.focus(); try { n.setSelectionRange(pos, pos); } catch (x) {} }
  if (t.dataset.d && S.draft) {
    S.draft[t.dataset.d] = t.value; if (t.dataset.d === 'date') S.draft.dateManual = true;
    if (S.view === 'new' || S.view === 'frais') { const b = A.querySelector('[data-a=send],[data-a=fsave]'); if (b) { const ok = S.view === 'new' ? newOk(S.draft) : fraisOk(S.draft); b.disabled = !ok; const h = document.getElementById('okhint'); if (h) h.textContent = ok ? 'Tout est prêt.' : S.view === 'new' ? 'Il faut un appartement, un code et une photo ou une description.' : 'Il faut un appartement, un fournisseur, une catégorie et un montant.'; } }
  }
});
A.addEventListener('change', async e => {
  const t = e.target;
  if (t.dataset.ph) addPh(t, render);
  if (t.dataset.pj && t.files[0] && S.draft) {
    const f = t.files[0]; t.value = '';
    try { const d0 = S.draft, ref = await keepFile(f, 'facture'); if (S.draft !== d0) return; if (d0.pj) dropPh(d0.pj); d0.pj = ref; d0.pjName = f.name; d0.ocr = null; render(); fraisOcr(d0, ref); }
    catch (err) { toast(err.message || 'Fichier non enregistré'); }
  }
  if (t.dataset.info && S.view === 'apt' && isAdmin()) {
    const a = apt(S.p.ref); if (!a) return; const k = t.dataset.info, v = t.value.trim();
    if ((a.info[k] || '') === v) return;
    if (t.type === 'date' && v && !/^\d{4}-\d{2}-\d{2}$/.test(v)) { toast('Date invalide'); return; }
    if (await queue('saveApt', {ref: a.ref, fields: {[k]: v}}, a.ref, {render: false})) toast('Fiche enregistrée');
  }
  if (t.dataset.tf && t.dataset.c) {
    const f = tfOf(t.dataset.c), k = t.dataset.tf;
    if (k === 'per') { f.per = t.value; if (f.per === 'mon' && !f.m) { const n = new Date(); f.m = [n.getFullYear(), n.getMonth() + 1]; } }
    else if (k === 'from' || k === 'to') { if (t.value && !/^\d{4}-\d{2}-\d{2}$/.test(t.value)) { toast('Date invalide'); return; } f[k] = t.value; }
    f.lim = {}; render(); return;
  }
  if (t.id === 'taux' && isAdmin()) {
    const v = numOrNull(t.value); if (v === null || v < 0 || v >= 1000) { toast('Taux invalide'); t.value = S.taux; return; }
    if (v !== S.taux && await queue('saveSetting', {key: 'taux_horaire_frederic', value: v}, null, {label: 'Taux horaire', render: false})) toast(`Taux : ${v} €/h, coûts recalculés`);
  }
});
A.addEventListener('click', async e => {
  const b = e.target.closest('[data-a]'); if (!b || b.disabled) return; const a = b.dataset.a, d = S.draft;
  switch (a) {
    case 'pick': S.pick = S.users.find(u => u.id === b.dataset.id); S.pin = ''; S.pin1 = ''; S.loginMsg = ''; S.step = S.pick && S.pick.hasPin === false ? 'new1' : 'enter'; render(); break;
    case 'unpick':
      if (S.needLogin) { if (S.queue.length) break; S.needLogin = false; S.me = null; S.token = null; S.base = null; S.loaded = false; DB.del('kv', 'session').catch(() => {}); DB.del('kv', 'cache').catch(() => {}); rebuild(); }
      S.pick = null; S.loginMsg = ''; render(); break;
    case 'reusers': loadUsers(); break;
    case 'resync': S.syncErr = ''; render(); sync(); break;
    case 'key': {
      if (S.busy) break; const k = b.dataset.k;
      if (k === '⌫') S.pin = S.pin.slice(0, -1); else if (S.pin.length < 4) S.pin += k;
      if (S.pin.length === 4) {
        if (S.step === 'new1') { S.pin1 = S.pin; S.pin = ''; S.step = 'new2'; S.loginMsg = ''; }
        else if (S.step === 'new2') { if (S.pin !== S.pin1) { S.loginMsg = 'Les deux codes ne correspondent pas. Recommencez.'; S.step = 'new1'; S.pin = ''; S.pin1 = ''; } else { render(); doLogin(S.pin); break; } }
        else { render(); doLogin(S.pin); break; }
      }
      render(); break;
    }
    case 'back': uiBack(); break;
    case 'root': root(b.dataset.v); break;
    case 'menu': menuSheet(); break;
    case 'filt': S.filt = b.dataset.f; render(); break;
    case 'apt': go('apt', {ref: +b.dataset.r}); break;
    case 'tab': S.tab = b.dataset.t; render(); break;
    case 'iv': go('iv', {id: b.dataset.id}); break;
    case 'new': S.draft = {ref: b.dataset.r ? +b.dataset.r : (S.view === 'apt' ? S.p.ref : null), code: null, piece: null, desc: '', urgent: false, av: [], charge: null}; go('new'); break;
    case 'pickapt': aptSheet(); break;
    case 'code': d.code = b.dataset.v; d.charge = DEFCH[d.code] || null; render(); break;
    case 'dpay': d.charge = b.dataset.v; render(); break;
    case 'piece': d.piece = d.piece === b.dataset.v ? null : b.dataset.v; render(); break;
    case 'urg': d.urgent = !d.urgent; render(); break;
    case 'delph': dropPh(d[b.dataset.k].splice(+b.dataset.i, 1)[0]); render(); break;
    case 'delpj': dropPh(d.pj); d.pj = null; d.pjName = ''; d.ocr = null; render(); break;
    case 'mic': micHint(); break;
    case 'send': {
      if (!newOk(d)) break;
      const at = nowAt();
      const iv = {id: uid('iv'), ref: d.ref, code: d.code, piece: d.piece, desc: (d.desc || '').trim(), urgent: !!d.urgent, charge: d.code === 'INFO' ? null : d.charge, photos: d.av.slice(), date: at.d, heure: at.h};
      b.disabled = true;
      if (await queue('createIv', {iv}, d.ref, {label: 'Signalement ' + CODEL[d.code], render: false})) {
        const r = d.ref; S.draft = null; S.stack = []; S.view = 'apt'; S.p = {ref: r}; S.tab = 'hist'; render(); window.scrollTo(0, 0);
        toast(!navigator.onLine ? 'Enregistré sur le téléphone : envoi automatique au retour du réseau' : d.urgent ? 'Signalement urgent envoyé : e-mail à Flavio et Melody' : 'Signalement envoyé');
      } else b.disabled = false;
      break;
    }
    case 'tsub': S.p = {sub: b.dataset.t}; render(); break;
    case 'tfst': { const f = tfOf(b.dataset.c); f.st = f.st === b.dataset.v && b.dataset.v !== 'all' ? 'all' : b.dataset.v; f.lim = {}; render(); break; }
    case 'tfmon': { const f = tfOf(b.dataset.c), t = new Date(); let [y, m] = f.m || [t.getFullYear(), t.getMonth() + 1]; m += +b.dataset.d; if (m < 1) { m = 12; y--; } if (m > 12) { m = 1; y++; } f.m = [y, m]; f.lim = {}; render(); break; }
    case 'tfreset': { const f = tfOf(b.dataset.c); f.st = 'all'; f.per = 'all'; f.from = ''; f.to = ''; f.lim = {}; render(); break; }
    case 'fold': { if (b.getAttribute('aria-disabled') === 'true') break; const f = tfOf(b.dataset.c); f.open[b.dataset.k] = !f.open[b.dataset.k]; render(); break; }
    case 'tfmore': { const f = tfOf(b.dataset.c); f.lim[b.dataset.k] = (f.lim[b.dataset.k] || 30) + 30; const y = window.scrollY; render(); window.scrollTo(0, y); break; }
    case 'encours': ivSheet('encours'); break;
    case 'realise': ivSheet('realise'); break;
    case 'charge': { const iv = S.ivs.find(i => i.id === S.p.id); if (!iv || iv.charge === b.dataset.v) break; await queue('updateIv', {id: iv.id, patch: {charge: b.dataset.v}}, iv.ref, {label: 'Qui paie'}); break; }
    case 'mon': { let [y, m] = S.month; m += +b.dataset.d; if (m < 1) { m = 12; y--; } if (m > 12) { m = 1; y++; } S.month = [y, m]; render(); break; }
    case 'frais': S.draft = {ref: +b.dataset.r, date: td(), four: '', cat: null, montant: '', charge: 'Propriétaire', pj: null, pjName: '', com: ''}; go('frais'); break;
    case 'fcat': d.cat = b.dataset.v; render(); break;
    case 'fch': d.charge = b.dataset.v; render(); break;
    case 'fsave': {
      if (!fraisOk(d)) { toast('Vérifiez le montant et la date'); break; }
      const f = {id: d.edit || uid('fr'), ref: d.ref, date: d.date, four: d.four.trim(), cat: d.cat, montant: numOrNull(d.montant), charge: d.charge, pj: d.pj || null, com: (d.com || '').trim()};
      b.disabled = true;
      if (d.edit) {
        if (await queue('updateFrais', {f}, d.ref, {render: false})) { const r = d.ref; S.draft = null; S.stack = []; S.view = 'apt'; S.p = {ref: r}; S.tab = 'hist'; render(); window.scrollTo(0, 0); toast('Frais modifié'); }
        else b.disabled = false;
        break;
      }
      if (await queue('addFrais', {f}, d.ref, {render: false})) { const r = d.ref; S.draft = null; S.stack = []; S.view = 'apt'; S.p = {ref: r}; S.tab = 'hist'; render(); window.scrollTo(0, 0); toast('Frais enregistré' + (f.pj ? ', facture rangée dans Drive' : '')); }
      else b.disabled = false;
      break;
    }
    case 'refact': go('refact'); break;
    case 'fr': go('fdet', {id: b.dataset.id}); break;
    case 'fedit': {
      const f = S.frais.find(x => x.id === S.p.id); if (!f) break;
      S.draft = {edit: f.id, ref: f.ref, date: f.date, four: f.four || '', cat: f.cat, montant: f.montant == null ? '' : String(f.montant).replace('.', ','), charge: f.charge, pj: null, pjName: '', pjOld: f.pj, com: f.com || '', dateManual: true};
      go('frais'); break;
    }
    case 'fdel': {
      const f = S.frais.find(x => x.id === S.p.id); if (!f) break;
      confirmSheet('Supprimer ce frais ?', `« ${f.four}, ${f.montant == null ? 'sans montant' : eur(f.montant)} » disparaît de l'appli et des totaux. Il reste dans la corbeille (Réglages), d'où vous pourrez le restaurer.`, 'Supprimer', async () => {
        if (await queue('deleteItem', {kind: 'frais', id: f.id, ref: f.ref, label: f.four + ' · ' + f.cat + (f.montant == null ? '' : ' · ' + eur(f.montant)), date: f.date}, f.ref, {render: false})) { S.stack = []; S.view = 'apt'; S.p = {ref: f.ref}; S.tab = 'hist'; render(); toast('Frais supprimé (dans la corbeille)'); }
      }); break;
    }
    case 'ivdel': {
      const iv = S.ivs.find(i => i.id === S.p.id); if (!iv || !canDelIv(iv)) break;
      const t = (iv.direct && iv.real ? iv.real.desc : iv.desc) || CODEL[iv.code];
      confirmSheet(iv.code === 'INFO' ? 'Supprimer cette info ?' : 'Supprimer ce signalement ?', `« ${t} » disparaît de l'appli et des totaux. ${isAdmin() ? 'Il reste dans la corbeille (Réglages), d\'où vous pourrez le restaurer.' : 'Flavio et Melody peuvent le restaurer si besoin.'}`, 'Supprimer', async () => {
        if (await queue('deleteItem', {kind: 'iv', id: iv.id, ref: iv.ref, label: t, date: iv.date}, iv.ref, {render: false})) { S.stack = []; S.view = 'apt'; S.p = {ref: iv.ref}; S.tab = 'hist'; render(); toast('Supprimé' + (isAdmin() ? ' (dans la corbeille)' : '')); }
      }); break;
    }
    case 'restore': { if (!isAdmin()) break; if (await queue('restoreItem', {kind: b.dataset.k, id: b.dataset.id}, null, {label: 'Restauration'})) toast('Restauré : il réapparaît après l\'envoi'); break; }
    case 'cong': S.cong = +b.dataset.i; render(); break;
    case 'reqph': { const v = S.reqPhoto ? 'NON' : 'OUI'; await queue('saveSetting', {key: 'photo_apres_obligatoire', value: v}, null, {label: 'Photo après obligatoire'}); break; }
    case 'resetpin': { const u = S.users.find(x => x.id === b.dataset.id); if (!u) break; confirmSheet('Réinitialiser le code', `${u.n} choisira un nouveau code à sa prochaine connexion. Ses sessions ouvertes restent actives.`, 'Réinitialiser', async () => { try { await api('resetPin', {id: u.id}); toast('Code réinitialisé'); sync(); } catch (err) { toast(err.net ? 'Pas de réseau : réessayez plus tard' : err.message); } }); break; }
    case 'entdone': entSheet(b.dataset.k); break;
    case 'addcm': {
      const iv = S.ivs.find(i => i.id === S.p.id), el = document.getElementById('cm'), t = (el && el.value || '').trim();
      if (!t) { toast('Écrivez ou dictez un commentaire'); break; }
      if (await queue('addComment', {c: {id: uid('cm'), ivId: iv.id, t, at: nowAt()}}, iv.ref)) toast(navigator.onLine ? 'Commentaire ajouté' : 'Commentaire gardé sur le téléphone, envoi au retour du réseau');
      break;
    }
    case 'iset': { const ap = apt(S.p.ref); if (!ap || ap.info[b.dataset.k] === b.dataset.v) break; await queue('saveApt', {ref: ap.ref, fields: {[b.dataset.k]: b.dataset.v}}, ap.ref); break; }
    case 'key+': case 'key-': { const ap = apt(S.p.ref); if (!ap) break; const k = b.dataset.k, n = Math.max(0, (Number(ap.info[k]) || 0) + (a === 'key+' ? 1 : -1)); if (n === (Number(ap.info[k]) || 0)) break; await queue('saveApt', {ref: ap.ref, fields: {[k]: n}}, ap.ref); break; }
  }
});
window.addEventListener('popstate', () => {
  if (VW) { closeViewer(true); return; }
  const sh = document.querySelector('.sheetbg');
  if (sh) { closeSheet(sh); try { history.pushState({rs: 1}, ''); } catch (e) {} return; }
  if (S.me && S.stack.length) back();
});
window.addEventListener('online', () => { S.netDown = false; paintNet(); sync(); });
window.addEventListener('offline', () => { S.netDown = true; paintNet(); });
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && S.me && !S.needLogin && (S.queue.length || Date.now() - S.lastSync > 60000)) sync(); });
setInterval(() => { if (document.visibilityState === 'visible' && S.me && !S.needLogin && Date.now() - S.lastSync > 180000) sync(); }, 60000);

/* ---------- démarrage ---------- */
async function cleanup() {
  try {
    const ops = await DB.all('outbox'), used = new Set();
    JSON.stringify(ops).replace(/L:([\w-]{6,80})/g, (m, c) => { used.add(c); return m; });
    const keys = await DB.keys('blobs');
    for (const k of keys) { if (used.has(k)) continue; const b = await DB.get('blobs', k); if (b && Date.now() - (b.t || 0) > 2 * 864e5) await DB.del('blobs', k); }
    imgIdx = (await DB.get('kv', 'imgidx')) || {};
    const ik = await DB.keys('img');
    if (ik.length > 400) { const sorted = ik.slice().sort((p, q) => (imgIdx[p] || 0) - (imgIdx[q] || 0)); for (const k of sorted.slice(0, ik.length - 300)) { await DB.del('img', k); delete imgIdx[k]; } await DB.set('kv', 'imgidx', imgIdx); }
  } catch (e) {}
}
async function boot() {
  try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist(); } catch (e) {}
  try {
    const [sess, cache, users, fid, sentOps] = await Promise.all([DB.get('kv', 'session'), DB.get('kv', 'cache'), DB.get('kv', 'users'), DB.get('kv', 'fidmap'), DB.get('kv', 'sentOps')]);
    if (users) S.users = users; if (fid) S.fid = fid; if (sentOps) S.sentOps = sentOps;
    if (sess && sess.token) { S.token = sess.token; S.me = sess.me; if (cache && (!cache.me || cache.me.id === sess.me.id)) { S.base = cache; S.loaded = true; } }
    await loadQueue();
  } catch (e) { alertSheet('Stockage indisponible', 'Ce navigateur ne permet pas de garder les données sur le téléphone (navigation privée ?). Ouvrez l\'appli normalement depuis l\'écran d\'accueil.'); }
  rebuild(); render();
  if (S.me) sync(); else loadUsers();
  setTimeout(cleanup, 8000);
}
if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  const hadController = !!navigator.serviceWorker.controller; // première installation : pas de rechargement
  navigator.serviceWorker.register('sw.js').catch(() => {});
  let reloading = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (reloading || !hadController) return; if (S.view === 'new' || S.view === 'frais' || document.querySelector('.sheetbg')) return; reloading = true; location.reload(); });
}
boot();
