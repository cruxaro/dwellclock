import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { tableNames } from './public/schedule.js';

const host = '127.0.0.1';
const port = Number(process.env.PORT ?? '8086');
if (!Number.isInteger(port) || port < 1024 || port > 65535) throw new Error('PORT must be an integer from 1024 to 65535.');
const authority = host + ':' + port;
const mime = { html: 'text/html', css: 'text/css', js: 'text/javascript', txt: 'text/plain', csv: 'text/csv' };
const assets = new Map();
async function add(name, local) {
  assets.set(name, { body: await readFile(new URL(local, import.meta.url)), type: mime[name.split('.').at(-1)] + '; charset=utf-8' });
}
for (const name of ['index.html', 'styles.css', 'app.js', 'diagram.js', 'files.js', 'schedule.js', 'geometry.js', 'tracking.js', 'metrics.js']) {
  await add('/' + name, './public/' + name);
}
for (const file of [...tableNames, 'positions.csv']) await add('/examples/harbor/' + file, './examples/harbor/' + file);
assets.set('/', assets.get('/index.html'));
const policy = "default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'";
createServer((request, response) => {
  response.setHeader('Content-Security-Policy', policy);
  response.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
  response.setHeader('X-Content-Type-Options', 'nosniff');
  response.setHeader('Referrer-Policy', 'no-referrer');
  response.setHeader('Cache-Control', 'no-store');
  if (request.headers.host !== authority) return response.writeHead(421).end();
  if (request.method !== 'GET' && request.method !== 'HEAD') return response.writeHead(405, { Allow: 'GET, HEAD' }).end();
  const asset = assets.get(request.url.split('?')[0]);
  if (!asset) return response.writeHead(404).end();
  response.writeHead(200, { 'Content-Type': asset.type, 'Content-Length': asset.body.length });
  response.end(request.method === 'HEAD' ? undefined : asset.body);
}).listen(port, host, () => console.log('Dwellclock is available at http://' + authority));
