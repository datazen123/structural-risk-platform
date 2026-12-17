"""Single-file build of Brace for a sandboxed host (a claude.ai artifact).

Inlines every module into one <script type="module">, drops the service worker,
manifest and icon links, so the page makes no network request at all. Checks
the result: no import/export left, no fetch/XHR/sw, parses as a module.

    python3 scripts/bundle-brace.py [outdir]     (default dist-brace-single/)
"""
import os, re, subprocess, sys, tempfile

B = 'apps/brace'
OUT = sys.argv[1] if len(sys.argv) > 1 else 'dist-brace-single'
ORDER = [('apps/game/src', 'rng'), (f'{B}/src', 'config'), (f'{B}/src', 'district'), (f'{B}/src', 'cam'),
         (f'{B}/src', 'risk'), (f'{B}/src', 'evac'), (f'{B}/src', 'triage'), (f'{B}/src', 'tele'), (f'{B}/src', 'adapt'), (f'{B}/src', 'reveal'), (f'{B}/src', 'debrief'),
         (f'{B}/src', 'game'), (f'{B}/src', 'skins'), (f'{B}/src', 'view'), (f'{B}/src', 'deck'), (f'{B}/src', 'main')]
parts = []
for d, m in ORDER:
    s = open(f'{d}/{m}.js').read()
    s = re.sub(r'^import [\s\S]*?;\s*$', '', s, flags=re.M)
    s = re.sub(r'^export \{[^}]*\};?\s*$', '', s, flags=re.M)
    s = re.sub(r'^export ', '', s, flags=re.M)
    s = re.sub(r"if \('serviceWorker' in navigator\) \{[\s\S]*?\n\}", '', s)
    parts.append(f'/* ---- {m}.js ---- */\n' + s.strip())
js = '\n\n'.join(parts)
html = open(f'{B}/index.html').read()
html = re.sub(r'<link rel="(manifest|icon|apple-touch-icon)"[^>]*>\n?', '', html)
html = html.replace('<script type="module" src="./src/main.js"></script>', f'<script type="module">\n{js}\n</script>')

bad = [p for p in (r'^\s*import\s', r'^\s*export\s', r'\bfetch\(', r'XMLHttpRequest', r'serviceWorker', r'src="http', r'href="http')
       if re.search(p, js if 'import' in p or 'export' in p else html, flags=re.M)]
if bad:
    sys.exit(f'FAIL: bundle still contains {bad}')
with tempfile.NamedTemporaryFile('w', suffix='.mjs', delete=False) as t:
    t.write(js)  # syntax only: duplicate top-level names across modules fail here
r = subprocess.run(['node', '--check', t.name], capture_output=True, text=True)
os.unlink(t.name)
if r.returncode:
    sys.exit('FAIL: bundle does not parse:\n' + r.stderr[-800:])
os.makedirs(OUT, exist_ok=True)
open(os.path.join(OUT, 'index.html'), 'w').write(html)
print('bundled', len(html), 'bytes ->', os.path.join(OUT, 'index.html'))
