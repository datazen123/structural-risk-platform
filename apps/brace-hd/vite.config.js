// Two builds from one source (ADR-011):
//   vite build                -> dist-brace-hd/          PWA: hashed assets + service worker (scripts/post-build.mjs)
//   vite build --mode single  -> dist-brace-hd-single/   one HTML file, everything inlined, no network (scripts/inline-single.mjs)
import { defineConfig } from 'vite';
import { fileURLToPath } from 'node:url';
import { readFileSync } from 'node:fs';

/** `import x from './f.glb?b64'` -> the file as a base64 string (single-file build). */
const b64 = () => ({
  name: 'b64',
  enforce: 'pre',
  async resolveId(id, importer) {
    if (!id.endsWith('?b64')) return null;
    const r = await this.resolve(id.slice(0, -4), importer, { skipSelf: true });
    return r ? '\0b64:' + r.id : null;
  },
  load(id) { return id.startsWith('\0b64:') ? `export default ${JSON.stringify(readFileSync(id.slice(5)).toString('base64'))};` : null; }
});

const here = (p) => fileURLToPath(new URL(p, import.meta.url));
export default defineConfig(({ mode }) => {
  const single = mode === 'single';
  const pkg = JSON.parse(readFileSync(here('./package.json'), 'utf8'));
  return {
    base: './',
    define: { __HD_VERSION__: JSON.stringify(pkg.version) },
    plugins: [b64()],
    assetsInclude: ['**/*.glb'],
    publicDir: single ? false : 'public',
    resolve: { alias: { './assets.js': here(single ? './src/assets-inline.js' : './src/assets-url.js') } },
    server: { fs: { allow: [here('../..')] } },
    build: {
      outDir: here(single ? '../../dist-brace-hd-single' : '../../dist-brace-hd'),
      emptyOutDir: true,
      target: 'es2022',
      assetsInlineLimit: single ? 100_000_000 : 0,
      cssCodeSplit: false,
      modulePreload: false,
      reportCompressedSize: false,
      rolldownOptions: single ? { output: { inlineDynamicImports: true } } : undefined
    }
  };
});
