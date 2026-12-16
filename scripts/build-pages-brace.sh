#!/usr/bin/env bash
# Assemble dist-brace/ for static hosting (e.g. Cloudflare Pages): Brace at the
# site root plus the one shared module it imports (../game/src/rng.js resolves
# to /game/src/rng.js). Builds only; it does not deploy.
#   ./scripts/build-pages-brace.sh
set -euo pipefail
cd "$(dirname "$0")/.."

OUT=dist-brace
rm -rf "$OUT"
mkdir -p "$OUT/src" "$OUT/game/src" "$OUT/icons"
cp apps/brace/index.html apps/brace/manifest.webmanifest "$OUT/"
cp apps/brace/src/*.js "$OUT/src/"
cp apps/brace/icons/icon-192.png apps/brace/icons/icon-512.png "$OUT/icons/"
cp apps/game/src/rng.js "$OUT/game/src/"

# Stamp the commit into the service-worker cache name so each deploy gets a
# fresh cache and old ones are deleted on activate.
REV=$(git rev-parse --short HEAD 2>/dev/null || echo nogit)
git diff --quiet HEAD -- apps/brace apps/game/src/rng.js 2>/dev/null || REV="$REV-dirty"
sed "s/const V = PREFIX + 'dev';/const V = PREFIX + '$REV';/" apps/brace/sw.js > "$OUT/sw.js"
grep -q "PREFIX + '$REV'" "$OUT/sw.js" || { echo "FAIL: could not stamp sw.js"; exit 1; }

cat > "$OUT/_headers" <<'HDR'
/*
  Content-Security-Policy: default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self'; manifest-src 'self'; worker-src 'self'; object-src 'none'; base-uri 'none'; form-action 'none'
  X-Content-Type-Options: nosniff
  Referrer-Policy: no-referrer
  Permissions-Policy: camera=(), microphone=(), geolocation=(), payment=(), usb=()
  Cross-Origin-Opener-Policy: same-origin

/sw.js
  Cache-Control: no-cache

/index.html
  Cache-Control: no-cache
HDR

echo "built $OUT/ at $REV:"
( cd "$OUT" && find . -type f | sort | while read -r f; do
    printf "   %-26s %7d B  %6d B gz\n" "$f" "$(wc -c <"$f")" "$(gzip -9 -c "$f" | wc -c)"; done )
