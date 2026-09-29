import re, os, sys
G='apps/game'; G3='apps/game3d'; SP=sys.argv[1]
order2d=['rng','level','sim','tele','input']
order3d=['cloud','render3d','main3d']
parts=[]
for m in order2d:
    s=open(f'{G}/src/{m}.js').read()
    s=re.sub(r'^import .*?;\s*$','',s,flags=re.M)
    s=re.sub(r'^export ','',s,flags=re.M)
    s=re.sub(r"if \('serviceWorker' in navigator\) \{[\s\S]*?\n\}", '', s)
    parts.append(f'/* ---- {m}.js ---- */\n'+s.strip())
for m in order3d:
    s=open(f'{G3}/src/{m}.js').read()
    s=re.sub(r'^import .*?;\s*$','',s,flags=re.M)
    s=re.sub(r'^export ','',s,flags=re.M)
    s=re.sub(r"if \('serviceWorker' in navigator\) \{[\s\S]*?\n\}", '', s)
    parts.append(f'/* ---- {m}.js ---- */\n'+s.strip())
js='\n\n'.join(parts)
html=open(f'{G3}/index.html').read()
body=html.split('<body>',1)[1].split('</body>',1)[0]
body=body.replace('<script type="module" src="./src/main3d.js"></script>','').strip()
style=html.split('<style>',1)[1].split('</style>',1)[0]
out=f'<title>Rubble Run 3D</title>\n<style>\nhtml,body{{height:100%}}\n{style}\n</style>\n\n{body}\n\n<script type="module">\n{js}\n</script>\n'
open(os.path.join(SP,'rubble-run-3d.html'),'w').write(out)
print('bundled', len(out), 'bytes')
