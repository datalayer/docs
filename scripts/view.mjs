/*
 * Copyright (c) 2021-Present Datalayer, Inc.
 *
 * MIT License
 */

/**
 * `src/view/index.ts` → `datalayer_docs/view/view.js` and `view.css`: what
 * draws a document in a conversation (`document_show`, on a host of MCP Apps).
 *
 * The page is one document that fetches nothing and runs no script but its
 * own (`loro_sync.mcp.pages`), so everything it draws with is in this one
 * script. Prints the sizes.
 */

import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import { build } from 'esbuild';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = join(root, 'datalayer_docs', 'view');

const result = await build({
  entryPoints: [join(root, 'src', 'view', 'index.ts')],
  bundle: true,
  write: false,
  outdir: out,
  format: 'iife',
  platform: 'browser',
  target: 'es2020',
  minify: true,
  legalComments: 'none',
  logLevel: 'warning',
});

const js = result.outputFiles.filter(file => file.path.endsWith('.js')).map(file => file.text).join('\n');
const css = readFileSync(join(root, 'src', 'view', 'view.css'), 'utf8');
if (!js) {
  throw new Error('The view bundled to nothing.');
}
for (const [name, content] of [['view.js', js], ['view.css', css]]) {
  // The page writes both in its document: neither may close its own element.
  if (/<\/(script|style)/i.test(content)) {
    throw new Error(`${name} holds a closing tag: it cannot be written in the page.`);
  }
}
if (/\beval\(|new Function\(/.test(js)) {
  throw new Error('view.js evaluates text as code, which the page forbids.');
}
if (/@import|url\(\s*["']?(https?:)?\/\//i.test(css)) {
  throw new Error('view.css names something to fetch, which the page forbids.');
}
mkdirSync(out, { recursive: true });
writeFileSync(join(out, 'view.js'), js);
writeFileSync(join(out, 'view.css'), css);
const kb = content => `${(Buffer.byteLength(content) / 1024).toFixed(1)} kB (${(gzipSync(content).length / 1024).toFixed(1)} kB gzip)`;
console.log(`document view: script ${kb(js)}, styles ${kb(css)}`);
