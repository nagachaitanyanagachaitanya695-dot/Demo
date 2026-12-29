// Bundles the page into dist/. File names carry a fingerprint of their contents, so browsers can keep them for a year.
import { build } from 'esbuild';
import { readFile, writeFile, rm, mkdir, copyFile } from 'node:fs/promises';
import { basename } from 'node:path';

const out = 'dist', env = process.env;
const room = (env.ADMIN_PATH || '').replace(/[^a-z0-9-]/gi, ''); // the admin page's address is never in the code
await rm(out, { recursive: true, force: true }); await mkdir(out, { recursive: true });

const { metafile } = await build({
  entryPoints: { app: 'js/main.js', page: 'style.css', ...(room && { room: 'admin/admin.js', 'room-style': 'admin/admin.css' }) },
  bundle: true, splitting: true, format: 'esm', minify: true, target: ['es2022', 'safari16'], metafile: true,
  outdir: `${out}/assets`, publicPath: '/assets', entryNames: '[name]-[hash]', chunkNames: 'part-[hash]', assetNames: '[name]-[hash]',
  loader: { '.woff2': 'dataurl', '.webp': 'file' }, legalComments: 'none',
  define: { COUNT_VISITS: JSON.stringify(!!env.DATABASE_URL) },
});
const files = Object.entries(metafile.outputs);
const find = (test) => { const hit = files.find(([path, o]) => test(path, o)); if (!hit) throw new Error('Build output is missing a file'); return `/assets/${basename(hit[0])}`; };
const entry = (src) => find((_, o) => o.entryPoint === src);

const head = `<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<link rel="stylesheet" href="${entry('style.css')}">
<link rel="modulepreload" href="${entry('js/scene.js')}">
<link rel="preload" href="${find((p) => /\/words-[^/]+\.webp$/.test(p))}" as="image" type="image/webp">
<script type="module" src="${entry('js/main.js')}"></script>`;
await writeFile(`${out}/index.html`, (await readFile('index.html', 'utf8')).replace('<!-- build -->', head));
for (const f of ['favicon.svg', 'og.jpg']) await copyFile(f, `${out}/${f}`);
await writeFile(`${out}/robots.txt`, 'User-agent: *\nDisallow: /api/\n');

if (room) {
  await mkdir(`${out}/${room}`);
  const page = (await readFile('admin/index.html', 'utf8')).replace('<!-- build -->', `<link rel="stylesheet" href="${entry('admin/admin.css')}">\n<script type="module" src="${entry('admin/admin.js')}"></script>`);
  await writeFile(`${out}/${room}/index.html`, page);
}
for (const [path, o] of files) console.log(`${(o.bytes / 1024).toFixed(1).padStart(7)} KB  ${path}`);
