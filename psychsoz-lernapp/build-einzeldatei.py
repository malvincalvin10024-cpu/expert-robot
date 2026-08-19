#!/usr/bin/env python3
"""Baut aus index.html, style.css, data.js und app.js eine einzelne HTML-Datei.

Aufruf:  python3 build-einzeldatei.py
Ergebnis: altfragen-trainer-einzeldatei.html (alles eingebettet, per Doppelklick nutzbar)
"""
import os, sys

here = os.path.dirname(os.path.abspath(__file__))
read = lambda n: open(os.path.join(here, n), encoding='utf-8').read()

html, css, data, app = read('index.html'), read('style.css'), read('data.js'), read('app.js')

for name, txt in (('style.css', css), ('data.js', data), ('app.js', app)):
    for bad in ('</script', '<script', '<!--'):
        if bad.lower() in txt.lower():
            sys.exit('Abbruch: %s enthaelt %r und kann nicht sicher eingebettet werden.' % (name, bad))

out = html.replace('<link rel="stylesheet" href="style.css">', '<style>\n' + css + '\n</style>')
out = out.replace('<script src="data.js"></script>\n<script src="app.js"></script>',
                  '<script>\n' + data + '\n</script>\n<script>\n' + app + '\n</script>')
out = out.replace('<title>Psych/Soz Altfragen-Trainer</title>',
                  '<title>Psych/Soz Altfragen-Trainer</title>\n'
                  '<!-- Einzeldatei-Version: style.css, data.js und app.js sind hier eingebettet. -->')

assert 'href="style.css"' not in out and 'src="data.js"' not in out and 'src="app.js"' not in out
open(os.path.join(here, 'altfragen-trainer-einzeldatei.html'), 'w', encoding='utf-8').write(out)
print('altfragen-trainer-einzeldatei.html geschrieben (%d Zeichen)' % len(out))
