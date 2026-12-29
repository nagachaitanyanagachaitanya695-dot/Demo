// The site as Vercel serves it, on this computer: same headers, same functions.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { brotliCompressSync, constants } from 'node:zlib';
import { extname } from 'node:path';
import { pathToFileURL } from 'node:url';

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.txt': 'text/plain' };
export async function serve(port = 4173) {
  const config = JSON.parse(await readFile('vercel.json', 'utf8')), cache = new Map();
  const rules = config.headers.map((r) => [new RegExp(`^${r.source}$`), r.headers.map((h) => [h.key, h.value.replace('; upgrade-insecure-requests', '')]).filter(([k]) => k !== 'Strict-Transport-Security')]);
  const server = createServer(async (req, res) => {
    const url = new URL(req.url, `http://${req.headers.host}`), path = url.pathname;
    for (const [re, headers] of rules) if (re.test(path)) for (const [k, v] of headers) res.setHeader(k, v);
    try {
      const fn = /^\/api\/([a-z]+)$/.exec(path)?.[1];
      if (fn) {
        const chunks = []; for await (const c of req) chunks.push(c);
        const { default: handler } = await import(`../api/${fn}.js`);
        const reply = await handler.fetch(new Request(url, { method: req.method, headers: { 'x-real-ip': '127.0.0.1', ...req.headers }, body: chunks.length ? Buffer.concat(chunks) : undefined }));
        reply.headers.forEach((v, k) => res.setHeader(k, v));
        res.writeHead(reply.status); res.end(Buffer.from(await reply.arrayBuffer())); return;
      }
      if (!cache.has(path)) {
        const file = `dist${path.endsWith('/') ? `${path}index.html` : extname(path) ? path : `${path}/index.html`}`, raw = await readFile(file), type = TYPES[extname(file)];
        cache.set(path, { type, raw, br: /text|svg/.test(type) ? brotliCompressSync(raw, { params: { [constants.BROTLI_PARAM_QUALITY]: 6 } }) : null });
      }
      const { type, raw, br } = cache.get(path), zip = br && /\bbr\b/.test(req.headers['accept-encoding'] || '');
      res.writeHead(200, { 'content-type': type, ...(zip && { 'content-encoding': 'br' }) }); res.end(zip ? br : raw);
    } catch (e) { if (e.code !== 'ENOENT') console.error(e); res.writeHead(e.code === 'ENOENT' ? 404 : 500); res.end(); }
  });
  await new Promise((r) => server.listen(port, r));
  return server;
}
if (import.meta.url === pathToFileURL(process.argv[1] || '').href) { await serve(+process.env.PORT || 4173); console.log('http://localhost:4173'); }
