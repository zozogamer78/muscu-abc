"""Fabrique data.js, les photos et les icones a partir du PDF et du script qui l'a cree.
Usage : python build_data.py script_du_pdf.py programme.pdf dossier_appli"""
import sys, re, io, json, pdfplumber
from PIL import Image, ImageDraw
src, pdf, out = sys.argv[1:4]
t = open(src, encoding='utf8').read()
ns = {'re': re}
exec(t[t.index('SHAPES = ['):t.index('def body_svg')], ns)
exec(t[t.index('L = {}'):t.index('css = """')], ns)
exec(re.search(r'^circuit = \[.*?^\]', t, re.S | re.M).group(), ns)
L = ns['L']
prog, order = {}, []
for (sem, jours), w in zip(ns['programme'].items(), 'ABC'):
    for jour, (typ, exos) in jours.items():
        prog[w + '-' + typ.lower()] = dict(w=w, d=typ.lower(), day=jour.split(' · ')[0].capitalize(), ex=[
            dict(k=k, n=n, s=s, r=r, rest=int(ns['rest_for'](L[k]['c'], r, s).split()[0])) for k, n, s, r in exos])
        order.append((5 + len(order), [e[0] for e in exos]))
abd = []
for k, n, obj in ns['circuit']:
    r = re.match(r'[\d–]+', obj).group()
    abd.append(dict(k=k, n=n, s=3, r=r, goal=obj, unit='s' if 'seconde' in obj else 'r', rest=45))
prog['abdos'] = dict(w='', d='abdos', day='Mercredi et dimanche', ex=abd)
order.append((20, [e['k'] for e in abd]))
done, warn = {}, []
with pdfplumber.open(pdf) as d:
    for page, keys in order:
        ims = sorted(d.pages[page - 1].images, key=lambda i: (round(i['top'] / 20), i['x0']))
        assert len(ims) == 2 * len(keys), (page, len(ims), keys)
        for n, k in enumerate(keys):
            pair = ims[2 * n:2 * n + 2]
            assert abs(pair[0]['top'] - pair[1]['top']) < 5 and pair[0]['x0'] < pair[1]['x0']
            if k in done: continue
            done[k] = 1
            for j, im in enumerate(pair):
                Image.open(io.BytesIO(im['stream'].rawdata)).convert('RGB').resize(
                    (480, round(480 * im['srcsize'][1] / im['srcsize'][0]))).save(f'{out}/img/{k}-{j}.webp', quality=72)
assert set(done) == {e['k'] for s in prog.values() for e in s['ex']}
lib = {k: dict(m=L[k]['m'], mus=L[k]['mus'], p=L[k]['p'], s=L[k]['s'], ex=L[k]['ex'], br=L[k]['br']) for k in done}
info = {k.lower(): v for k, v in ns['TYPE_INFO'].items()}
info['legs']['hydra'] = info['legs']['hydra'].replace(' (page 20)', '')
J = lambda x: json.dumps(x, ensure_ascii=False, indent=1)
open(out + '/data.js', 'w', encoding='utf8', newline='\n').write(
    '// Fabrique par outils/build_data.py a partir du PDF : ne pas modifier a la main.\n'
    f'export const LIB = {J(lib)};\nexport const PROG = {J(prog)};\nexport const INFO = {J(info)};\n'
    f'export const SHAPES = {J(ns["SHAPES"])};\nexport const BASE = {J(ns["BASE"])};\n')
# Icone : une barre chargee vue de face, noire sur orange
ic = Image.new('RGB', (1024, 1024), '#FF7A00'); g = ImageDraw.Draw(ic)
g.rounded_rectangle((90, 482, 934, 542), 30, fill='#000')
for x, h, w in ((232, 250, 84), (338, 360, 96)):
    for a in (x, 1024 - x - w): g.rounded_rectangle((a, 512 - h, a + w, 512 + h), 34, fill='#000')
for s in (180, 192, 512): ic.resize((s, s), Image.LANCZOS).save(f'{out}/img/icone-{s}.png')
print(len(done), 'exercices,', sum(len(s['ex']) for s in prog.values()), 'lignes de programme')
