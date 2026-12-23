// Sauvegarde en ligne : un fichier dans un dépôt GitHub privé, dont GitHub garde toutes les versions.
// On lit la copie en ligne, on fusionne, puis on écrit : rien n'est jamais écrasé.
import { readBackup, merge } from './logic.js';

export const REPO = 'zozogamer78/muscu-sauvegarde';
const FILE = `https://api.github.com/repos/${REPO}/contents/historique.json`;
export const KEY_PAGE = 'https://github.com/settings/personal-access-tokens/new?' + new URLSearchParams({
  name: 'Appli muscu', description: 'Sauvegarde automatique de mes séances', target_name: REPO.split('/')[0], expires_in: 'none', contents: 'write' });
export const validKey = k => /^github_pat_\w{20,}$/.test(k);   // seulement les clés limitées à un dossier

const fail = kind => Object.assign(new Error(kind), { kind });
async function call(http, key, opt = {}) {
  let r;
  try {
    r = await http(FILE, { cache: 'no-store', ...opt, headers: { Authorization: `Bearer ${key}`, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28', ...opt.headers } });
  } catch { throw fail('reseau'); }
  if (r.status === 401) throw fail('cle');
  if (r.status === 404 || (r.status === 403 && r.headers.get('x-ratelimit-remaining') !== '0')) throw fail('acces');
  if (!r.ok && r.status !== 409 && r.status !== 422) throw fail('github');
  return r;
}
const toB64 = s => { let b = ''; for (const c of new TextEncoder().encode(s)) b += String.fromCharCode(c); return btoa(b); };
const fromB64 = s => new TextDecoder().decode(Uint8Array.from(atob(s.replace(/\s/g, '')), c => c.charCodeAt(0)));

// Réunit deux historiques. À séance identique, `a` (le téléphone) gagne ; une séance supprimée reste dans la corbeille.
export function join(a, b) {
  const known = new Set(a.sessions.map(s => s.id));
  const trash = merge(a.trash, b.trash).filter(s => !known.has(s.id)), dead = new Set(trash.map(s => s.id));
  return { sessions: merge(a.sessions, b.sessions.filter(s => !dead.has(s.id))), trash };
}

export async function sync(key, mine, { force = false, http = fetch } = {}) {
  for (let n = 0; n < 4; n++) {
    const got = await (await call(http, key)).json();
    const text = got.encoding === 'base64' ? fromB64(got.content) : await (await call(http, key, { headers: { Accept: 'application/vnd.github.raw+json' } })).text();
    const sessions = readBackup(text), trash = readBackup(text, 'trash');
    if (!sessions || !trash) throw fail('fichier');   // copie illisible : on n'y touche pas
    const all = join(mine, { sessions, trash });
    if (!force && JSON.stringify([all.sessions, all.trash]) === JSON.stringify([sessions, trash])) return all;
    const r = await call(http, key, { method: 'PUT', body: JSON.stringify({
      message: `${all.sessions.length} séances`, sha: got.sha, content: toB64(JSON.stringify({ app: 'muscu', v: 1, ...all })) }) });
    if (r.ok) return all;   // sinon la copie a changé entre-temps : on relit et on recommence
  }
  throw fail('github');
}
