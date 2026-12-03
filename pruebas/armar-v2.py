# Arma la carpeta v2/ (la versión 2 de prueba, al lado de la app publicada).
# Uso: python3 -I pruebas/armar-v2.py DESTINO
# No comparte nada con la app: ni lo guardado en el celular, ni la sesión, ni el modo sin señal.
import re, shutil, sys
from pathlib import Path

base = Path(__file__).resolve().parent.parent
dest = Path(sys.argv[1]).resolve()
if dest.exists():
    shutil.rmtree(dest)
(dest / 'js').mkdir(parents=True)
for f in ['index.html', 'styles.css', 'sw.js', 'manifest.webmanifest', 'icon.svg', 'icon-192.png', 'icon-512.png',
          'icon-maskable-512.png', 'apple-touch-icon.png', 'logo-gianre.svg']:
    shutil.copy(base / f, dest / f)
for f in (base / 'js').glob('*.js'):
    shutil.copy(f, dest / 'js' / f.name)


def cambiar(nombre, *pares):
    p = dest / nombre
    s = p.read_text(encoding='utf-8')
    for a, b, veces in pares:
        assert s.count(a) == veces, (nombre, a, s.count(a))
        s = s.replace(a, b)
    p.write_text(s, encoding='utf-8')


cambiar('js/store.js', ("'gianre:v1'", "'gianre2:v1'", 1), ("'gianre:sync'", "'gianre2:sync'", 1))
cambiar('js/app.js', ("'gianre:recordar-email'", "'gianre2:recordar-email'", 1), ("'gianre:recordar-avisos'", "'gianre2:recordar-avisos'", 1))
cambiar('sw.js', ("'gianre-v", "'gianre2-v", 1), ('/^gianre-v', '/^gianre2-v', 1))
# Con "base", anda igual en /v2 y en /v2/.
cambiar('index.html', ('    <meta charset="utf-8" />\n', '    <meta charset="utf-8" />\n    <base href="/v2/" />\n', 1),
        ('content="Gianre" />', 'content="Gianre 2" />', 1), ('<title>Gianre</title>', '<title>Gianre 2</title>', 1))
cambiar('manifest.webmanifest', ('"short_name": "Gianre"', '"short_name": "Gianre 2"', 1), ('"name": "Gianre —', '"name": "Gianre 2 —', 1))
restos = [f.name for f in dest.rglob('*.js') if re.search(r"'gianre:", f.read_text(encoding='utf-8'))]
assert not restos, restos
print('v2 lista en', dest)
