// Serveur statique de preuve, lié à 127.0.0.1 : bundle figé, puis dossier public du studio.
// Usage (via Portly) : node scripts/perf-static-serve.mjs <port> <dossier-bundle> apps/web-studio/public
import { createServer } from 'node:http';
import { createReadStream, statSync } from 'node:fs';
import { extname, join, normalize } from 'node:path';

const [port, ...roots] = process.argv.slice(2);
const types = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.glb': 'model/gltf-binary',
  '.bin': 'application/octet-stream',
  '.wasm': 'application/wasm',
  '.ktx': 'image/ktx',
  '.ktx2': 'image/ktx2',
};
createServer((req, res) => {
  const path = normalize(decodeURIComponent(new URL(req.url.replace(/^\/+/, '/'), 'http://x').pathname)).replace(
    /^(\.\.[/\\])+/,
    '',
  );
  for (const root of roots) {
    const file = join(root, path === '/' ? 'index.html' : path);
    try {
      const st = statSync(file);
      if (st.isFile()) {
        // Revalidation comme sur un vrai site : sans elle, une seconde visite retéléchargerait tout.
        const etag = `W/"${st.size}-${Math.round(st.mtimeMs)}"`,
          cached = { etag, 'cache-control': 'no-cache' };
        if (req.headers['if-none-match'] === etag) {
          res.writeHead(304, cached);
          res.end();
          return;
        }
        res.writeHead(200, {
          ...cached,
          'content-type': types[extname(file)] ?? 'application/octet-stream',
          'content-length': st.size,
        });
        createReadStream(file).pipe(res);
        return;
      }
    } catch {
      /* racine suivante */
    }
  }
  res.writeHead(404);
  res.end();
}).listen(Number(port), '127.0.0.1', () => console.log(`prêt sur ${port}`));
