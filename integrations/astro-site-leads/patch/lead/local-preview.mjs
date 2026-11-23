import { createServer } from 'node:http';
import { Readable } from 'node:stream';
import { mkdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import sirv from 'sirv';
import { createLeadHandler } from './handler.mjs';
import { openLocalStore } from './local-store.mjs';

process.umask(0o077);
const port = Number(process.env.PREVIEW_PORT ?? 4321);
if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Invalid PREVIEW_PORT');
const origin = 'http://127.0.0.1:' + port;
const config = JSON.parse(readFileSync(new URL('../site.config.json', import.meta.url), 'utf8'));
const dir = process.env.PREVIEW_DATA_DIR ?? fileURLToPath(new URL('../.local/', import.meta.url));
mkdirSync(dir, { recursive: true, mode: 0o700 });
const store = openLocalStore(join(dir, 'preview-leads.sqlite'));
const serve = sirv(fileURLToPath(new URL('../dist/', import.meta.url)), { extensions: ['html'] });
const handle = createLeadHandler({ origin, lang: config.lang, store });
const server = createServer(async (req, res) => {
  try {
    const path = new URL(req.url, origin);
    if (req.headers.host !== new URL(origin).host || path.origin !== origin) {
      res.writeHead(400).end();
    } else if (path.pathname === '/api/leads') {
      const request = new Request(path, {
        method: req.method,
        headers: req.headers,
        ...(['GET', 'HEAD'].includes(req.method) ? {} : { body: Readable.toWeb(req), duplex: 'half' }),
      });
      const out = await handle(request);
      res.writeHead(out.status, Object.fromEntries(out.headers));
      res.end(await out.text());
    } else {
      serve(req, res, () => {
        const notFound = readFileSync(new URL('../dist/404.html', import.meta.url));
        res.writeHead(404, { 'content-type': 'text/html; charset=utf-8' }).end(notFound);
      });
    }
  } catch {
    if (!res.headersSent) res.writeHead(500);
    res.end();
  }
});
server.listen(port, '127.0.0.1', () => console.log(origin));
process.on('SIGTERM', () => server.close(() => store.close()));
