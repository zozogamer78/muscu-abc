import test from 'node:test';
import assert from 'node:assert/strict';
import { sync, join, validKey } from '../nuage.js';
const S = (id, date, kg = 80) => ({ id, p: 'A-push', date, ex: [{ k: 'chest_press', note: 'Réglé à é ≈', sets: [{ kg, reps: 10 }] }] });
// Faux GitHub en mémoire
function hub(start, o = {}) {
  const h = { text: JSON.stringify(start), v: 1, puts: 0, last: null };
  const res = (status, body, hd = {}) => ({ status, ok: status < 300, headers: { get: k => hd[k] ?? null }, json: async () => body, text: async () => body });
  h.http = async (url, q) => {
    if (o.off) throw new TypeError('réseau');
    if (o.status) return res(o.status, {});
    if (q.method === 'PUT') {
      const b = JSON.parse(q.body);
      if (o.race) { o.race(h); o.race = null; }
      if (b.sha !== 'v' + h.v) return res(409, {});
      if (o.readOnly) return res(403, {});
      h.text = Buffer.from(b.content, 'base64').toString('utf8'); h.v++; h.puts++; return res(200, {});
    }
    if (q.headers.Accept.includes('raw')) return res(200, h.text);
    return res(200, o.big ? { sha: 'v' + h.v, encoding: 'none', content: '' } : { sha: 'v' + h.v, encoding: 'base64', content: Buffer.from(h.text).toString('base64').replace(/(.{60})/g, '$1\n') });
  };
  h.ids = () => JSON.parse(h.text).sessions.map(s => s.id);
  return h;
}
const file = (sessions, trash) => ({ app: 'muscu', v: 1, sessions, ...(trash && { trash }) });
const a = S('a', '2026-12-01'), b = S('b', '2026-12-02'), c = S('c', '2026-12-03');
const kind = k => e => e.kind === k;

test('une nouvelle séance part en ligne, accents compris', async () => {
  const h = hub(file([a])); await sync('k', { sessions: [a, b], trash: [] }, h);
  assert.deepEqual(h.ids(), ['a', 'b']); assert.equal(JSON.parse(h.text).sessions[1].ex[0].note, 'Réglé à é ≈');
});
test('un téléphone vide récupère tout et n\'écrase rien', async () => {
  const h = hub(file([a, b])), r = await sync('k', { sessions: [], trash: [] }, h);
  assert.equal(r.sessions.length, 2); assert.deepEqual(h.ids(), ['a', 'b']); assert.equal(h.puts, 0);
});
test('rien de neuf : rien d\'écrit, sauf pour vérifier la clé', async () => {
  const h = hub(file([a])); await sync('k', { sessions: [a], trash: [] }, h); assert.equal(h.puts, 0);
  await sync('k', { sessions: [a], trash: [] }, { ...h, force: true }); assert.equal(h.puts, 1);
});
test('séance corrigée, supprimée, puis remise', async () => {
  const h = hub(file([a, b]));
  await sync('k', { sessions: [S('a', '2026-12-01', 90)], trash: [b] }, h);
  assert.deepEqual(h.ids(), ['a']); assert.equal(JSON.parse(h.text).sessions[0].ex[0].sets[0].kg, 90); assert.equal(JSON.parse(h.text).trash[0].id, 'b');
  await sync('k', { sessions: [a, b], trash: [] }, h); assert.deepEqual(h.ids(), ['a', 'b']); assert.equal(JSON.parse(h.text).trash.length, 0);
});
test('copie changée pendant l\'envoi : on recommence sans rien perdre', async () => {
  const h = hub(file([a]), { race: h => { h.text = JSON.stringify(file([a, c])); h.v++; } });
  await sync('k', { sessions: [a, b], trash: [] }, h); assert.deepEqual(h.ids(), ['a', 'b', 'c']);
});
test('gros fichier (plus de 1 Mo)', async () => {
  const h = hub(file([a]), { big: true }), r = await sync('k', { sessions: [b], trash: [] }, h); assert.equal(r.sessions.length, 2);
});
test('pannes : bonne explication et copie intacte', async () => {
  const me = { sessions: [b], trash: [] };
  await assert.rejects(sync('k', me, hub(file([a]), { off: true })), kind('reseau'));
  await assert.rejects(sync('k', me, hub(file([a]), { status: 401 })), kind('cle'));
  await assert.rejects(sync('k', me, hub(file([a]), { status: 404 })), kind('acces'));
  await assert.rejects(sync('k', me, hub(file([a]), { status: 503 })), kind('github'));
  await assert.rejects(sync('k', me, hub(file([a]), { readOnly: true })), kind('acces'));
  const h = hub({ n: 1 }); await assert.rejects(sync('k', me, h), kind('fichier')); assert.equal(h.puts, 0);
});
test('seulement les clés limitées', () => {
  assert.ok(validKey('github_pat_' + 'A1b2_'.repeat(8))); assert.ok(!validKey('ghp_' + 'a'.repeat(36))); assert.ok(!validKey(''));
});
