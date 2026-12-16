#!/usr/bin/env bash
# All automated tests: Rubble Run (2D apps/game, 3D apps/game3d) and Brace (apps/brace).
#   ./scripts/test.sh
set -euo pipefail
cd "$(dirname "$0")/.."

echo "== logic tests =="
node --test apps/game/test/logic.test.mjs

echo
echo
echo "== Brace logic, scoring, flow, triage, telemetry replay =="
node --test apps/brace/test/logic.test.mjs

echo
echo "== Brace HD: world-coherence lint (R-P029-7, ADR-011; a release gate) =="
node tools/worldlint/cli.mjs

echo
echo "== Brace HD: composer, kit, linter mutation tests, daily seed, replay parity =="
node --test apps/brace-hd/test/unit.test.mjs

echo
echo "== Brace onboarding + adaptive difficulty (synthetic players, apps/brace/docs/design-onboarding-dda.md) =="
node apps/brace/test/players.mjs

echo
echo "== replay fidelity (ADR-002, R5: shipped path must replay bit-exactly) =="
node --test packages/contract/test/replay.test.mjs

echo
echo "== payload budget (C1: 200 KB gz) =="
SP=$(mktemp -d)
python3 scripts/bundle-game.py "$SP" >/dev/null
SIZE=$(gzip -9 -c "$SP/rubble-run.html" | wc -c)
printf "   %.1f KB gz  (%.1f%% of budget)\n" "$(echo "$SIZE/1024" | bc -l)" "$(echo "$SIZE/2048" | bc -l)"
[ "$SIZE" -lt 204800 ] || { echo "   FAIL: over 200 KB"; exit 1; }

echo
echo "== 3D payload budget (C1: 200 KB gz) =="
python3 scripts/bundle-game3d.py "$SP" >/dev/null
SIZE=$(gzip -9 -c "$SP/rubble-run-3d.html" | wc -c)
printf "   single-file bundle: %.1f KB gz  (%.1f%% of budget)\n" "$(echo "$SIZE/1024" | bc -l)" "$(echo "$SIZE/2048" | bc -l)"
[ "$SIZE" -lt 204800 ] || { echo "   FAIL: over 200 KB"; exit 1; }
# What a first visit to the deployed site actually downloads: every file the
# service worker precaches (icons included, which do not compress), each
# gzipped separately as the CDN serves them.
SHELL=$(python3 - <<'PYSH'
import re, os
src = open('apps/game3d/sw.js').read()
files = re.findall(r"'(\.\.?/[^']*)'", src[src.index('SHELL'):src.index('];')])
print(' '.join(os.path.normpath(os.path.join('apps/game3d', f if not f.endswith('/') else f + 'index.html')) for f in files))
PYSH
)
TOTAL=0; for f in $SHELL; do TOTAL=$((TOTAL + $(gzip -9 -c "$f" | wc -c))); done
printf "   deployed first visit (sw shell, %d files): %.1f KB gz\n" "$(echo $SHELL | wc -w)" "$(echo "$TOTAL/1024" | bc -l)"
[ "$TOTAL" -lt 204800 ] || { echo "   FAIL: over 200 KB"; exit 1; }

echo
echo "== Brace payload budget (C1: 200 KB gz) =="
python3 scripts/bundle-brace.py >/dev/null
SIZE=$(gzip -9 -c dist-brace-single/index.html | wc -c)
printf "   single-file bundle: %.1f KB gz  (%.1f%% of budget)\n" "$(echo "$SIZE/1024" | bc -l)" "$(echo "$SIZE/2048" | bc -l)"
[ "$SIZE" -lt 204800 ] || { echo "   FAIL: over 200 KB"; exit 1; }
SHELL=$(python3 - <<'PYSH'
import re, os
src = open('apps/brace/sw.js').read()
files = re.findall(r"'(\.\.?/[^']*)'", src[src.index('SHELL'):src.index('];')])
print(' '.join(os.path.normpath(os.path.join('apps/brace', f if not f.endswith('/') else f + 'index.html')) for f in files))
PYSH
)
TOTAL=0; for f in $SHELL; do TOTAL=$((TOTAL + $(gzip -9 -c "$f" | wc -c))); done
printf "   deployed first visit (sw shell, %d files): %.1f KB gz\n" "$(echo $SHELL | wc -w)" "$(echo "$TOTAL/1024" | bc -l)"
[ "$TOTAL" -lt 204800 ] || { echo "   FAIL: over 200 KB"; exit 1; }
# every module main.js can reach must be in the sw shell, or offline breaks
python3 - <<'PYSW'
import re, sys
sw = open('apps/brace/sw.js').read()
seen, todo = set(), ['apps/brace/src/main.js']
while todo:
    f = todo.pop()
    if f in seen: continue
    seen.add(f)
    for m in re.findall(r"from '(\.[^']+)'", open(f).read()):
        import os; todo.append(os.path.normpath(os.path.join(os.path.dirname(f), m)))
missing = [f for f in seen if ("'./src/" + f.split('/src/')[-1] + "'") not in sw and ("'../game/src/" + f.split('/src/')[-1] + "'") not in sw]
if missing: sys.exit('   FAIL: not precached by sw.js: ' + ', '.join(missing))
print(f'   ok: sw.js precaches all {len(seen)} modules')
PYSW

echo
echo "== layout invariants =="
python3 - <<'PYCHK'
import re, sys
bad = False
for page in ('apps/game/index.html', 'apps/game3d/index.html', 'apps/brace/index.html', 'apps/brace-hd/index.html'):
    css = open(page).read()
    css = css[css.index('<style>'):css.index('</style>')]
    css = re.sub(r'/\*.*?\*/', '', css, flags=re.S)    # comments are not rules
    hits = [l.strip() for l in css.splitlines() if re.search(r'position:\s*fixed', l)]
    if hits:
        bad = True
        print(f'   FAIL {page}: position:fixed inside an iOS iframe anchors to the')
        print('         document, not the viewport, so bottom-anchored controls go off-screen.')
        for h in hits: print('        ', h)
    else:
        print(f'   ok: no position:fixed in {page}')
sys.exit(1 if bad else 0)
PYCHK

echo
echo "== browser tests (3D, headless Chromium at 390x844 and 360x800) =="
if node -e "try{require('playwright')}catch{require(require('child_process').execSync('npm root -g').toString().trim()+'/playwright')}" 2>/dev/null; then
  node --test apps/game3d/test/browser.test.mjs
  echo
  echo "== browser tests (Brace: every stage by touch, skins, pause, offline, single-file bundle) =="
  node --test apps/brace/test/browser.test.mjs
  echo
  echo "== Brace HD: builds, sizes, browser tests (every stage by touch, parity with the MVP sim, single file offline) =="
  if [ -d apps/brace-hd/node_modules ]; then
    (cd apps/brace-hd && npm run --silent build && npm run --silent build:single)
    node --test apps/brace-hd/test/browser.test.mjs
  else
    echo "   SKIPPED: run 'npm ci' in apps/brace-hd to build and test the HD tier."
  fi
else
  echo "   SKIPPED: playwright not installed. Install it to run apps/game3d/test/."
fi
echo "   apps/game/test/dom.test.js (2D) runs in a real browser against a mobile"
echo "   viewport; see apps/game/test/README.md. Not wired into this script."
echo
echo "All runnable checks passed."
