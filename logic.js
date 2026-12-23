// Calculs purs (sans écran), testés par tests/logic.test.js
import { PROG, LIB } from './data.js';

export const CYCLE = Object.keys(PROG).filter(id => id !== 'abdos');

export function parseNum(v) {
  const s = String(v ?? '').trim().replace(',', '.');
  if (!/^\d+(\.\d+)?$/.test(s)) return null;
  const n = Math.round(parseFloat(s) * 100) / 100;
  return n <= 999 ? n : null;
}
export const fmt = n => String(n).replace('.', ',');

export function range(r) {
  const m = String(r).match(/\d+/g).map(Number);
  return [m[0], m[1] ?? m[0]];
}

export const byDate = (a, b) => a.date.localeCompare(b.date) || (a.t || 0) - (b.t || 0);

// Toutes les fois où l'exercice a été fait, de la plus ancienne à la plus récente
export function occurrences(sessions, k, skipId) {
  return sessions.filter(s => s.id !== skipId).sort(byDate).flatMap(s => {
    const sets = s.ex.filter(e => e.k === k).flatMap(e => e.sets);
    const note = s.ex.find(e => e.k === k && e.note)?.note || '';
    return sets.length ? [{ id: s.id, date: s.date, est: s.est, p: s.p, sets, note }] : [];
  });
}
export function lastTime(sessions, k, skipId, until = '9999') {
  return occurrences(sessions, k, skipId).filter(o => o.date <= until).at(-1) || null;
}

// Record = la charge la plus lourde ; à charge égale, le plus de répétitions
export const beats = (a, b) => !b || a.kg > b.kg || (a.kg === b.kg && a.reps > b.reps);
export const bestSet = sets => sets.reduce((b, s) => (beats(s, b) ? s : b), null);
export function record(sessions, k, skipId) {
  let r = null;
  for (const o of occurrences(sessions, k, skipId)) {
    const b = bestSet(o.sets);
    if (beats(b, r)) r = { ...b, date: o.date, est: o.est, p: o.p };
  }
  return r;
}

// Charge proposée pour la série j : on suit la montée de la dernière fois,
// sauf si la série d'avant a été faite avec une autre charge.
export function hintKg(last, before, j) {
  const kg = i => last && (last.sets[i] || last.sets.at(-1)).kg;
  if (before === null || (last && before === kg(j - 1))) return last ? kg(j) : null;
  return before;
}

// Règle du PDF : toutes les séries en haut de la fourchette => on ajoute 1 à 2,5 kg
export function shouldIncrease(last, reps) {
  return !!last && last.sets.length >= 2 && last.sets.every(s => s.reps >= range(reps)[1]);
}

// Séance suivante dans l'ordre Push A ... Lower C, d'après la dernière faite
export function nextSession(sessions) {
  const l = sessions.filter(s => CYCLE.includes(s.p)).sort(byDate).at(-1);
  return l ? CYCLE[(CYCLE.indexOf(l.p) + 1) % CYCLE.length] : CYCLE[0];
}
export function lastDone(sessions, p) {
  return sessions.filter(s => s.p === p).sort(byDate).at(-1) || null;
}

// "20 kg × 10, 10, 8 puis 25 kg × 6"
export function setsText(sets, unit = 'kg') {
  if (unit !== 'kg') return sets.map(s => s.reps).join(', ') + (unit === 's' ? ' s' : ' reps');
  // montée à répétitions égales : "45, 52, 59 kg × 10"
  if (new Set(sets.map(s => s.kg)).size > 1 && sets.every(s => s.reps === sets[0].reps)) return `${sets.map(s => fmt(s.kg)).join(', ')} kg × ${sets[0].reps}`;
  const g = [];
  for (const s of sets) g.at(-1)?.kg === s.kg ? g.at(-1).r.push(s.reps) : g.push({ kg: s.kg, r: [s.reps] });
  return g.map(x => `${x.kg ? fmt(x.kg) + ' kg' : 'Sans charge'} × ${x.r.join(', ')}`).join(' puis ');
}

// Contrôle d'un fichier de sauvegarde : renvoie les séances valides, ou null
export function readBackup(text) {
  let d;
  try { d = JSON.parse(text); } catch { return null; }
  if (d?.app !== 'muscu' || !Array.isArray(d.sessions)) return null;
  const num = n => typeof n === 'number' && n >= 0 && n <= 999;
  const ok = d.sessions.every(s => s && typeof s.id === 'string' && /^[\w-]+$/.test(s.id) && PROG[s.p] &&
    /^\d{4}-\d\d-\d\d$/.test(s.date) && Array.isArray(s.ex) &&
    (s.est === undefined || typeof s.est === 'boolean') && s.ex.every(e => /^[\w-]+$/.test(e.k) && (LIB[e.k] || typeof e.n === 'string') &&
      (e.for === undefined || LIB[e.for]) && Array.isArray(e.sets) && e.sets.every(x => num(x.kg) && num(x.reps))));
  return ok ? d.sessions : null;
}
// Historique chiffré : AES-GCM, clé tirée du code (PBKDF2)
const b64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
export async function keyFrom(code, salt, use) {
  const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(code), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: 600000 }, k, { name: 'AES-GCM', length: 256 }, false, [use]);
}
export async function decrypt(box, code) {
  try {
    const key = await keyFrom(code, b64(box.salt), 'decrypt');
    return new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b64(box.iv) }, key, b64(box.data)));
  } catch { return null; }
}
export function merge(mine, theirs) {
  const m = new Map(theirs.map(s => [s.id, s]));
  for (const s of mine) m.set(s.id, s);
  return [...m.values()].sort(byDate);
}
