import { LIB, PROG, INFO, SHAPES, BASE } from './data.js';
import * as L from './logic.js';
import { TIPS, SAFETY, MACROS, FOOD, MEALS, FAT } from './guide.js';

const ico = d => `<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;
const BACK = ico('M15 5l-7 7 7 7'), NEXT = ico('M9 5l7 7-7 7');
const $ = s => document.querySelector(s);
const app = $('#app'), dlg = $('#dlg');
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const { fmt } = L;

// ---------- Mémoire du téléphone ----------
const load = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
function save(k, v) {
  try { localStorage.setItem(k, JSON.stringify(v)); return true; }
  catch { toast("Impossible d'enregistrer : la mémoire du téléphone est pleine ou bloquée."); return false; }
}
let sessions = load('muscu.sessions', []);
let drafts = load('muscu.drafts', {});     // séances en cours, une par séance du programme
let backup = load('muscu.backup', { n: 0 });
let week = null, edit = null, cur = null, filter = '';

// ---------- Textes ----------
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

const CODE_CARD = `<button class="alert o" data-a="code">Retrouver mon historique<span>Tape ton code une seule fois : toutes tes charges et tes records s'affichent.</span></button>`;

// ---------- Accueil ----------
function home() {
  const next = L.nextSession(sessions);
  week ??= PROG[next].w;
  const row = p => {
    const l = L.lastDone(sessions, p);
    const r = drafts[p] ? 'En cours' : l ? when(l) : '';
    return `<li><a href="#s-${p}" class="${p === next ? 'next' : ''}">${sessionBody(p, false, 'mini')}<div><b>${NAME[PROG[p].d]}</b><div class="soft">${PROG[p].day}<br>${groupe(p)}</div></div><span class="r ${drafts[p] ? '' : 'soft'}">${r}</span></a></li>`;
  };
  const doing = Object.values(drafts).map(d => `<a class="alert o" href="#s-${d.p}">Reprendre ${title(d.p)}<span>Commencée le ${dateTxt(d.date)}, pas encore terminée</span></a>`).join('');
  const old = sessions.length - backup.n;
  app.innerHTML = `
  <header class="top"><div class="row"><div><h1>${title(next)}</h1><p>Ta prochaine séance<br>${groupe(next)}</p></div>${sessionBody(next)}</div>
    <a class="go" href="#s-${next}">Ouvrir la séance</a></header>
  ${sessions.length ? '' : CODE_CARD}
  ${doing}
  <section class="sec"><h2>Choisir ma séance</h2>
    <div class="weeks">${['A', 'B', 'C'].map(w => `<button data-a="week" data-w="${w}" aria-pressed="${w === week}" aria-label="Semaine ${w}">${w}</button>`).join('')}</div>
    <ul class="list">${L.CYCLE.filter(p => PROG[p].w === week).map(row).join('')}${row('abdos')}</ul></section>
  ${old >= 5 ? `<a class="alert" href="#suivi">Pense à sauvegarder<span>${old} séances ne sont pas encore dans ta sauvegarde. C'est dans Suivi, tout en bas.</span></a>` : ''}`;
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
// Valeurs proposées en gris
function hint(i, j) {
  const l = past(i), before = j ? L.parseNum(cur.ex[i].sets[j - 1].kg) : null;
  const o = l && (l.sets[j] || l.sets.at(-1));
  const kg = before === null && j ? L.parseNum(hint(i, j - 1).kg) : L.hintKg(l, before, j);
  const up = before === null && j ? L.hintKg(l, kg, j) : kg;
  return { kg: up === null ? '' : fmt(up), reps: o ? String(o.reps) : '' };
}
function exCard(i) {
  const e = plan(i), x = cur.ex[i], u = unit(i), lib = info(e.k), l = past(i), r = L.record(sessions, e.k, cur.id);
  const kg = u === 'kg';
  const rec = r && (kg && r.kg ? `${fmt(r.kg)} kg × ${r.reps}` : `${r.reps} ${u === 's' ? 's' : 'reps'}`);
  const rows = x.sets.map((s, j) => {
    const h = hint(i, j), f = (n, lab) => `<input inputmode="decimal" enterkeyhint="done" autocomplete="off" maxlength="6" id="${n}-${i}-${j}" data-i="${i}" data-j="${j}" data-f="${n}" value="${esc(s[n])}" placeholder="${esc(h[n])}" class="${s.ok ? 'done' : ''}" aria-label="Série ${j + 1}, ${lab}">`;
    return `<span class="n">${j + 1}</span>${kg ? f('kg', kgLabel(e.k)) : ''}${f('reps', u === 's' ? 'secondes' : 'répétitions')}<button class="tick" data-a="tick" data-i="${i}" data-j="${j}" aria-pressed="${s.ok}" aria-label="Valider la série ${j + 1}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l5 5L19 7"/></svg></button>`;
  }).join('');
  return `<article class="ex" id="ex-${i}">
    ${lib.pics ? `<div class="pics"><img src="img/${e.k}-0.webp" alt="Position de départ" width="480" height="320"><img src="img/${e.k}-1.webp" alt="Position finale" width="480" height="320"></div>` : ''}
    <h2>${esc(e.n)}</h2>${e.old ? `<p class="soft">À la place de : ${esc(e.old)}</p>` : ''}
    <div class="goal"><span>${e.goal ? esc(e.goal) : `${e.s} séries de ${esc(e.r)}`}</span><span>Repos ${e.rest} s</span></div>
    <dl class="past">${l ? `<dt>Dernière fois</dt><dd>${L.setsText(l.sets, u)} <small>${title(l.p)}, ${when(l)}</small></dd><dt>Record</dt><dd>${rec} <small>${when(r)}</small></dd>${kg && L.shouldIncrease(l, e.r) ? '<dt>Conseil</dt><dd class="up">Séries au maximum : ajoute 1 à 2,5 kg</dd>' : ''}${l.note ? `<dt>Ta note</dt><dd>${esc(l.note)}</dd>` : ''}` : `<dt>${kg ? 'Première fois : note ta charge de départ.' : 'Première fois.'}</dt>`}</dl>
    ${lib.pics ? `<details><summary>Technique et muscles</summary><div>${bodySvg(lib.p, lib.s)}<p class="soft">${esc(lib.m)}<br>${esc(lib.mus.replaceAll(' · ', ', '))}</p><p>${esc(lib.ex)}</p><p class="br">${esc(lib.br)}</p></div></details>` : ''}
    <div class="sets ${kg ? '' : 'nokg'}"><span></span>${kg ? `<span class="h">${kgLabel(e.k)}</span>` : ''}<span class="h">${u === 's' ? 'secondes' : 'reps'}</span><span class="h">fait</span>${rows}</div>
    <div class="acts"><button data-a="add" data-i="${i}">Ajouter une série</button><button data-a="del" data-i="${i}" ${x.sets.length > 1 ? '' : 'disabled'}>Enlever une série</button></div>
    <details><summary>Options</summary><div class="opts">${l ? `<a href="#x-${e.k}">Voir ma progression ${NEXT}</a>` : ''}${x.note || x.open ? '' : `<button data-a="note" data-i="${i}">Écrire une note</button>`}${cur.p === 'abdos' ? '' : `<button data-a="swap" data-i="${i}">Remplacer l'exercice</button>`}</div></details>
    ${x.note || x.open ? `<textarea id="note-${i}" data-i="${i}" data-f="note" rows="1" maxlength="300" placeholder="Réglage du siège, sensation…" aria-label="Note">${esc(x.note)}</textarea>` : ''}
  </article>`;
}
function redraw(i) { $(`#ex-${i}`).outerHTML = exCard(i); $('#jump').innerHTML = jump(); }
// Barre des exercices : vert = fini, contour = commencé. Un appui y descend.
const left = x => x.sets.filter(s => !s.ok).length;
const jump = () => cur.ex.map((x, i) => {
  const n = x.sets.length - left(x);
  return `<button data-a="to" data-i="${i}" class="${!left(x) ? 'full' : n ? 'some' : ''}" aria-label="${esc(plan(i).n)}, ${n} séries faites sur ${x.sets.length}">${i + 1}</button>`;
}).join('');
const slide = i => $(`#ex-${i}`)?.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion:reduce)').matches ? 'auto' : 'smooth' });
function session() {
  const p = cur.p, inf = INFO[PROG[p].d];
  const intro = p === 'abdos'
    ? '<p>3 à 4 tours du circuit. Repos : 30 à 45 secondes entre les exercices, 1 à 2 minutes entre les tours.</p><p>Une ligne = un tour. Pour un 4e tour, ajoute une série.</p>'
    : `<p>${esc(inf.warm)}</p><p class="soft">${esc(inf.hydra)}</p>`;
  app.innerHTML = `<header class="top small"><a class="back" href="${cur.edit ? '#suivi' : '#home'}">${BACK}Retour</a><div class="row"><div><h1>${title(p)}</h1><p>${cur.edit ? 'Séance du ' + when(cur) : groupe(p)}</p></div>${sessionBody(p)}</div></header>
  <div id="jump" role="group" aria-label="Aller à un exercice">${jump()}</div>
  <details><summary>${p === 'abdos' ? 'Comment faire le circuit' : 'Échauffement, 5 à 10 min'}</summary><div>${intro}</div></details>
  ${cur.ex.map((_, i) => exCard(i)).join('')}
  <section class="sec"><button class="go" data-a="finish">${cur.edit ? 'Enregistrer les changements' : 'Terminer la séance'}</button>
  ${PROG[p].d === 'legs' && !cur.edit ? '<div class="btns"><button data-a="go" data-h="s-abdos">Faire le circuit abdos ensuite</button></div>' : ''}
  <div class="btns"><button class="danger" data-a="drop">${cur.edit ? 'Supprimer cette séance' : 'Effacer ce que j\'ai saisi'}</button></div></section>`;
}
function tick(i, j) {
  const s = cur.ex[i].sets[j], h = hint(i, j), kg = unit(i) === 'kg';
  if (s.ok) { s.ok = false; keep(); return redraw(i); }
  const read = f => L.parseNum(String(s[f]).trim() === '' ? h[f] : s[f]);
  const vk = kg ? read('kg') : 0, vr = read('reps');
  const bad = kg && vk === null ? 'kg' : !vr || !Number.isInteger(vr) ? 'reps' : null;
  if (bad) {
    const el = $(`#${bad}-${i}-${j}`); el.classList.add('bad'); el.focus();
    return toast(bad === 'kg' ? 'Indique la charge en kg (0 si tu fais sans poids).' : 'Indique un nombre entier supérieur à 0.');
  }
  // comparé à tout l'historique et aux séries déjà validées aujourd'hui
  const done = cur.ex[i].sets.filter(x => x.ok).map(x => ({ kg: L.parseNum(x.kg) || 0, reps: L.parseNum(x.reps) }));
  const old = L.record(sessions, plan(i).k, cur.id);
  Object.assign(s, { kg: kg ? fmt(vk) : '0', reps: String(vr), ok: true });
  keep(); redraw(i);
  if (old && L.beats({ kg: vk, reps: vr }, L.bestSet([old, ...done]))) toast(`Nouveau record : ${kg && vk ? fmt(vk) + ' kg × ' : ''}${vr}${unit(i) === 's' ? ' s' : ''} !`);
  if (cur.edit) return;
  startRest(plan(i).rest);
  if (!left(cur.ex[i])) {   // exercice fini : on descend au prochain qui ne l'est pas
    const n = cur.ex.findIndex((x, k) => k > i && left(x)), p = cur.p;
    if (n > 0) setTimeout(() => { if (cur?.p === p && !document.activeElement?.matches('input,textarea')) slide(n); }, 700);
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
    return !cur.edit && old && L.beats(b, old) ? [`<li><b>${esc(info(e.k).n)}</b><span class="r">${recTxt(e.k, b)}</span></li>`] : [];
  });
  dlg.innerHTML = `<h2>${title(cur.p)}</h2><p class="soft">${n} séries validées sur ${all}.${n < all ? ' Les autres ne seront pas enregistrées.' : ''}</p>${recs.length ? `<h3>${recs.length > 1 ? recs.length + ' records battus' : 'Record battu'}</h3><ul class="won">${recs.join('')}</ul>` : ''}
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
  week = null; edit = null; cur = null; stopRest(); dlg.close();
  navigator.storage?.persist?.();
  go('suivi'); toast('Séance enregistrée.');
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
  dlg.close(); keep(); redraw(i);
}
function ask(t, txt, yes, act) {
  dlg.innerHTML = `<h2>${t}</h2><p class="soft">${txt}</p><div class="btns"><button class="danger" data-a="${act}">${yes}</button><button data-a="close">Annuler</button></div>`;
  dlg.showModal();
}

// ---------- Suivi ----------
const head = on => `<header class="top small"><h1>Suivi</h1><p>${sessions.length ? `${sessions.length} séance${sessions.length > 1 ? 's' : ''} enregistrée${sessions.length > 1 ? 's' : ''}` : 'Pas encore de séance'}</p><div class="seg"><a href="#suivi" ${on ? '' : 'aria-current="page"'}>Séances</a><a href="#records" ${on ? 'aria-current="page"' : ''}>Records</a></div></header>`;
function suivi() {
  let month = '';
  const rows = [...sessions].sort(L.byDate).reverse().map(s => {
    const m = dateTxt(s.date, { month: 'long' }), h = m !== month ? `<section class="sec"><h2>${m[0].toUpperCase() + m.slice(1)}</h2></section>` : '';
    month = m;
    return `${h}<details><summary>${title(s.p)}, ${when(s, { weekday: 'short', day: 'numeric', month: 'short' })}</summary><div>${s.ex.map(e => `<p><b>${esc(PROG[s.p].ex.find(x => x.k === e.k)?.n || info(e.k).n)}</b><br>${L.setsText(e.sets, info(e.k).unit)}${e.note ? `<br><span class="soft">${esc(e.note)}</span>` : ''}</p>`).join('')}<button data-a="go" data-h="h-${s.id}">Modifier ou supprimer</button></div></details>`;
  }).join('');
  app.innerHTML = head(0) + (sessions.some(s => s.est) ? '<section class="sec"><p class="soft">Le signe ≈ veut dire que la date est estimée. Ouvre la séance pour la corriger.</p></section>' : '') + (rows || `${CODE_CARD}<section class="sec"><h2>Ou commence maintenant</h2><p class="soft">Ouvre une séance, valide tes séries, puis termine-la : elle apparaîtra ici. Pour une ancienne séance, fais pareil et change la date au moment d'enregistrer.</p></section>`) +
  `<section class="sec"><h2>Sauvegarde</h2><p class="soft">Ton historique est uniquement dans ce téléphone. Enregistre une copie de temps en temps dans Fichiers ou Google Drive.${backup.date ? ` Dernière copie : ${dateTxt(backup.date)}.` : ''}</p>
  <div class="btns"><button data-a="export">Sauvegarder mon historique</button><button data-a="import">Importer une sauvegarde</button><button data-a="code">Retrouver mes notes avec mon code</button></div></section>`;
}
const recTxt = (k, r) => info(k).unit === 'kg' && r.kg ? `${fmt(r.kg)} kg × ${r.reps}` : `${r.reps} ${info(k).unit === 's' ? 's' : 'reps'}`;
function recList() {
  const f = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const ks = Object.keys({ ...EX, ...customs() }).filter(k => f(info(k).n).includes(f(filter))).map(k => [k, L.record(sessions, k)])
    .sort((a, b) => !a[1] - !b[1] || info(a[0]).n.localeCompare(info(b[0]).n, 'fr'));
  const row = ([k, r]) => `<li><a href="#x-${k}"><div><b>${esc(info(k).n)}</b><div class="soft">${esc(info(k).m)}</div></div><span class="r ${r ? '' : 'soft'}">${r ? recTxt(k, r) : ''}${NEXT}</span></a></li>`;
  const done = ks.filter(x => x[1]), todo = ks.filter(x => !x[1]), list = a => `<ul class="list">${a.map(row).join('')}</ul>`;
  if (!ks.length) return '<p class="soft">Aucun exercice à ce nom.</p>';
  return (done.length ? list(done) : '') + (todo.length ? `<h2>Pas encore faits</h2>${list(todo)}` : '');
}
function records() {
  app.innerHTML = head(1) + (sessions.length ? '' : CODE_CARD) + `<section class="sec"><input class="field" id="q" type="search" placeholder="Chercher un exercice" aria-label="Chercher un exercice" value="${esc(filter)}"><div id="recs">${recList()}</div></section>`;
}
function exercise(k) {
  const occ = L.occurrences(sessions, k), r = L.record(sessions, k), u = info(k).unit;
  app.innerHTML = `<header class="top small"><button class="back" data-a="back">${BACK}Retour</button><h1>${esc(info(k).n)}</h1></header>
  ${r ? `<section class="sec"><h2>Record</h2><p class="big">${recTxt(k, r)}</p><p class="soft">${title(r.p)}, ${when(r)}</p></section>
  ${occ.length > 1 ? `<section class="sec"><h2>${u === 'kg' ? 'Charge la plus lourde par séance' : 'Meilleure série par séance'}</h2><svg class="chart" id="chart" role="img" aria-label="Courbe de progression, valeurs dans la liste dessous"></svg></section>` : ''}
  <section class="sec"><h2>Toutes les fois</h2>${[...occ].reverse().map(o => `<div class="log"><h3>${L.setsText(o.sets, u)}</h3><p class="soft">${title(o.p)}, ${when(o)}${o.note ? '<br>' + esc(o.note) : ''}</p></div>`).join('')}</section>`
  : '<section class="sec"><h2>Pas encore fait</h2><p class="soft">Ton record et ta courbe apparaîtront après ta première séance avec cet exercice.</p></section>'}`;
  if (occ.length > 1) chart($('#chart'), occ.map(o => { const b = L.bestSet(o.sets); return { d: when(o), v: u === 'kg' && r.kg ? b.kg : b.reps }; }), u === 'kg' && r.kg ? ' kg' : u === 's' ? ' s' : '');
}
function chart(svg, pts, u) {
  const W = svg.clientWidth, H = 210, vs = pts.map(p => p.v), lo = Math.min(...vs), hi = Math.max(...vs), px = 28;
  const x = i => px + i * (W - 2 * px) / (pts.length - 1), y = v => hi === lo ? 100 : 160 - (v - lo) / (hi - lo) * 120;
  const lab = new Set([0, vs.indexOf(hi), pts.length - 1]);
  const free = [...lab].filter(i => i === vs.indexOf(hi) || Math.abs(x(i) - x(vs.indexOf(hi))) > 64);
  const at = i => i === 0 ? 'start' : i === pts.length - 1 ? 'end' : 'middle';
  const ax = i => i === 0 ? 4 : i === pts.length - 1 ? W - 4 : x(i);
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
  svg.innerHTML = `<line x1="0" x2="${W}" y1="178" y2="178" stroke="#3a3a3c"/><polyline points="${pts.map((p, i) => `${x(i)},${y(p.v)}`).join(' ')}" fill="none" stroke="#FF7A00" stroke-width="3" stroke-linejoin="round"/>
  ${pts.map((p, i) => `<circle cx="${x(i)}" cy="${y(p.v)}" r="5" fill="#FF7A00" stroke="#000" stroke-width="2"/>`).join('')}
  ${free.map(i => `<text class="v" x="${ax(i)}" y="${y(vs[i]) - 14}" text-anchor="${at(i)}">${fmt(vs[i])}${u}</text>`).join('')}
  <text x="4" y="200">${pts[0].d}</text><text x="${W - 4}" y="200" text-anchor="end">${pts.at(-1).d}</text>`;
}

// ---------- Guide ----------
function guide() {
  const txt = a => `<div class="txt">${a.map(([t, p]) => `<div><h3>${t}</h3><p>${p}</p></div>`).join('')}</div>`;
  app.innerHTML = `<header class="top small"><h1>Guide</h1></header>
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
  sessions = m; week = null; route();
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
  sessions = m; week = null; backup = { ...backup, n: Math.max(backup.n, inc.length) }; save('muscu.backup', backup);
  navigator.storage?.persist?.();
  dlg.close(); route(); toast(`${inc.length} séances retrouvées.`);
}
document.addEventListener('submit', ev => { ev.preventDefault(); if (ev.target.id === 'code-f') unlock(); });

// ---------- Navigation et boutons ----------
let tt;
function toast(t) {
  const el = $('#toast'), box = dlg.open ? dlg : document.body;
  if (el.parentNode !== box) box.append(el);
  el.textContent = t; el.classList.add('on'); clearTimeout(tt); tt = setTimeout(() => el.classList.remove('on'), 2800);
}
const go = h => { if (location.hash === '#' + h) route(); else location.hash = h; };
function route() {
  const h = location.hash.slice(1) || 'home', id = h.slice(2);
  let tab = 'home'; cur = null;
  if (h.startsWith('s-') && PROG[id]) { cur = drafts[id] || blank(id); session(); }
  else if (h.startsWith('h-') && sessions.some(s => s.id === id)) { cur = edit?.id === id ? edit : (edit = toEdit(sessions.find(s => s.id === id))); session(); tab = 'suivi'; }
  else if (h.startsWith('x-') && (EX[id] || customs()[id])) { exercise(id); tab = 'suivi'; }
  else if (h === 'suivi') { suivi(); tab = h; }
  else if (h === 'records') { records(); tab = 'suivi'; }
  else if (h === 'guide') { guide(); tab = h; }
  else home();
  if (!h.startsWith('h-')) edit = null;
  if (!cur) stopRest();
  awake(!!cur && !cur.edit);
  document.querySelectorAll('#tabs a').forEach(a => a.hash === '#' + tab ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'));
  scrollTo(0, 0);
}
addEventListener('hashchange', route);

document.addEventListener('click', ev => {
  const b = ev.target.closest('[data-a]'); if (!b) return;
  const i = +b.dataset.i, x = cur?.ex[i];
  ({
    week() { week = b.dataset.w; const y = scrollY; home(); scrollTo(0, y); },
    tick() { tick(i, +b.dataset.j); },
    add() { x.sets.push({ kg: '', reps: '', ok: false }); keep(); redraw(i); },
    del() { x.sets.pop(); keep(); redraw(i); },
    note() { x.open = true; redraw(i); $(`#note-${i}`).focus(); },
    swap() { swap(i); }, 'swap-yes'() { swapYes(i); },
    to() { slide(i); }, code: askCode, back() { history.length > 1 ? history.back() : go('records'); },
    finish, store, close() { dlg.close(); },
    go() { go(b.dataset.h); },
    drop() { cur.edit ? ask('Supprimer cette séance ?', 'Elle disparaît de ton historique et de tes records.', 'Supprimer', 'drop-yes') : ask('Effacer ta saisie ?', 'Les séries de cette séance en cours seront perdues. Ton historique ne change pas.', 'Effacer', 'drop-yes'); },
    'drop-yes'() {
      dlg.close(); stopRest();
      if (cur.edit) { sessions = sessions.filter(s => s.id !== cur.id); save('muscu.sessions', sessions); week = null; go('suivi'); }
      else { delete drafts[cur.p]; save('muscu.drafts', drafts); go('home'); }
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
  const s = cur.ex[i].sets[j];
  s[f] = el.value; el.classList.remove('bad');
  if (s.ok) { s.ok = false; el.closest('.sets').querySelector(`.tick[data-j="${j}"]`).setAttribute('aria-pressed', 'false'); }
  keep();
  if (f === 'kg') cur.ex[i].sets.forEach((_, n) => { $(`#kg-${i}-${n}`).placeholder = hint(+i, n).kg; });
});
document.addEventListener('focusin', ev => { if (ev.target.matches('.sets input')) ev.target.select(); });
document.addEventListener('keydown', ev => { if (ev.key === 'Enter' && ev.target.matches('.sets input')) ev.target.blur(); });

route();
// Nouvelle version publiée : l'appli se recharge seule, jamais pendant une séance
if ('serviceWorker' in navigator) {
  let old = !!navigator.serviceWorker.controller, fresh = false;
  const reload = () => { if (fresh && !cur && !dlg.open) location.reload(); };
  navigator.serviceWorker.addEventListener('controllerchange', () => { fresh = old; old = true; reload(); });
  addEventListener('hashchange', reload);
  navigator.serviceWorker.register('sw.js').then(r => document.addEventListener('visibilitychange', () => { if (!document.hidden) r.update().catch(() => {}); })).catch(() => {});
}
