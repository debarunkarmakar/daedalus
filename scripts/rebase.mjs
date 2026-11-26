// Prefix root-relative links in the built HTML with the site's base path, so pages written
// with plain "/contact/" links work when the site is served from a sub-path (GitHub Pages).
// Astro already prefixes its own bundled assets; this leaves those alone.
import { readdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { SITE } from '../src/data/site.js';

const base = SITE.base.replace(/\/$/, '');
if (!base) process.exit(0);

async function* walk(dir) {
  for (const e of await readdir(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) yield* walk(p);
    else if (e.name.endsWith('.html')) yield p;
  }
}

const attr = new RegExp(`\\b(href|src|action)="/(?!/)(?!${base.slice(1)}/)`, 'g');
let files = 0;
for await (const file of walk('dist')) {
  const html = await readFile(file, 'utf8');
  const out = html.replace(attr, `$1="${base}/`);
  if (out !== html) {
    await writeFile(file, out);
    files++;
  }
}
console.log(`rebase: prefixed links with ${base} in ${files} files`);
