import { LIB, PROG, INFO, SHAPES, BASE } from './data.js';
import * as L from './logic.js';
import * as N from './nuage.js';
import { TIPS, SAFETY, MACROS, FOOD, MEALS, FAT } from './guide.js';

const ico = d => `<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;
const BACK = ico('M15 5l-7 7 7 7'), NEXT = ico('M9 5l7 7-7 7');
const $ = s => document.querySelector(s);
const app = $('#app'), dlg = $('#dlg');
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const { fmt } = L;

// ---------- Mémoire du téléphone ----------
// Tout est écrit à deux endroits (localStorage + IndexedDB) : si l'un se vide, l'autre le remplit.
const base = new Promise(ok => {
  try {
    const r = indexedDB.open('muscu', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('kv');
    r.onsuccess = () => ok(r.result); r.onerror = () => ok(null);
  } catch { ok(null); }
});
const put = (k, v) => base.then(db => { db?.transaction('kv', 'readwrite').objectStore('kv').put(JSON.stringify(v), k); }).catch(() => {});
const get = k => base.then(db => new Promise(ok => {
  if (!db) return ok(null);
  const r = db.transaction('kv').objectStore('kv').get(k);
  r.onsuccess = () => ok(r.result ? JSON.parse(r.result) : null); r.onerror = () => ok(null);
})).catch(() => null);
const load = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
function save(k, v) {
  put(k, v);
  if (k === 'muscu.sessions' || k === 'muscu.trash') soon();
  try { localStorage.setItem(k, JSON.stringify(v)); return true; }
  catch { toast("Impossible d'enregistrer : la mémoire du téléphone est pleine ou bloquée."); return false; }
}
let sessions = load('muscu.sessions', []);
let drafts = load('muscu.drafts', {});     // séances en cours, une par séance du programme
let trash = load('muscu.trash', []);       // séances supprimées, toujours récupérables
let backup = load('muscu.backup', { n: 0 });
let cloud = load('muscu.nuage', {});       // sauvegarde en ligne : clé, date et état
let edit = null, cur = null, filter = '', muscle = '';
let at = null, just = null;   // affiche montrée à l'accueil, séance qui vient d'être finie
// Ajoute ce qui manque ici (autre mémoire du téléphone ou copie en ligne) ; renvoie vrai si des séances sont revenues
function absorb(other) {
  const all = N.join({ sessions, trash }, other), more = all.sessions.length > sessions.length;
  const changed = more || all.trash.length !== trash.length;
  ({ sessions, trash } = all);
  if (changed) { save('muscu.sessions', sessions); save('muscu.trash', trash); }
  if (more && !cur) { at = null; route(); }
  return more;
}
async function recover() {
  const [s, d, c, b, n] = await Promise.all(['sessions', 'drafts', 'trash', 'backup', 'nuage'].map(k => get('muscu.' + k)));
  const lost = k => localStorage.getItem(k) === null;
  if (d && lost('muscu.drafts')) drafts = d;
  if (b && lost('muscu.backup')) backup = b;
  if (n && lost('muscu.nuage')) cloud = n;
  absorb({ sessions: s || [], trash: c || [] });
  save('muscu.sessions', sessions); save('muscu.drafts', drafts); save('muscu.trash', trash); save('muscu.backup', backup); save('muscu.nuage', cloud);
}

// ---------- Sauvegarde en ligne ----------
const CLOUD_ERR = {
  reseau: "En attente d'internet. La copie partira toute seule.",
  cle: 'Ta clé GitHub ne marche plus. Crée-en une nouvelle.',
  acces: "Ta clé n'ouvre pas le dossier muscu-sauvegarde. Refais-la en choisissant ce dossier.",
  fichier: "La copie en ligne est illisible. Rien n'a été écrasé : préviens Claude.",
  github: 'GitHub ne répond pas. Nouvel essai au prochain lancement.',
};
let busy = false, again = false, ct = 0;
const soon = () => { if (cloud.key) { clearTimeout(ct); ct = setTimeout(cloudSync, 400); } };
async function cloudSync() {
  if (!cloud.key) return;
  if (busy) { again = true; return; }
  busy = true;
  const key = cloud.key;
  let got = null, err = null;
  try { got = await N.sync(key, { sessions, trash }); } catch (e) { err = e.kind || 'github'; }
  busy = false;
  if (cloud.key !== key) return;   // arrêtée ou changée entre-temps
  if (got) absorb(got);
  cloud = got ? { key, at: Date.now(), n: sessions.length } : { ...cloud, err };
  save('muscu.nuage', cloud); paintCloud();
  if (again) { again = false; soon(); }
}
const cloudAt = () => new Date(cloud.at).toLocaleString('fr-FR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
const bad = () => cloud.err && cloud.err !== 'reseau';
function cloudBox() {
  if (!cloud.key) return `<button class="alert o" data-a="cloud">Activer la sauvegarde en ligne<span>Une copie part toute seule après chaque séance. À régler une seule fois.</span></button>`;
  return `<div class="alert cloud ${bad() ? 'ko' : ''}">${bad() ? 'Sauvegarde en ligne arrêtée' : `${CHECK}Sauvegarde en ligne active`}<span>${cloud.err ? CLOUD_ERR[cloud.err] + ' ' : ''}${cloud.at ? `Dernière copie : ${cloudAt()}, ${cloud.n} séances.` : ''}</span>${bad() ? '<button data-a="cloud">Mettre une nouvelle clé</button>' : ''}</div>`;
}
function paintCloud() { const el = $('#cloud'); if (el) el.innerHTML = el.dataset.home && cloud.key && !bad() ? '' : cloudBox(); }
function askCloud() {
  dlg.innerHTML = `<h2 class="big">Sauvegarde en ligne</h2><p class="soft">Tes séances seront copiées dans ton dossier privé GitHub. Il te faut une clé, à créer une seule fois.</p>
    <ol class="how"><li><a class="go" href="${N.KEY_PAGE}" target="_blank" rel="noopener noreferrer">Créer ma clé sur GitHub</a></li>
    <li>Dans <b>Repository access</b>, choisis <b>Only select repositories</b>, puis <b>muscu-sauvegarde</b>.</li>
    <li>Tout en bas, appuie sur <b>Generate token</b>, puis copie la clé.</li>
    <li>Reviens ici et colle-la. Ne l'envoie à personne, même pas à Claude.</li></ol>
    <form id="cloud-f"><label for="cloud-k">Ta clé</label><input class="field" id="cloud-k" type="password" autocomplete="off" autocapitalize="none" autocorrect="off" spellcheck="false" placeholder="github_pat_…">
    <p id="cloud-e" class="err" role="alert"></p>
    <div class="btns"><button class="go" id="cloud-go">Activer</button><button type="button" data-a="close">Plus tard</button></div></form>`;
  dlg.showModal();
}
async function cloudOn() {
  const key = $('#cloud-k').value.trim(), b = $('#cloud-go'), no = t => { const e = $('#cloud-e'); if (e) { e.textContent = t; b.disabled = false; b.textContent = 'Activer'; } };
  if (!N.validKey(key)) return no(key.startsWith('ghp_') ? 'Cette clé ouvre tout ton compte. Crée plutôt celle du bouton orange.' : 'La clé doit commencer par github_pat_.');
  b.disabled = true; b.textContent = 'Vérification…';
  let got;
  try { got = await N.sync(key, { sessions, trash }, { force: true }); }   // écrit vraiment, pour vérifier la clé
  catch (e) { return no(e.kind === 'reseau' ? 'Connecte-toi à internet, puis réessaie.' : e.kind === 'cle' ? 'GitHub refuse cette clé. Copie-la en entier.' : CLOUD_ERR[e.kind] || CLOUD_ERR.github); }
  cloud = { key }; absorb(got);
  cloud = { key, at: Date.now(), n: sessions.length }; save('muscu.nuage', cloud);
  if (dlg.open) dlg.close();
  if (!cur) route();
  toast(`Sauvegarde activée : ${sessions.length} séances en ligne.`);
}
addEventListener('online', soon);
document.addEventListener('visibilitychange', () => { if (!document.hidden && cloud.err) soon(); });

// ---------- Textes ----------
const CHECK = ico('M5 12.5l5 5L19 7'), PLUS = ico('M12 5v14M5 12h14'), MINUS = ico('M5 12h14');
const pad = n => String(n).padStart(2, '0');
const today = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const dateTxt = (s, o = { day: 'numeric', month: 'short' }) => {
  const [y, m, d] = s.split('-').map(Number);
  if (y !== new Date().getFullYear()) o = { ...o, year: 'numeric' };
  return new Date(y, m - 1, d).toLocaleDateString('fr-FR', o);
};
const NAME = { push: 'Push', pull: 'Pull', legs: 'Legs', upper: 'Upper', lower: 'Lower', abdos: 'Circuit abdos' };
const title = p => p === 'abdos' ? NAME.abdos : `${NAME[PROG[p].d]} ${PROG[p].w}`;
const EX = {};   // nom et unité de chaque exercice
for (const p of Object.values(PROG)) for (const e of p.ex) EX[e.k] ??= { n: e.n, unit: e.unit || 'kg' };
// Exercices ajoutés à la main (absents du PDF) : leur nom est gardé dans les séances
const info = k => LIB[k] ? { ...LIB[k], ...EX[k], pics: true } : { n: customs()[k] || k, unit: 'kg', m: 'Exercice ajouté par toi', mus: '', p: [], s: [], ex: '', br: '' };
const customs = () => Object.fromEntries([...sessions, ...Object.values(drafts), ...(cur ? [cur] : [])].flatMap(s => s.ex).filter(e => e.n).map(e => [e.k, e.n]));
const when = (s, o) => (s.est ? '≈ ' : '') + dateTxt(s.date, o);
const kgLabel = k => k === 'sdt_roumain_halt' ? 'kg au total' : /haltères/i.test(info(k).m) ? 'kg par haltère' : 'kg';

function bodySvg(p, s = [], view = 'auto', onOrange = false, cls = 'body') {
  const n = v => SHAPES.filter(x => x[1] === v && p.includes(x[0])).length;
  if (view === 'auto') view = n('f') >= n('b') ? 'f' : 'b';
  const vb = { both: '0 0 200 182', f: '0 0 100 182', b: '100 0 100 182' }[view];
  const col = k => p.includes(k) ? (onOrange ? '#fff' : '#FF7A00') : s.includes(k) ? (onOrange ? '#8f8f94' : '#8A4300') : '#2E2E2E';
  return `<svg class="${cls}" viewBox="${vb}" aria-hidden="true">${BASE}${SHAPES.map(([k, , d]) => `<g fill="${col(k)}">${d}</g>`).join('')}</svg>`;
}
function sessionBody(p, onOrange = true, cls = 'body') {
  const main = [...new Set(PROG[p].ex.flatMap(e => LIB[e.k].p))];
  const sec = [...new Set(PROG[p].ex.flatMap(e => LIB[e.k].s))].filter(k => !main.includes(k));
  return bodySvg(main, sec, 'both', onOrange, cls);
}
const groupe = p => p === 'abdos' ? 'Abdominaux et gainage' : INFO[PROG[p].d].groupe.replace(' (+ abdos)', '').replaceAll(' · ', ', ');

const pic = (k, cls = '', j = 0) => LIB[k] ? `<img class="${cls}" src="img/${k}-${j}.webp" alt="" loading="lazy" width="850" height="567">` : `<span class="${cls} nopic">${esc(info(k).n[0])}</span>`;
// Séries en cases : la charge en grand, les répétitions dessous. `top` = la série record, en orange.
const cell = (s, u) => u === 'kg' ? `<b>${fmt(s.kg)}<small> kg</small></b><span>${s.reps} reps</span>` : `<b>${s.reps}</b><span>${u === 's' ? 'secondes' : 'reps'}</span>`;
const tiles = (sets, u, top) => `<ul class="tiles">${sets.map(s => `<li class="${s === top ? 'top' : ''}">${cell(s, u)}</li>`).join('')}</ul>`;
const recSet = (o, r) => r && o.id === r.id ? o.sets.find(s => s.kg === r.kg && s.reps === r.reps) : null;
const move = k => `<button class="move" data-a="move" aria-label="Mouvement en images. Appuie pour arrêter ou relancer.">${pic(k)}${pic(k, 'end', 1)}<i aria-hidden="true"></i></button>`;
const and = a => a.length > 1 ? a.slice(0, -1).join(', ') + ' et ' + a.at(-1) : a[0];

const CODE_CARD = `<button class="alert o" data-a="code">Retrouver mon historique<span>Tape ton code une seule fois : toutes tes charges et tes records s'affichent.</span></button>`;

// ---------- Accueil ----------
const DAYS = ['push', 'pull', 'legs', 'upper', 'lower'];
const state = (p, done, next) => drafts[p] ? 'draft' : p === next ? 'next' : done.has(p) ? 'done' : 'todo';
function progress(done) {
  const n = done.size, all = L.CYCLE.length, rest = L.CYCLE.filter(p => !done.has(p)).map(title);
  if (!n) return ['15 séances à faire', 'Trois semaines, cinq séances par semaine.'];
  if (n === all) return ['15 séances faites sur 15', 'Programme terminé. Il recommence avec Push A.'];
  return [`${n} séance${n > 1 ? 's' : ''} faite${n > 1 ? 's' : ''} sur ${all}`, rest.length <= 5 ? `Il te reste ${and(rest)}.` : `Il t'en reste ${rest.length}.`];
}
function poster(p, st, done) {
  const n = PROG[p].ex.length, sets = PROG[p].ex.reduce((a, e) => a + e.s, 0), l = p === 'abdos' ? L.lastDone(sessions, p) : done.get(p);
  const d = drafts[p], ok = d && d.ex.flatMap(x => x.sets).filter(s => s.ok).length;
  const line = d ? `En cours, ${ok} série${ok > 1 ? 's' : ''} validée${ok > 1 ? 's' : ''}` : st === 'next' ? `Ta prochaine séance, ${sets} séries` : l ? `Faite le ${when(l)}` : `${n} exercices, ${sets} séries`;
  return `<a class="poster ${st}" href="#s-${p}" data-p="${p}"><div class="ph">${pic(PROG[p].ex[0].k)}</div>
    <div class="pan"><h2>${p === 'abdos' ? 'Abdos' : title(p)}</h2><p>${groupe(p)}<br>${line}</p><span class="go">${d ? 'Reprendre la séance' : st === 'next' ? 'Commencer la séance' : l ? 'Refaire la séance' : 'Ouvrir la séance'}</span></div></a>`;
}
function home() {
  const next = L.nextSession(sessions), done = L.cycle(sessions), all = [...L.CYCLE, 'abdos'];
  at ??= Object.values(drafts).sort(L.byDate).at(-1)?.p || next;
  const [big, small] = progress(done);
  const btn = p => { const st = state(p, done, next); return `<button class="${st} ${p === just ? 'just' : ''}" data-a="see" data-p="${p}" aria-label="${title(p)}, ${{ draft: 'en cours', next: 'prochaine séance', done: 'faite', todo: 'à faire' }[st]}">${p === 'abdos' ? 'Circuit abdos' : st === 'done' ? CHECK : st === 'todo' ? '' : ico('M8 5l11 7-11 7z')}</button>`; };
  app.innerHTML = `<h1 class="sr">Mes séances</h1>
  <div id="deck">${all.map(p => poster(p, p === 'abdos' && !drafts[p] ? 'todo' : state(p, done, next), done)).join('')}</div>
  ${sessions.length ? '' : CODE_CARD}
  <section class="sec"><h2 class="big">${big}</h2><p class="soft">${small}</p>
    <div class="map"><span></span>${DAYS.map(d => `<span>${NAME[d]}</span>`).join('')}${['A', 'B', 'C'].map(w => `<strong>${w}</strong>${DAYS.map(d => btn(`${w}-${d}`)).join('')}`).join('')}<span></span>${btn('abdos')}</div></section>
  <div id="cloud" data-home="1"></div>`;
  paintCloud();
  just = null;
  const deck = $('#deck');
  see(at, 'instant'); follow();
  let raf; deck.addEventListener('scroll', () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(follow); }, { passive: true });
}
function see(p, behavior) {
  const deck = $('#deck'), el = deck.querySelector(`[data-p="${p}"]`);
  deck.scrollTo({ left: el.offsetLeft - (deck.clientWidth - el.offsetWidth) / 2, behavior: behavior || (calm() ? 'instant' : 'smooth') });
}
// Le doigt fait glisser les affiches : la photo suit un peu moins vite, la case du tableau s'allume
function follow() {
  const deck = $('#deck'); if (!deck) return;
  const mid = deck.scrollLeft + deck.clientWidth / 2; let best = null, min = 1e9;
  for (const el of deck.children) {
    const d = el.offsetLeft + el.offsetWidth / 2 - mid;
    if (Math.abs(d) < min) { min = Math.abs(d); best = el; }
    if (Math.abs(d) < deck.clientWidth * 1.5 && !calm()) el.style.setProperty('--d', (d / deck.clientWidth).toFixed(3));
  }
  at = best.dataset.p;
  document.querySelectorAll('.map button').forEach(b => b.dataset.p === at ? b.setAttribute('aria-current', 'true') : b.removeAttribute('aria-current'));
}

// ---------- Séance ----------
const blank = p => ({ id: 's' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), p, date: today(), t: Date.now(),
  ex: PROG[p].ex.map(e => ({ k: e.k, slot: e.k, note: '', sets: Array.from({ length: e.s }, () => ({ kg: '', reps: '', ok: false })) })) });
function toEdit(s) {   // séance enregistrée -> formulaire
  const b = blank(s.p);
  b.ex.forEach(e => {
    const o = s.ex.find(x => (x.for || x.k) === e.slot);
    if (!o) return;
    e.k = o.k; if (o.n) e.n = o.n;
    e.note = o.note || '';
    e.sets = o.sets.map(x => ({ kg: fmt(x.kg), reps: String(x.reps), ok: true }));
  });
  return { ...b, id: s.id, date: s.date, est: s.est, t: s.t, edit: true };
}
function keep() {
  if (cur.edit) return;
  if (!drafts[cur.p]) { cur.date = today(); cur.t = Date.now(); }
  drafts[cur.p] = cur; save('muscu.drafts', drafts);
}
// Ligne du programme, avec l'exercice réellement fait s'il a été remplacé
const plan = i => {
  const x = cur.ex[i], e = PROG[cur.p].ex.find(e => e.k === x.slot);
  return x.k === x.slot ? e : { ...e, k: x.k, n: x.n || info(x.k).n, old: e.n };
};
const unit = i => info(cur.ex[i].k).unit;
const past = i => L.lastTime(sessions, plan(i).k, cur.id, cur.date);
// Valeurs proposées d'après la dernière fois
function hint(i, j) {   // chaque série ne dépend que d'elle-même : modifier l'une ne touche jamais les autres
  const s = L.proposed(past(i), j);
  return s ? { kg: fmt(s.kg), reps: String(s.reps) } : { kg: '', reps: '' };
}
const good = (i, s) => (unit(i) !== 'kg' || L.parseNum(s.kg) !== null) && Number.isInteger(L.parseNum(s.reps)) && L.parseNum(s.reps) > 0;
// Série affichée en grand : celle choisie, sinon la première pas encore validée
const active = x => x.at != null && x.sets[x.at] ? x.at : x.sets.findIndex(s => !s.ok);
const shown = (i, j, f) => { const v = String(cur.ex[i].sets[j][f]).trim(); return v === '' ? hint(i, j)[f] : v; };
function nowTiles(i) {
  const x = cur.ex[i], u = unit(i), a = active(x);
  return x.sets.map((s, j) => {
    const kg = shown(i, j, 'kg') || '–', reps = shown(i, j, 'reps') || '–';
    return `<button class="${s.ok ? 'ok' : ''}" data-a="pick" data-i="${i}" data-j="${j}" ${j === a ? 'aria-current="true"' : ''} aria-label="Série ${j + 1}, ${u === 'kg' ? esc(kg) + ' kg, ' : ''}${esc(reps)} ${u === 's' ? 'secondes' : 'répétitions'}, ${s.ok ? 'faite' : 'à faire'}">${cell({ kg: esc(kg), reps: esc(reps) }, u)}</button>`;
  }).join('') + (x.sets.length < 10 ? `<button class="plus" data-a="add" data-i="${i}" aria-label="Ajouter une série">${PLUS}</button>` : '');
}
function stepper(i, j, f, lab) {
  const b = (d, svg, t) => `<button data-step="${d}" data-i="${i}" data-j="${j}" data-f="${f}" aria-label="${t} ${lab}">${svg}</button>`;
  return `<div class="step">${b(-1, MINUS, 'Moins de')}<label><input inputmode="decimal" enterkeyhint="done" autocomplete="off" maxlength="6" id="${f}-${i}" data-i="${i}" data-j="${j}" data-f="${f}" value="${esc(shown(i, j, f))}" placeholder="–"><span>${lab}</span></label>${b(1, PLUS, 'Plus de')}</div>`;
}
function zone(i) {
  const x = cur.ex[i], u = unit(i), j = active(x), l = past(i), n = x.sets.length;
  const cols = Math.min(5, Math.max(l ? l.sets.length : 0, n + 1, 4));
  const was = l ? `<div class="was" style="--n:${cols}"><p>Dernière fois<span>${title(l.p)}, ${when(l)}</span></p>${l.sets.map(s => `<span>${u === 'kg' ? `${fmt(s.kg)} × ${s.reps}` : s.reps}</span>`).join('')}</div>` : '';
  return `${was}<div class="now" style="--n:${cols}">${nowTiles(i)}</div>` + (j < 0
    ? `<p class="over">${CHECK}Exercice fini. Touche une série pour la corriger.</p>`
    : `<div class="panel"><p class="which"><strong>Série ${j + 1} sur ${n}</strong>${n > 1 ? `<button data-a="del" data-i="${i}" data-j="${j}">Enlever</button>` : ''}</p>
      <div class="steps">${u === 'kg' ? stepper(i, j, 'kg', kgLabel(plan(i).k)) : ''}${stepper(i, j, 'reps', u === 's' ? 'secondes' : 'reps')}</div>
      <button class="go ${x.sets[j].ok ? 'calm' : ''}" data-a="tick" data-i="${i}" data-j="${j}">${x.sets[j].ok ? 'C\'est bon' : `Valider la série ${j + 1}`}</button></div>`);
}
function exCard(i) {
  const e = plan(i), x = cur.ex[i], u = unit(i), lib = info(e.k), l = past(i), r = L.record(sessions, e.k, cur.id), kg = u === 'kg';
  const up = l && kg && L.shouldIncrease(l, e.r);
  return `<article class="ex" id="ex-${i}">
    ${lib.pics ? move(e.k) : ''}
    <div class="in"><h2>${esc(e.n)}</h2>${e.old ? `<p class="soft">À la place de : ${esc(e.old)}</p>` : ''}
    <p class="goal">${e.goal ? esc(e.goal) : `${e.s} séries de ${esc(e.r)}`}<span>Repos ${e.rest} s</span></p>
    ${l ? `${l.note ? `<p class="soft">Ta note : ${esc(l.note)}</p>` : ''}
      <a class="rec" href="#x-${e.k}"><span>Record</span><b>${recTxt(e.k, r)}</b><span class="see">Ma progression</span>${NEXT}</a>
      ${up ? '<p class="up">Toutes tes séries étaient au maximum : ajoute 1 à 2,5 kg.</p>' : ''}`
      : `<p class="soft">${kg ? 'Première fois : règle ta charge, elle sera gardée.' : 'Première fois.'}</p>`}
    <div class="zone" id="zone-${i}">${zone(i)}</div>
    <details><summary>Technique et options</summary><div>${lib.pics ? `<div class="tech">${bodySvg(lib.p, lib.s)}<div><p class="soft">${esc(lib.m)}<br>${esc(lib.mus.replaceAll(' · ', ', '))}</p><p>${esc(lib.ex)}</p><p>${esc(lib.br)}</p></div></div>` : ''}
      <label class="soft" for="note-${i}">Ma note</label><textarea id="note-${i}" data-i="${i}" data-f="note" rows="1" maxlength="300" placeholder="Réglage du siège, sensation…">${esc(x.note)}</textarea>
      ${cur.p === 'abdos' ? '' : `<button data-a="swap" data-i="${i}">Remplacer l'exercice</button>`}</div></details></div>
  </article>`;
}
function redraw(i) { $(`#zone-${i}`).innerHTML = zone(i); paintJump(); }
// Barre des exercices en photos : un appui y descend, la case devient blanche quand c'est fini
const left = x => x.sets.filter(s => !s.ok).length;
const jump = () => cur.ex.map((x, i) => {
  const n = x.sets.length - left(x);
  return `<button data-a="to" data-i="${i}" class="${left(x) ? '' : 'full'}" aria-label="${esc(plan(i).n)}, ${n} séries faites sur ${x.sets.length}">${pic(x.k)}${left(x) ? `<i style="transform:scaleX(${n / x.sets.length})"></i>` : CHECK}</button>`;
}).join('');
let here = 0;
function paintJump() { $('#jump').innerHTML = jump(); mark(here); }
function mark(i) { here = i; document.querySelectorAll('#jump button').forEach((b, k) => k === i ? b.setAttribute('aria-current', 'true') : b.removeAttribute('aria-current')); }
const slide = i => $(`#ex-${i}`)?.scrollIntoView({ behavior: calm() ? 'instant' : 'smooth' });
function session() {
  const p = cur.p, inf = INFO[PROG[p].d]; here = 0;
  const intro = p === 'abdos'
    ? '<p>3 à 4 tours du circuit. Repos : 30 à 45 secondes entre les exercices, 1 à 2 minutes entre les tours.</p><p>Une série = un tour. Pour un 4e tour, ajoute une série.</p>'
    : `<p>${esc(inf.warm)}</p><p class="soft">${esc(inf.hydra)}</p>`;
  app.innerHTML = `<header class="hero"><div class="ph">${pic(PROG[p].ex[0].k)}</div><a class="back" href="${cur.edit ? '#suivi' : '#home'}" aria-label="Retour">${BACK}</a>
    <div class="pan"><div><h1>${p === 'abdos' ? 'Abdos' : title(p)}</h1><p>${cur.edit ? 'Séance du ' + when(cur) : groupe(p)}</p></div>${sessionBody(p)}</div></header>
  <div id="jump" role="group" aria-label="Aller à un exercice">${jump()}</div>
  <details class="box"><summary>${p === 'abdos' ? 'Comment faire le circuit' : 'Échauffement, 5 à 10 min'}</summary><div>${intro}</div></details>
  ${cur.ex.map((_, i) => exCard(i)).join('')}
  <section class="sec"><button class="go" data-a="finish">${cur.edit ? 'Enregistrer les changements' : 'Terminer la séance'}</button>
  <div class="btns">${PROG[p].d === 'legs' && !cur.edit ? '<button data-a="go" data-h="s-abdos">Faire le circuit abdos ensuite</button>' : ''}<button class="danger" data-a="drop">${cur.edit ? 'Supprimer cette séance' : 'Effacer ce que j\'ai saisi'}</button></div></section>`;
  watchEx(); mark(0);
}
// L'exercice à l'écran s'allume dans la barre
let eye = null;
function watchEx() {
  eye?.disconnect();
  eye = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) mark(+e.target.id.slice(3)); }), { rootMargin: '-35% 0px -60% 0px' });
  document.querySelectorAll('.ex').forEach(x => eye.observe(x));
}
// Boutons − et + : 1 par appui, défile si on reste appuyé
function step(b) {
  const i = +b.dataset.i, j = +b.dataset.j, { f } = b.dataset, s = cur.ex[i].sets[j], v = L.parseNum(shown(i, j, f)), d = +b.dataset.step;
  const start = f === 'reps' ? L.range(plan(i).r)[0] : 0;
  const n = v === null ? (f === 'kg' ? Math.max(0, d) : start) : Math.min(999, Math.max(f === 'kg' ? 0 : 1, Math.round((v + d) * 100) / 100));
  s[f] = fmt(n); $(`#${f}-${i}`).value = fmt(n); $(`#${f}-${i}`).closest('.step').classList.remove('bad'); changed(i, j);
}
function changed(i, j) {   // une série déjà validée reste validée tant que ses valeurs sont bonnes
  const s = cur.ex[i].sets[j]; if (s.ok && !good(i, s)) s.ok = false;
  keep(); $(`#zone-${i} .now`).innerHTML = nowTiles(i);
}
let hold = null;
const letGo = () => { clearTimeout(hold); hold = null; };
document.addEventListener('pointerdown', ev => {
  const b = ev.target.closest('[data-step]'); if (!b || ev.button) return;
  step(b); letGo();
  const again = () => { if (!b.isConnected) return letGo(); step(b); hold = setTimeout(again, 80); };
  hold = setTimeout(again, 420);
});
for (const e of ['pointerup', 'pointercancel', 'blur']) addEventListener(e, letGo);
document.addEventListener('contextmenu', ev => { if (ev.target.closest('[data-step]')) ev.preventDefault(); });

function tick(i, j) {
  const x = cur.ex[i], s = x.sets[j], kg = unit(i) === 'kg';
  if (s.ok) { x.at = null; return redraw(i); }
  const vk = kg ? L.parseNum(shown(i, j, 'kg')) : 0, vr = L.parseNum(shown(i, j, 'reps'));
  const bad = kg && vk === null ? 'kg' : !vr || !Number.isInteger(vr) ? 'reps' : null;
  if (bad) {
    const el = $(`#${bad}-${i}`); el.closest('.step').classList.add('bad'); el.focus();
    return toast(bad === 'kg' ? 'Indique la charge en kg (0 si tu fais sans poids).' : 'Indique un nombre entier supérieur à 0.');
  }
  // comparé à tout l'historique et aux séries déjà validées aujourd'hui
  const done = x.sets.filter(s => s.ok).map(s => ({ kg: L.parseNum(s.kg) || 0, reps: L.parseNum(s.reps) }));
  const old = L.record(sessions, plan(i).k, cur.id);
  Object.assign(s, { kg: kg ? fmt(vk) : '0', reps: String(vr), ok: true }); x.at = null;
  keep(); redraw(i); $(`#zone-${i} .now`).children[j].classList.add('pop');
  if (old && L.beats({ kg: vk, reps: vr }, L.bestSet([old, ...done]))) toast(`Nouveau record : ${recTxt(plan(i).k, { kg: vk, reps: vr })}`, true);
  if (cur.edit) return;
  startRest(plan(i).rest);
  if (!left(x)) {   // exercice fini : on descend au prochain qui ne l'est pas
    const n = cur.ex.findIndex((x, k) => k > i && left(x)), p = cur.p;
    if (n > 0) setTimeout(() => { if (cur?.p === p && !document.activeElement?.matches('input,textarea')) slide(n); }, 900);
  }
}
function result() {   // formulaire -> séance à enregistrer (séries validées seulement)
  const ex = cur.ex.map(e => ({ k: e.k, ...(e.k !== e.slot && { for: e.slot }), ...(e.n && { n: e.n }), ...(e.note.trim() && { note: e.note.trim() }), sets: e.sets.filter(s => s.ok).map(s => ({ kg: L.parseNum(s.kg) || 0, reps: L.parseNum(s.reps) })) })).filter(e => e.sets.length);
  return { id: cur.id, p: cur.p, date: cur.date, t: cur.t, ex };
}
function finish() {
  const r = result(), n = r.ex.reduce((a, e) => a + e.sets.length, 0), all = cur.ex.reduce((a, e) => a + e.sets.length, 0);
  if (!n) return toast('Valide au moins une série avec le bouton « fait ».');
  const recs = r.ex.flatMap(e => {
    const old = L.record(sessions, e.k, cur.id), b = L.bestSet(e.sets);
    return !cur.edit && old && L.beats(b, old) ? [`<li>${pic(e.k, 'th')}<b>${esc(info(e.k).n)}</b><span class="r">${recTxt(e.k, b)}</span></li>`] : [];
  });
  dlg.innerHTML = `<h2 class="big">${n === all ? 'Séance complète' : title(cur.p)}</h2><p class="soft">${n} séries validées sur ${all}.${n < all ? ' Les autres ne seront pas enregistrées.' : ''}</p>${recs.length ? `<h3>${recs.length > 1 ? recs.length + ' records battus' : 'Record battu'}</h3><ul class="won">${recs.join('')}</ul>` : ''}
    <label for="when">Date de la séance</label><input class="field" type="date" id="when" value="${cur.date}" max="${today()}">
    <div class="btns"><button class="go" data-a="store">Enregistrer</button><button data-a="close">Continuer la séance</button></div>`;
  dlg.showModal();
}
function store() {
  const d = $('#when').value;
  if (!d || d > today()) return toast('Choisis une date valide, pas dans le futur.');
  const s = { ...result(), date: d, ...(cur.est && d === cur.date && { est: true }) };
  const list = sessions.filter(x => x.id !== s.id).concat(s).sort(L.byDate);
  if (!save('muscu.sessions', list)) return;
  sessions = list;
  if (!cur.edit) { delete drafts[cur.p]; save('muscu.drafts', drafts); }
  const was = cur.edit, n = L.cycle(sessions).size; edit = null; cur = null; at = null; stopRest(); dlg.close();
  if (was) { go('suivi'); return toast('Changements enregistrés.'); }
  just = s.p; go('home'); toast(s.p === 'abdos' ? 'Circuit abdos enregistré.' : `${title(s.p)} enregistrée. ${n} sur 15.`);
}
// Remplacer un exercice (machine prise, autre variante) : les séries déjà notées suivent
function swap(i) {
  const x = cur.ex[i], own = customs(), names = { ...Object.fromEntries(Object.keys(EX).filter(k => EX[k].unit === 'kg').map(k => [k, EX[k].n])), ...own };
  const ks = Object.keys(names).filter(k => k !== x.slot).sort((a, b) => names[a].localeCompare(names[b], 'fr'));
  dlg.innerHTML = `<h2>Remplacer l'exercice</h2>
    <label for="swap-k">Choisis dans la liste</label><select class="field" id="swap-k"><option value="${x.slot}">${esc(EX[x.slot].n)} (prévu)</option>${ks.map(k => `<option value="${esc(k)}" ${k === x.k ? 'selected' : ''}>${esc(names[k])}</option>`).join('')}</select>
    <label for="swap-n">Ou écris le nom d'un autre exercice</label><input class="field" id="swap-n" maxlength="60" autocomplete="off">
    <div class="btns"><button class="go" data-a="swap-yes" data-i="${i}">Remplacer</button><button data-a="close">Annuler</button></div>`;
  dlg.showModal();
}
function swapYes(i) {
  const x = cur.ex[i], n = $('#swap-n').value.trim(), names = customs();
  const slug = n.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  if (n && !slug) return toast('Écris un nom avec des lettres.');
  x.k = n ? 'perso-' + slug : $('#swap-k').value;
  if (LIB[x.k]) delete x.n; else x.n = n || names[x.k];
  x.at = null; dlg.close(); keep(); $(`#ex-${i}`).outerHTML = exCard(i); paintJump(); watchEx();
}
function ask(t, txt, yes, act) {
  dlg.innerHTML = `<h2>${t}</h2><p class="soft">${txt}</p><div class="btns"><button class="danger" data-a="${act}">${yes}</button><button data-a="close">Annuler</button></div>`;
  dlg.showModal();
}

// ---------- Suivi ----------
const head = on => {
  const done = L.cycle(sessions), next = L.nextSession(sessions), [big, small] = progress(done), extra = sessions.length - done.size;
  return `<header class="plain"><h1>Suivi</h1>
  <p><strong>${big}</strong> <span class="soft">${small}${extra > 0 ? ` ${sessions.length} séances gardées en tout.` : ''}</span></p>
  <div class="bar" aria-hidden="true">${L.CYCLE.map(p => `<i class="${done.has(p) ? 'on' : p === next ? 'nx' : ''}"></i>`).join('')}</div>
  <div class="seg"><a href="#suivi" ${on ? '' : 'aria-current="page"'}>Séances</a><a href="#records" ${on ? 'aria-current="page"' : ''}>Records</a></div></header>`;
};
const planned = (p, k) => PROG[p].ex.find(x => x.k === k)?.n || info(k).n;
function suivi() {
  let month = '';
  const recs = {}, rec = k => recs[k] ??= L.occurrences(sessions, k).length > 1 ? L.record(sessions, k) : {};   // une première fois n'est pas un record battu
  const rows = [...sessions].sort(L.byDate).reverse().map((s, n) => {
    const m = dateTxt(s.date, { month: 'long' }), h = m !== month ? `<h2 class="month">${m[0].toUpperCase() + m.slice(1)}</h2>` : '';
    month = m;
    const won = s.ex.filter(e => rec(e.k)?.id === s.id).length;
    return `${h}<details class="log" ${n ? '' : 'open'}><summary>${pic(s.ex[0].k, 'th')}<div><b>${title(s.p)}</b><span class="soft">${when(s, { weekday: 'long', day: 'numeric', month: 'short' })}${won ? `<br><em>${won} record${won > 1 ? 's' : ''}</em>` : ''}</span></div></summary>
      <div>${s.ex.map(e => `<div class="line"><a href="#x-${e.k}">${pic(e.k, 'th')}<b>${esc(planned(s.p, e.k))}</b>${NEXT}</a>${tiles(e.sets, info(e.k).unit, recSet({ id: s.id, sets: e.sets }, rec(e.k)))}${e.note ? `<p class="soft">${esc(e.note)}</p>` : ''}</div>`).join('')}
      <button data-a="go" data-h="h-${s.id}">${s.est ? 'Corriger la date ou les charges' : 'Modifier cette séance'}</button></div></details>`;
  }).join('');
  app.innerHTML = head(0) + (rows || `${CODE_CARD}<section class="sec"><h2>Ou commence maintenant</h2><p class="soft">Ouvre une séance, valide tes séries, puis termine-la : elle apparaîtra ici. Pour une ancienne séance, fais pareil et change la date au moment d'enregistrer.</p></section>`) +
  `<section class="sec"><h2>Rien ne se perd</h2><p class="soft">Tu peux fermer l'appli ou éteindre ton téléphone : tout reste. ${cloud.key ? "La copie en ligne le garde même si tu perds ton téléphone." : "Sans sauvegarde en ligne, supprimer l'appli efface l'historique."}${backup.date ? ` Dernier fichier créé : ${dateTxt(backup.date)}.` : ''}</p></section><div id="cloud">${cloudBox()}</div>
  <section class="sec tight"><div class="btns"><button data-a="export">Garder une copie en fichier</button><button data-a="import">Remettre un fichier</button><button data-a="code">Retrouver mes notes avec mon code</button>${cloud.key ? '<button class="danger" data-a="cloud-off">Arrêter la sauvegarde en ligne</button>' : ''}</div></section>
  ${trash.length ? `<details class="box"><summary>Séances supprimées (${trash.length})</summary><div>${trash.map(s => `<div class="back-up"><span><b>${title(s.p)}</b><br><span class="soft">${when(s)}</span></span><button data-a="restore" data-id="${s.id}">Remettre</button></div>`).join('')}</div></details>` : ''}`;
}
const recTxt = (k, r) => info(k).unit === 'kg' && r.kg ? `${fmt(r.kg)} kg × ${r.reps}` : `${r.reps} ${info(k).unit === 's' ? 's' : 'reps'}`;
const MUSCLES = { Pecs: ['pec'], Dos: ['dos', 'tra', 'lom'], 'Épaules': ['epa', 'dpo'], Bras: ['bic', 'tri', 'avb'], Jambes: ['qua', 'isc', 'fes', 'mol', 'add', 'mfe'], Abdos: ['abd'] };
function recList() {
  const f = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase(), m = MUSCLES[muscle];
  const ks = Object.keys({ ...EX, ...customs() }).filter(k => f(info(k).n + ' ' + info(k).mus).includes(f(filter)) && (!m || m.includes(info(k).p[0]))).map(k => [k, L.record(sessions, k)])
    .sort((a, b) => !a[1] - !b[1] || info(a[0]).n.localeCompare(info(b[0]).n, 'fr'));
  const row = ([k, r]) => `<li><a href="#x-${k}">${pic(k, 'th')}<div><b>${esc(info(k).n)}</b><span class="soft">${r ? `${title(r.p)}, ${when(r)}` : esc(info(k).m)}</span></div>${r ? `<span class="r">${info(k).unit === 'kg' && r.kg ? `<b>${fmt(r.kg)}<small> kg</small></b>${r.reps} reps` : `<b>${r.reps}</b>${info(k).unit === 's' ? 'secondes' : 'reps'}`}</span>` : NEXT}</a></li>`;
  const done = ks.filter(x => x[1]), todo = ks.filter(x => !x[1]), list = a => `<ul class="list">${a.map(row).join('')}</ul>`;
  if (!ks.length) return '<p class="soft">Aucun exercice trouvé.</p>';
  return (done.length ? list(done) : '') + (todo.length ? `<h2>Pas encore faits</h2>${list(todo)}` : '');
}
function records() {
  app.innerHTML = head(1) + (sessions.length ? '' : CODE_CARD) + `<section class="sec"><input class="field" id="q" type="search" placeholder="Exercice ou muscle" aria-label="Chercher un exercice ou un muscle" value="${esc(filter)}">
  <div class="chips">${['', ...Object.keys(MUSCLES)].map(m => `<button data-a="muscle" data-m="${m}" aria-pressed="${m === muscle}">${m || 'Tout'}</button>`).join('')}</div><div id="recs">${recList()}</div></section>`;
}
function exercise(k) {
  const occ = L.occurrences(sessions, k), r = L.record(sessions, k), i = info(k), u = i.unit;
  app.innerHTML = `<header class="solo">${i.pics ? move(k) : ''}<button class="back" data-a="back" aria-label="Retour">${BACK}</button><div class="in"><h1>${esc(i.n)}</h1><p class="soft">${esc(i.m)}</p></div></header>
  ${r ? `<section class="sec"><h2>Ton record</h2><p class="huge">${recTxt(k, r)}</p><p class="soft">${title(r.p)}, ${when(r)}</p></section>
  ${occ.length > 1 ? `<section class="sec"><h2>Ta progression</h2><p class="read" id="read" aria-live="off"></p><svg class="chart" id="chart" role="img" aria-label="Courbe de progression, valeurs dans la liste dessous"></svg></section>` : ''}
  <section class="sec"><h2>Toutes les fois</h2>${[...occ].reverse().map(o => `<div class="line"><p><b>${title(o.p)}</b> <span class="soft">${when(o)}</span></p>${tiles(o.sets, u, recSet(o, r))}${o.note ? `<p class="soft">${esc(o.note)}</p>` : ''}</div>`).join('')}</section>`
  : '<section class="sec"><h2>Pas encore fait</h2><p class="soft">Ton record et ta courbe apparaîtront après ta première séance avec cet exercice.</p></section>'}
  ${i.pics ? `<section class="sec"><h2>Technique</h2><div class="tech">${bodySvg(i.p, i.s)}<div><p class="soft">${esc(i.mus.replaceAll(' · ', ', '))}</p><p>${esc(i.ex)}</p><p>${esc(i.br)}</p></div></div></section>` : ''}`;
  if (occ.length > 1) chart($('#chart'), occ.map(o => { const b = L.bestSet(o.sets); return { d: when(o), v: u === 'kg' && r.kg ? b.kg : b.reps, t: recTxt(k, b), p: title(o.p) }; }));
}
// Courbe : on glisse le doigt dessus pour lire chaque séance
function chart(svg, pts) {
  const W = svg.clientWidth, H = 180, vs = pts.map(p => p.v), lo = Math.min(...vs), hi = Math.max(...vs), px = 14;
  const x = i => px + i * (W - 2 * px) / (pts.length - 1), y = v => hi === lo ? 80 : 140 - (v - lo) / (hi - lo) * 116;
  const line = pts.map((p, i) => `${x(i)},${y(p.v)}`).join(' ');
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
  svg.innerHTML = `<line id="cur" y1="0" y2="156" stroke="#5a5a5e" stroke-width="2"/><polyline points="${line}" fill="none" stroke="#FF7A00" stroke-width="4" stroke-linejoin="round" stroke-linecap="round"/>
  ${pts.map((p, i) => `<circle cx="${x(i)}" cy="${y(p.v)}" r="6" fill="#FF7A00" stroke="#000" stroke-width="3"/>`).join('')}<text x="0" y="176">${pts[0].d}</text><text x="${W}" y="176" text-anchor="end">${pts.at(-1).d}</text>`;
  const pick = i => {
    svg.querySelectorAll('circle').forEach((c, k) => { c.setAttribute('r', k === i ? 9 : 6); c.setAttribute('fill', k === i ? '#fff' : '#FF7A00'); });
    $('#cur').setAttribute('x1', x(i)); $('#cur').setAttribute('x2', x(i));
    $('#read').innerHTML = `<b>${pts[i].t}</b> ${pts[i].p}, ${pts[i].d}`;
  };
  const at = ev => pick(Math.max(0, Math.min(pts.length - 1, Math.round((ev.clientX - svg.getBoundingClientRect().left - px) / (W - 2 * px) * (pts.length - 1)))));
  svg.addEventListener('pointerdown', ev => { svg.setPointerCapture(ev.pointerId); at(ev); });
  svg.addEventListener('pointermove', ev => { if (ev.pointerType === 'mouse' || svg.hasPointerCapture(ev.pointerId)) at(ev); });
  pick(pts.length - 1);
}

// ---------- Guide ----------
function guide() {
  const txt = a => `<div class="txt">${a.map(([t, p]) => `<div><h3>${t}</h3><p>${p}</p></div>`).join('')}</div>`;
  app.innerHTML = `<header class="plain"><h1>Guide</h1></header>
  <section class="warn"><h2>Douleur à l'articulation</h2><p>${SAFETY}</p></section>
  <section class="sec"><h2>Conseils et progression</h2>${txt(TIPS)}</section>
  <section class="sec"><h2>Repères par jour</h2><div class="macros">${MACROS.map(([v, l]) => `<div><b>${v}</b>${l}</div>`).join('')}</div></section>
  <section class="sec"><h2>Alimentation</h2>${txt(FOOD)}</section>
  <section class="sec"><h2>Quoi manger au quotidien</h2><div class="txt">${MEALS.map(([t, l]) => `<div><h3>${t}</h3><ul>${l.map(x => `<li>${x}</li>`).join('')}</ul></div>`).join('')}</div></section>
  <section class="sec"><h2>Perdre du gras</h2>${txt(FAT)}</section>`;
}

// ---------- Minuteur de repos ----------
let rest = null, audio = null;
function startRest(s) {
  try { audio ??= new (window.AudioContext || window.webkitAudioContext)(); audio.resume(); } catch { /* pas de son */ }
  if (rest) clearInterval(rest.h);
  rest = { end: Date.now() + s * 1000, total: s, h: setInterval(paintRest, 250) };
  paintRest();
}
function stopRest() { if (rest) clearInterval(rest.h); rest = null; $('#rest').hidden = true; }
function paintRest() {
  const left = Math.ceil((rest.end - Date.now()) / 1000);
  if (left <= 0) { const late = left < -3; stopRest(); if (!late) beep(); return toast('Repos terminé, série suivante.'); }
  $('#rest').hidden = false;
  $('#rest-time').textContent = `${Math.floor(left / 60)}:${pad(left % 60)}`;
  $('#rest-bar').style.transform = `scaleX(${Math.min(1, left / rest.total)})`;
}
function beep() {
  try {
    for (const t of [0, .25, .5]) {
      const o = audio.createOscillator(), g = audio.createGain();
      o.frequency.value = 880; g.gain.value = .3; o.connect(g).connect(audio.destination);
      o.start(audio.currentTime + t); o.stop(audio.currentTime + t + .15);
    }
  } catch { /* pas de son */ }
}
let lock = null;   // écran allumé pendant la séance
async function awake(on) {
  try {
    if (on && !lock) { lock = await navigator.wakeLock.request('screen'); lock.onrelease = () => { lock = null; }; }
    else if (!on && lock) await lock.release();
  } catch { lock = null; }
}
document.addEventListener('visibilitychange', () => { if (!document.hidden && cur && !cur.edit) awake(true); });

// ---------- Sauvegarde ----------
// Une séance revenue dans l'historique sort de la corbeille
function revive() { trash = trash.filter(s => !sessions.some(x => x.id === s.id)); save('muscu.trash', trash); }
async function exportData() {
  const name = `muscu-sauvegarde-${today()}.json`;
  const f = new File([JSON.stringify({ app: 'muscu', v: 1, sessions }, null, 1)], name, { type: 'application/json' });
  const done = () => { backup = { n: sessions.length, date: today() }; save('muscu.backup', backup); suivi(); toast('Copie de ton historique créée.'); };
  if (navigator.canShare?.({ files: [f] })) {
    try { await navigator.share({ files: [f] }); return done(); } catch (e) { if (e.name === 'AbortError') return; }
  }
  const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(f), download: name });
  a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); done();
}
$('#file').addEventListener('change', async ev => {
  const f = ev.target.files[0]; ev.target.value = '';
  if (!f) return;
  const inc = L.readBackup(await f.text());
  if (!inc) return toast("Ce fichier n'est pas une sauvegarde de l'appli.");
  const m = L.merge(sessions, inc), n = m.length - sessions.length;
  if (!save('muscu.sessions', m)) return;
  sessions = m; revive(); at = null; route();
  toast(n ? `${n} séance${n > 1 ? 's' : ''} ajoutée${n > 1 ? 's' : ''}.` : 'Tout était déjà là.');
});

// ---------- Historique protégé par un code ----------
function askCode() {
  dlg.innerHTML = `<h2>Retrouver mon historique</h2><p class="soft">Tape le code que Claude t'a donné. Tu ne le tapes qu'une seule fois.</p>
    <form id="code-f"><label for="code">Code</label><input class="field code" id="code" autocomplete="off" autocapitalize="none" autocorrect="off" spellcheck="false" maxlength="16">
    <p id="code-e" class="err" role="alert"></p>
    <div class="btns"><button class="go" id="code-go">Afficher mes charges</button><button type="button" data-a="close">Plus tard</button></div></form>`;
  dlg.showModal();
}
async function unlock() {
  const code = $('#code').value.toLowerCase().replace(/[^a-z0-9]/g, ''), b = $('#code-go'), err = t => { $('#code-e').textContent = t; b.disabled = false; b.textContent = 'Afficher mes charges'; };
  if (code.length !== 10) return err('Le code a 10 lettres et chiffres.');
  b.disabled = true; b.textContent = 'Un instant…';
  let box;
  try { box = await (await fetch('historique.json')).json(); } catch { return err('Connecte-toi à internet, puis réessaie.'); }
  const text = await L.decrypt(box, code), inc = text && L.readBackup(text);
  if (!inc) return err('Ce code ne marche pas. Vérifie chaque caractère.');
  const m = L.merge(sessions, inc);
  if (!save('muscu.sessions', m)) return dlg.close();
  sessions = m; revive(); at = null; backup = { ...backup, n: Math.max(backup.n, inc.length) }; save('muscu.backup', backup);
  dlg.close(); route(); toast(`${inc.length} séances retrouvées.`);
}
document.addEventListener('submit', ev => { ev.preventDefault(); if (ev.target.id === 'code-f') unlock(); if (ev.target.id === 'cloud-f') cloudOn(); });

// ---------- Navigation et boutons ----------
let tt;
function toast(t, strong) {
  const el = $('#toast'), box = dlg.open ? dlg : document.body;
  if (el.parentNode !== box) box.append(el);
  el.textContent = t; el.classList.toggle('rec', !!strong); el.classList.add('on'); clearTimeout(tt); tt = setTimeout(() => el.classList.remove('on'), 2800);
}
const calm = () => matchMedia('(prefers-reduced-motion:reduce)').matches;
const go = h => { if (location.hash === '#' + h) route(); else location.hash = h; };
// L'affiche touchée s'agrandit pour devenir l'en-tête de la séance (si le téléphone sait le faire)
let grow = null;
function route() {
  if (!grow || !document.startViewTransition || calm()) { grow = null; return render(); }
  const p = grow; grow = null;
  const name = v => { const e = $(`.poster[data-p="${p}"]`); if (e) e.style.viewTransitionName = v; };
  name('hero');
  document.startViewTransition(() => { render(); name('hero'); }).finished.finally(() => name(''));
}
function render() {
  const h = location.hash.slice(1) || 'home', id = h.slice(2);
  let tab = 'home'; cur = null; eye?.disconnect();
  if (h.startsWith('s-') && PROG[id]) { cur = drafts[id] || blank(id); session(); }
  else if (h.startsWith('h-') && sessions.some(s => s.id === id)) { cur = edit?.id === id ? edit : (edit = toEdit(sessions.find(s => s.id === id))); session(); tab = 'suivi'; }
  else if (h.startsWith('x-') && (EX[id] || customs()[id])) { exercise(id); tab = 'suivi'; }
  else if (h === 'suivi') { suivi(); tab = h; }
  else if (h === 'records') { records(); tab = 'suivi'; }
  else if (h === 'guide') { guide(); tab = h; }
  else home();
  if (!h.startsWith('h-')) edit = null;
  document.body.classList.toggle('work', !!cur);
  if (!cur) stopRest();
  awake(!!cur && !cur.edit);
  document.querySelectorAll('#tabs a').forEach(a => a.hash === '#' + tab ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'));
  scrollTo(0, 0);
}
addEventListener('hashchange', route);

document.addEventListener('click', ev => {
  if (ev.target === dlg) return dlg.close();   // appui à côté de la fenêtre
  const link = ev.target.closest('.poster, .hero .back');
  if (link) grow = at = link.dataset.p || (cur && !cur.edit ? cur.p : null) || at;
  const sb = ev.target.closest('[data-step]'); if (sb && ev.detail === 0) return step(sb);   // clavier
  const b = ev.target.closest('[data-a]'); if (!b) return;
  const i = +b.dataset.i, x = cur?.ex[i];
  ({
    see() { see(b.dataset.p); }, move() { b.classList.toggle('stop'); },
    muscle() { muscle = b.dataset.m; b.parentNode.querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', x === b)); $('#recs').innerHTML = recList(); },
    restore() { const s = trash.find(s => s.id === b.dataset.id); sessions = L.merge(sessions, [s]); save('muscu.sessions', sessions); revive(); at = null; suivi(); toast(`${title(s.p)} est de retour.`); },
    pick() { const j = +b.dataset.j; x.at = active(x) === j && x.at != null ? null : j; redraw(i); },
    tick() { tick(i, +b.dataset.j); },
    add() { const n = x.sets.length - 1; x.sets.push({ kg: shown(i, n, 'kg'), reps: shown(i, n, 'reps'), ok: false }); x.at = null; keep(); redraw(i); },
    del() { x.sets.forEach((s, n) => Object.assign(s, { kg: shown(i, n, 'kg'), reps: shown(i, n, 'reps') })); x.sets.splice(+b.dataset.j, 1); x.at = null; keep(); redraw(i); },
    swap() { swap(i); }, 'swap-yes'() { swapYes(i); },
    to() { slide(i); }, code: askCode, back() { history.length > 1 ? history.back() : go('records'); },
    cloud: askCloud, 'cloud-off'() { ask('Arrêter la sauvegarde en ligne ?', 'Les copies déjà en ligne restent. Les prochaines séances ne seront plus copiées.', 'Arrêter', 'cloud-no'); },
    'cloud-no'() { cloud = {}; save('muscu.nuage', cloud); dlg.close(); suivi(); },
    finish, store, close() { dlg.close(); },
    go() { go(b.dataset.h); },
    drop() { cur.edit ? ask('Supprimer cette séance ?', 'Tu pourras la remettre depuis Suivi, tout en bas.', 'Supprimer', 'drop-yes') : ask('Effacer ta saisie ?', 'Les séries de cette séance en cours seront perdues. Ton historique ne change pas.', 'Effacer', 'drop-yes'); },
    'drop-yes'() {
      dlg.close(); stopRest();
      if (cur.edit) { trash = L.merge(trash, sessions.filter(s => s.id === cur.id)); save('muscu.trash', trash); sessions = sessions.filter(s => s.id !== cur.id); save('muscu.sessions', sessions); at = null; go('suivi'); }
      else { delete drafts[cur.p]; save('muscu.drafts', drafts); at = null; go('home'); }
    },
    export: exportData, import() { $('#file').click(); },
    'rest-less'() { rest.end -= 15000; paintRest(); },
    'rest-more'() { rest.end += 15000; rest.total = Math.max(rest.total, (rest.end - Date.now()) / 1000); paintRest(); },
    'rest-stop': stopRest,
  })[b.dataset.a]?.();
});
document.addEventListener('input', ev => {
  const el = ev.target, { i, j, f } = el.dataset;
  if (el.id === 'q') { filter = el.value; $('#recs').innerHTML = recList(); return; }
  if (!f || !cur) return;
  if (f === 'note') { cur.ex[i].note = el.value; return keep(); }
  cur.ex[i].sets[j][f] = el.value; el.closest('.step').classList.remove('bad'); changed(+i, +j);
});
document.addEventListener('focusin', ev => { if (ev.target.matches('.step input')) ev.target.select(); });
document.addEventListener('keydown', ev => { if (ev.key === 'Enter' && ev.target.matches('.step input')) ev.target.blur(); });

render(); recover(); navigator.storage?.persist?.();
// Nouvelle version publiée : l'appli se recharge seule, jamais pendant une séance
if ('serviceWorker' in navigator) {
  let old = !!navigator.serviceWorker.controller, fresh = false;
  const reload = () => { if (fresh && !cur && !dlg.open) location.reload(); };
  navigator.serviceWorker.addEventListener('controllerchange', () => { fresh = old; old = true; reload(); });
  addEventListener('hashchange', reload);
  navigator.serviceWorker.register('sw.js').then(r => document.addEventListener('visibilitychange', () => { if (!document.hidden) r.update().catch(() => {}); })).catch(() => {});
}
