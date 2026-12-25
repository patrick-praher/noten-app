// Serves the production build like nginx does (files, else index.html) for the quality checks.
// /api is either forwarded to a backend (--api), forwarded and recorded (--api … --record file),
// or answered from a recording (--fixtures file), so CI needs neither backend nor database.
//
//   node quality/serve.mjs --api http://localhost:8080 --record quality/fixtures/api.json
//   node quality/serve.mjs --fixtures quality/fixtures/api.json
import { createServer, request } from 'node:http';
import { existsSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { extname, join, normalize } from 'node:path';
import { parseArgs } from 'node:util';

const { values: opts } = parseArgs({
  options: {
    port: { type: 'string', default: '4300' },
    root: { type: 'string', default: 'dist/frontend/browser' },
    api: { type: 'string' },
    record: { type: 'string' },
    fixtures: { type: 'string' },
  },
});

const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css',
  '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.png': 'image/png',
  '.ico': 'image/x-icon', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.wasm': 'application/wasm',
  '.bcmap': 'application/octet-stream', '.pfb': 'application/octet-stream', '.ttf': 'font/ttf', '.icc': 'application/octet-stream',
};
const fixtureFile = opts.fixtures ?? opts.record;
const fixtures = fixtureFile && existsSync(fixtureFile) ? JSON.parse(readFileSync(fixtureFile, 'utf8')) : {};
const key = (method, url) => `${method} ${url}`;

function serveFile(res, file) {
  const type = TYPES[extname(file)] ?? 'application/octet-stream';
  res.writeHead(200, { 'content-type': type, 'cache-control': 'no-cache' });
  res.end(readFileSync(file));
}

function replay(req, res) {
  const path = req.url.split('?')[0];
  const hit = fixtures[key(req.method, req.url)]
    ?? Object.entries(fixtures).find(([k]) => k.split('?')[0] === key(req.method, path))?.[1];
  if (!hit) {
    if (req.method !== 'GET') { res.writeHead(204).end(); return; } // writes are accepted and forgotten
    res.writeHead(404, { 'content-type': 'application/problem+json' }).end(JSON.stringify({ status: 404, title: 'Not recorded' }));
    return;
  }
  res.writeHead(hit.status, hit.headers).end(Buffer.from(hit.body, 'base64'));
}

function proxy(req, res) {
  const target = new URL(req.url, opts.api);
  const headers = { ...req.headers, host: target.host };
  if (opts.record) { delete headers['if-none-match']; delete headers['if-modified-since']; } // record full answers
  const upstream = request(target, { method: req.method, headers }, (up) => {

    const chunks = [];
    up.on('data', (c) => chunks.push(c));
    up.on('end', () => {
      const body = Buffer.concat(chunks);
      const headers = Object.fromEntries(['content-type', 'etag', 'location'].filter((h) => up.headers[h]).map((h) => [h, up.headers[h]]));
      if (opts.record && req.method === 'GET' && up.statusCode < 400) {
        fixtures[key(req.method, req.url)] = { status: up.statusCode, headers, body: body.toString('base64') };
        writeFileSync(opts.record, JSON.stringify(fixtures, null, 1) + '\n');
      }
      res.writeHead(up.statusCode, headers).end(body);
    });
  });
  upstream.on('error', (e) => res.writeHead(502).end(String(e)));
  req.pipe(upstream);
}

createServer((req, res) => {
  const path = decodeURIComponent(req.url.split('?')[0]);
  if (path.startsWith('/api/')) return opts.api ? proxy(req, res) : replay(req, res);
  const file = join(opts.root, normalize(path).replace(/^(\.\.[/\\])+/, ''));
  if (existsSync(file) && statSync(file).isFile()) return serveFile(res, file);
  if (extname(path)) { res.writeHead(404).end(); return; }
  serveFile(res, join(opts.root, 'index.html'));
}).listen(Number(opts.port), () => console.log(`serving ${opts.root} on http://localhost:${opts.port}`));
