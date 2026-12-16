#!/usr/bin/env bash
# Assemble dist/ for Cloudflare Pages: the 3D client at the site root, plus the
# shared sim modules it imports from ../game/src/, which resolve to /game/src/.
# Builds only. It does not deploy; see README "Deploying" for the command.
#   ./scripts/build-pages.sh
set -euo pipefail
cd "$(dirname "$0")/.."

OUT=dist
rm -rf "$OUT"
mkdir -p "$OUT/src" "$OUT/game/src" "$OUT/icons"

cp apps/game3d/index.html apps/game3d/manifest.webmanifest apps/game3d/robots.txt \
   apps/game3d/og.png "$OUT/"
cp apps/game3d/src/*.js "$OUT/src/"
cp apps/game3d/icons/icon-192.png apps/game3d/icons/icon-512.png "$OUT/icons/"
# only the modules the 3D client imports; the 2D renderer and bootstrap stay out
for m in level sim input tele rng; do cp "apps/game/src/$m.js" "$OUT/game/src/"; done

# Stamp the commit into the service-worker cache name, so each deploy gets a
# fresh cache and the old one is deleted on activate.
REV=$(git rev-parse --short HEAD 2>/dev/null || echo nogit)
git diff --quiet HEAD -- apps 2>/dev/null || REV="$REV-dirty"
sed "s/const V = PREFIX + 'dev';/const V = PREFIX + '$REV';/" apps/game3d/sw.js > "$OUT/sw.js"
grep -q "PREFIX + '$REV'" "$OUT/sw.js" || { echo "FAIL: could not stamp sw.js"; exit 1; }

cat > "$OUT/_headers" <<'HDR'
/*
  Content-Security-Policy: default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; manifest-src 'self'; worker-src 'self'; object-src 'none'; base-uri 'none'; form-action 'none'
  X-Content-Type-Options: nosniff
  Referrer-Policy: no-referrer
  Permissions-Policy: camera=(), microphone=(), geolocation=(), payment=(), usb=()
  Cross-Origin-Opener-Policy: same-origin
  Strict-Transport-Security: max-age=31536000

/sw.js
  Cache-Control: no-cache

/index.html
  Cache-Control: no-cache
HDR

echo "built $OUT/ at $REV:"
( cd "$OUT" && find . -type f | sort | while read -r f; do
    printf "   %-26s %7d B  %6d B gz\n" "$f" "$(wc -c <"$f")" "$(gzip -9 -c "$f" | wc -c)"; done )
