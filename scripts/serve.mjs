// Serveur statique minimal pour le développement local et les tests E2E (aucune dépendance).
// Usage : node scripts/serve.mjs [port]
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(fileURLToPath(new URL('..', import.meta.url)));
const port = Number(process.argv[2] || process.env.PORT || 4173);

// Applique les en-têtes de vercel.json (dont la CSP) pour tester localement comme en production.
const vercel = JSON.parse(await readFile(join(root, 'vercel.json'), 'utf8'));
const extraHeaders = Object.fromEntries(vercel.headers.flatMap((rule) => rule.headers.map((h) => [h.key, h.value])));

const TYPES = {
    '.html': 'text/html; charset=utf-8',
    '.js': 'text/javascript; charset=utf-8',
    '.mjs': 'text/javascript; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.csv': 'text/csv; charset=utf-8',
    '.json': 'application/json; charset=utf-8',
    '.svg': 'image/svg+xml',
    '.png': 'image/png',
    '.webp': 'image/webp',
    '.ico': 'image/x-icon',
};

createServer(async (req, res) => {
    try {
        const url = new URL(req.url, 'http://localhost');
        let path = normalize(join(root, decodeURIComponent(url.pathname)));
        if (!path.startsWith(root)) {
            res.writeHead(403).end();
            return;
        }
        if ((await stat(path).catch(() => null))?.isDirectory()) path = join(path, 'index.html');
        const body = await readFile(path);
        res.writeHead(200, {
            ...extraHeaders,
            'Content-Type': TYPES[extname(path)] || 'application/octet-stream',
            'Cache-Control': 'no-store',
        });
        res.end(body);
    } catch {
        res.writeHead(404, { 'Content-Type': 'text/plain' }).end('Not found');
    }
}).listen(port, () => console.log(`TUSMON sur http://localhost:${port}`));
