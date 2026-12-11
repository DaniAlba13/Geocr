"""Arma public/index.html (la página que publica Cloudflare) a partir de src/.
Uso:  python build.py"""
import json, os
R = os.path.dirname(os.path.abspath(__file__)); s = lambda f: os.path.join(R, 'src', f)
enc = lambda t: json.dumps(t).replace('</', '<\\/')
h = open(s('app.html'), encoding='utf-8').read()
rep = {'__NAXENGINE__': open(s('nax_engine.js'), encoding='utf-8').read(), '__SHEETS__': open(s('sheets.json')).read(),
       '__LAYERS__': open(s('layers.json')).read(), '__PIECES__': open(s('pieces.json')).read(), '__ATTRS__': open(s('attrs.json')).read(),
       '__CASCRIPT__': enc(open(s('calidad_aplicacion_dji.py'), encoding='utf-8').read()), '__GLUE__': enc(open(s('glue.py'), encoding='utf-8').read()),
       '__ROSA__': open(s('rosa.b64')).read().strip(),
       '__IMAP__': open(s('imap.js'), encoding='utf-8').read(),
       '__INTRO__': open(s('intro.js'), encoding='utf-8').read(),
       '__COSECHA__': open(s('cosecha.js'), encoding='utf-8').read(),
       '__RIEGO__': open(s('riego.js'), encoding='utf-8').read(),
       '__FLOTAJS__': open(s('flota.js'), encoding='utf-8').read(),
       '__AVANCEJS__': open(s('avance.js'), encoding='utf-8').read(),
       '__FRENTESJS__': open(s('frentes.js'), encoding='utf-8').read(),
       '__JDESJS__': open(s('jd_es.js'), encoding='utf-8').read(),
       '__S2LABJS__': open(s('s2lab.js'), encoding='utf-8').read(),
       '__MADURANTEJS__': open(s('madurante.js'), encoding='utf-8').read(),
       '__HOMEJS__': open(s('home.js'), encoding='utf-8').read(),
       '__SUELOSJS__': open(s('suelos.js'), encoding='utf-8').read().replace('__SUELOS__', open(s('suelos.json'), encoding='utf-8').read()),
       '__CAMPO__': open(s('campo.json'), encoding='utf-8').read().replace('</', '<\\/')}
for k, v in rep.items():
    assert k in h, k
    h = h.replace(k, v)
os.makedirs(os.path.join(R, 'public'), exist_ok=True)
# Los datos grandes (cartografía, atributos, campo, suelos, scripts) van en un archivo aparte con huella en el nombre:
# el navegador lo guarda y no lo vuelve a bajar cuando solo cambia el código (carga rápida con conexión lenta).
import hashlib, glob
DATOS = ('const EMBED_SHEETS = ', 'const EMBED_LAYERS = ', 'const EMBED_PIECES = ', 'const EMBED_CAMPO = ', 'const EMBED_ATTRS = ',
         'const CA_SCRIPT = ', 'const CA_GLUE = ', 'const SU_BASE=')
lin = h.split('\n'); dat = [l for l in lin if l.startswith(DATOS)]
assert len(dat) == len(DATOS), [d[:30] for d in dat]
h = '\n'.join(l for l in lin if not l.startswith(DATOS))
js = '\n'.join(dat) + '\n'
nom = 'datos.' + hashlib.sha256(js.encode('utf-8')).hexdigest()[:12] + '.js'
dd = os.path.join(R, 'public', 'd'); os.makedirs(dd, exist_ok=True)
for f in glob.glob(os.path.join(dd, 'datos.*.js')):
    if os.path.basename(f) != nom: os.remove(f)
open(os.path.join(dd, nom), 'w', encoding='utf-8').write(js)
marca = '<script>window.__geoMain=1;'
assert h.count(marca) == 1
h = h.replace(marca, '<script src="/d/' + nom + '"></script>\n' + marca)
print('public/d/' + nom, len(js) // 1024, 'KB')
open(os.path.join(R, 'public', 'index.html'), 'w', encoding='utf-8').write(h)
print('public/index.html', len(h) // 1024, 'KB')
