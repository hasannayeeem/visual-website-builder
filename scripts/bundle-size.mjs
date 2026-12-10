// Bundle-size report for the production build (PLAN P11). Run after `npm run build`.
//
// Method: read the prerendered editor page (`.next/server/app/index.html`), collect every
// `/_next/static/…` JavaScript and CSS file it references (scripts, stylesheets, preloads), and
// report their raw and gzip sizes. That is the code a first visit to the editor downloads before
// any lazily loaded chunk. The total size of `.next/static` is reported alongside for context.
// Read-only: it writes nothing.
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';

const NEXT_DIR = '.next';
const PAGE = join(NEXT_DIR, 'server', 'app', 'index.html');

const html = readFileSync(PAGE, 'utf8');
const assets = [...new Set(html.match(/\/_next\/static\/[^"'\s)]+\.(?:js|css)/g) ?? [])].sort();
if (assets.length === 0) {
  console.error(`No /_next/static assets referenced by ${PAGE}`);
  process.exit(1);
}

// stdout, not console.log: the project bans console.log outside warnings and errors.
const out = (line) => process.stdout.write(`${line}\n`);
const kb = (bytes) => `${(bytes / 1024).toFixed(1)} KiB`;
const rows = assets.map((asset) => {
  const content = readFileSync(join(NEXT_DIR, asset.replace(/^\/_next\//, '')));
  return { asset, raw: content.length, gzip: gzipSync(content, { level: 9 }).length };
});

const sum = (kind, key) =>
  rows.filter((r) => r.asset.endsWith(kind)).reduce((total, r) => total + r[key], 0);

function folderSize(dir) {
  return readdirSync(dir, { withFileTypes: true }).reduce((total, entry) => {
    const path = join(dir, entry.name);
    return total + (entry.isDirectory() ? folderSize(path) : statSync(path).size);
  }, 0);
}

out(`Initial assets referenced by ${PAGE}:`);
for (const r of rows) out(`  ${r.asset}  raw ${kb(r.raw)}  gzip ${kb(r.gzip)}`);
out(
  `JavaScript: ${rows.filter((r) => r.asset.endsWith('.js')).length} files, ` +
    `raw ${kb(sum('.js', 'raw'))}, gzip ${kb(sum('.js', 'gzip'))}`,
);
out(
  `CSS: ${rows.filter((r) => r.asset.endsWith('.css')).length} files, ` +
    `raw ${kb(sum('.css', 'raw'))}, gzip ${kb(sum('.css', 'gzip'))}`,
);
out(`All of .next/static (every chunk, uncompressed): ${kb(folderSize(join(NEXT_DIR, 'static')))}`);
