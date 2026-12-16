// After `vite build --mode single`: inline the JS and CSS into index.html so
// the artifact is ONE file with no network requests at all (claude.ai
// artifact CSP allows inline code). The kit .glb files are already base64
// inside the JS (assets-inline.js). No service worker, no manifest, no icons.
import { readFileSync, writeFileSync, readdirSync, rmSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';

const OUT = fileURLToPath(new URL('../../../dist-brace-hd-single/', import.meta.url));
let html = readFileSync(join(OUT, 'index.html'), 'utf8');
const js = [], css = [];
html = html.replace(/<script type="module" crossorigin src="\.\/([^"]+)"><\/script>/g, (_, f) => { js.push(f); return ''; });
html = html.replace(/<link rel="stylesheet" crossorigin href="\.\/([^"]+)">/g, (_, f) => { css.push(f); return ''; });
html = html.replace(/<link rel="(manifest|icon|apple-touch-icon)"[^>]*>\n?/g, '');
const esc = (s) => s.replace(/<\/script/gi, '<\\/script');
const styles = css.map((f) => `<style>${readFileSync(join(OUT, f), 'utf8')}</style>`).join('');
const scripts = js.map((f) => `<script type="module">${esc(readFileSync(join(OUT, f), 'utf8'))}</script>`).join('');
html = html.replace('</head>', () => styles + '</head>').replace('</body>', () => scripts + '</body>');
if (/\b(src|href)="(?!data:|#)[^"]+"/.test(html.replace(/<script type="module">[\s\S]*?<\/script>/g, ''))) throw new Error('external reference left in single-file build');
for (const f of readdirSync(OUT)) if (f !== 'index.html') rmSync(join(OUT, f), { recursive: true, force: true });
writeFileSync(join(OUT, 'index.html'), html);
const b = Buffer.from(html);
console.log(`dist-brace-hd-single/index.html: ${(b.length / 1024).toFixed(1)} KB raw, ${(gzipSync(b, { level: 9 }).length / 1024).toFixed(1)} KB gz`);
void statSync;
