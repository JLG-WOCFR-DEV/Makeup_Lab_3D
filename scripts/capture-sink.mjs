// Local receiver for proof captures: POST /save?name=<file>.png|.webp|.json → output/<dir>/<file>.
// Bound to 127.0.0.1, for harnesses served by the dev server; run it as a temporary Portly job.
import { createServer } from 'node:http';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const port = Number(process.env.PORT || 5197),
  directory = join('output', process.env.SINK_DIR || 'captures');
mkdirSync(directory, { recursive: true });
createServer((request, response) => {
  response.setHeader('Access-Control-Allow-Origin', '*');
  response.setHeader('Access-Control-Allow-Headers', 'content-type');
  if (request.method === 'OPTIONS') {
    response.end();
    return;
  }
  const name = new URL(request.url ?? '/', 'http://127.0.0.1').searchParams.get('name') ?? '';
  if (request.method !== 'POST' || !/^[\w.-]+\.(png|webp|json)$/.test(name)) {
    response.statusCode = 400;
    response.end();
    return;
  }
  const parts = [];
  request.on('data', part => parts.push(part));
  request.on('end', () => {
    writeFileSync(join(directory, name), Buffer.concat(parts));
    response.end('ok');
  });
}).listen(port, '127.0.0.1', () => console.log(`capture sink on 127.0.0.1:${port} → ${directory}`));
