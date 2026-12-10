// Builds /vendor/three-<hash>.min.js: only the three.js classes the homepage uses, minified, served from
// lucylu.org itself (no CDN connection on the critical path). Re-run after using a new THREE.Something:
//   cd tools && npm i --no-save three@0.169.0 esbuild && node build-three.mjs
// It rewrites the import map and modulepreload link in index.html to the new file and deletes the old one.
// `node build-three.mjs --check` exits 1 if index.html, ink.js or dither.js use a class the bundle lacks.
import { readFileSync, writeFileSync, readdirSync, unlinkSync, mkdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const SOURCES = ['index.html', 'ink.js', 'dither.js'];
const used = new Set();
for (const f of SOURCES) for (const m of readFileSync(join(root, f), 'utf8').matchAll(/\bTHREE\.([A-Za-z_$][\w$]*)/g)) used.add(m[1]);
const names = [...used].sort();

const vendor = join(root, 'vendor');
const current = (readdirSync(vendor, { withFileTypes: true }).find(d => /^three-.*\.min\.js$/.test(d.name)) || {}).name;

if (process.argv.includes('--check')) {
  const have = current ? (readFileSync(join(vendor, current), 'utf8').match(/^\/\/ exports: (.*)$/m) || [, ''])[1].split(' ') : [];
  const missing = names.filter(n => !have.includes(n));
  if (missing.length) { console.error(`vendor bundle is missing: ${missing.join(', ')}. Run tools/build-three.mjs`); process.exit(1); }
  console.log(`vendor/${current} covers all ${names.length} THREE.* names`); process.exit(0);
}

const entry = `export { ${names.join(', ')} } from 'three';\nexport { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';\n`;
const { build } = await import('esbuild');
const out = await build({
  stdin: { contents: entry, resolveDir: dirname(fileURLToPath(import.meta.url)), loader: 'js' },
  bundle: true, format: 'esm', minify: true, write: false, target: 'es2020', legalComments: 'none',
});
const code = `// three.js r169 (MIT, mrdoob and contributors), trimmed to what lucylu.org uses. Built by tools/build-three.mjs\n// exports: ${names.join(' ')}\n` + out.outputFiles[0].text;
const file = `three-r169-${createHash('sha256').update(code).digest('hex').slice(0, 10)}.min.js`;
mkdirSync(vendor, { recursive: true });
writeFileSync(join(vendor, file), code);
if (current && current !== file) unlinkSync(join(vendor, current));

let html = readFileSync(join(root, 'index.html'), 'utf8');
html = html.replace(/<script type="importmap">[\s\S]*?<\/script>/,
  `<script type="importmap">\n{ "imports": { "three": "/vendor/${file}", "three/addons/geometries/RoundedBoxGeometry.js": "/vendor/${file}" } }\n</script>`);
html = html.replace(/<link rel="modulepreload" href="[^"]*three[^"]*">\n(<link rel="modulepreload" href="[^"]*RoundedBoxGeometry[^"]*">\n)?/,
  `<link rel="modulepreload" href="/vendor/${file}">\n`);
writeFileSync(join(root, 'index.html'), html);
console.log(`vendor/${file}: ${(code.length / 1024).toFixed(0)} KB, ${names.length} exports`);
