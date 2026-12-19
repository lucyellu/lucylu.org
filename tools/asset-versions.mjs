#!/usr/bin/env node
// Stamps every shared stylesheet and script reference with a fingerprint of the file's contents,
// e.g. /eden-glass.css?v=3f9a0c1e, so a browser fetches the new file the moment it changes
// instead of reusing the copy it already has.
//
//   node tools/asset-versions.mjs          rewrite the ?v= values (run after changing any .css or .js)
//   node tools/asset-versions.mjs --check  only report; exits 1 if any value is out of date (used by CI)
//
// What it stamps: references in .html, .css and .js files to a local .css or .js file that either start
// with "/" (site-wide files) or already carry ?v=. Left alone: other sites, /vendor/ (already hashed),
// build output with a hash in its name, the self-contained apps in apps/<name>/, and groupchat/ (a build
// from the groupchat repo that versions its own files).
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, writeFileSync, existsSync, statSync } from 'node:fs';
import { join, dirname, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const CHECK = process.argv.includes('--check');
const SKIP_DIRS = new Set(['.git', 'node_modules', 'vendor', 'ref', 'archive', 'Ambient_and_SFX']);

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    const rel = relative(ROOT, p).split(sep).join('/');
    if (statSync(p).isDirectory()) {
      if (SKIP_DIRS.has(name) || name.startsWith('.')) continue;
      if (/^apps\/[^/]+$/.test(rel)) continue;        // self-contained apps keep their own references
      if (/^tools\/[^/]+$/.test(rel)) continue;       // local tools, not part of the site
      if (rel === 'groupchat') continue;             // built by the groupchat repo, which stamps its own ?v= build hash
      walk(p, out);
    } else if (/\.(html|css|js)$/.test(name)) out.push(p);
  }
  return out;
}

// quote or "(" , path ending .css/.js , optional query , closing quote or ")"
const REF = /(["'`(])((?:\/|\.{0,2}\/?)[\w./-]*?\.(?:css|js))(\?[^"'`)\s]*)?(?=["'`)])/g;
const NEVER = new Set(['/sw.js']);   // a service worker's address has to stay the same
const HASHED = /[-.][A-Za-z0-9_]{8,}\.(?:css|js)$/;

const fingerprint = (file) => createHash('sha256').update(readFileSync(file)).digest('hex').slice(0, 8);

function stamp(file, text) {
  let changed = [];
  const next = text.replace(REF, (whole, open, path, query, at) => {
    if (path.startsWith('//') || /^https?:/.test(path) || NEVER.has(path)) return whole;
    const before = text.slice(Math.max(0, at - 200), at);
    if (/[*^$|~]=$/.test(before)) return whole;                           // a CSS selector like [src*="/x.js"]
    if (/<link\b[^<>]*modulepreload[^<>]*$/i.test(before)) return whole;  // must match the import's own URL
    if (!path.startsWith('/') && !(query && query.startsWith('?v='))) return whole;
    if (path.startsWith('/vendor/') || HASHED.test(path)) return whole;
    if (query && !/^\?v=[\w.-]*$/.test(query)) return whole;  // some other query string: leave it
    const target = path.startsWith('/') ? join(ROOT, path) : resolve(dirname(file), path);
    if (!existsSync(target) || target === file) return whole;
    const want = `?v=${fingerprint(target)}`;
    if (query === want) return whole;
    changed.push(`${path}${query || ''} -> ${path}${want}`);
    return `${open}${path}${want}`;
  });
  return { next, changed };
}

const files = walk(ROOT);
const stale = new Map();
// Stylesheets and scripts can point at each other (reader.css imports eden-glass.css), and stamping one
// changes its own fingerprint, so repeat until nothing moves.
for (let pass = 0; pass < 10; pass++) {
  let moved = false;
  for (const f of files) {
    const text = readFileSync(f, 'utf8');
    const { next, changed } = stamp(f, text);
    if (!changed.length) continue;
    moved = true;
    const rel = relative(ROOT, f).split(sep).join('/');
    stale.set(rel, [...(stale.get(rel) || []), ...changed]);
    if (CHECK) continue;
    writeFileSync(f, next);
  }
  if (!moved || CHECK) break;
}

if (!stale.size) { console.log('asset versions: all up to date'); process.exit(0); }
for (const [f, list] of stale) console.log(`${f}\n  ${[...new Set(list)].join('\n  ')}`);
if (CHECK) {
  console.error(`\n${stale.size} file(s) point at an old version of a stylesheet or script. Run: node tools/asset-versions.mjs`);
  process.exit(1);
}
console.log(`\nasset versions: updated ${stale.size} file(s)`);
