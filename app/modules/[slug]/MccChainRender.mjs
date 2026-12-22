// Makes the pictures of the MCC chain, public/images/mcc-chain/{wide,tall}.webp, and
// MccChainGeometry.ts: where the leads and the modules are in them.
//
//   npm i --no-save playwright-core
//   node 'app/modules/[slug]/MccChainRender.mjs' [samples]
//
// Run it from the root of the site. Needs a Chromium (CHROMIUM=path, or the one of
// Playwright). GPU=--use-angle=gl-egl makes it much faster where that works. The scene
// is in MccChainRenderScene.mjs; the modules in it are the models of the 3D viewer.

import { createServer } from 'node:http';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { extname, join, normalize } from 'node:path';
import { createRequire } from 'node:module';
import sharp from 'sharp';

const { chromium } = createRequire(process.env.PLAYWRIGHT ?? import.meta.url)('playwright-core');

const HERE = 'app/modules/[slug]', OUT = 'public/images/mcc-chain';
const samples = Number(process.argv[2] ?? 160);

const TYPES = { '.js': 'text/javascript', '.mjs': 'text/javascript', '.html': 'text/html' };
const PAGE = `<!doctype html><script type="importmap">{"imports":{"three":"/node_modules/three/build/three.module.js","three/":"/node_modules/three/"}}</script>`;
const server = createServer((request, response) => {
  const path = normalize(decodeURIComponent(new URL(request.url, 'http://x').pathname));
  try {
    const body = path === '/' ? PAGE : readFileSync(join('.', path));
    response.writeHead(200, { 'content-type': path === '/' ? TYPES['.html'] : TYPES[extname(path)] ?? 'application/octet-stream' }).end(body);
  } catch {
    response.writeHead(404).end();
  }
}).listen(0, '127.0.0.1');
await new Promise(resolve => server.once('listening', resolve));

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM, args: ['--ignore-gpu-blocklist', '--enable-unsafe-swiftshader', ...(process.env.GPU ?? '').split(' ').filter(Boolean)] });
try {
  const page = await browser.newPage();
  page.on('pageerror', error => console.error(error));
  page.on('console', message => message.type() === 'error' && console.error(message.text()));
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  mkdirSync(OUT, { recursive: true });
  const geometry = {};
  for (const [view, width] of [['wide', 1800], ['tall', 1000]]) {
    const made = await page.evaluate(async ([scene, ...args]) => (await import(scene)).render(...args), [`/${encodeURI(HERE)}/MccChainRenderScene.mjs`, view, width, samples]);
    geometry[view] = made.geometry;
    const { size, height } = await sharp(Buffer.from(made.image.split(',')[1], 'base64')).webp({ quality: 86, alphaQuality: 90, effort: 6 }).toFile(join(OUT, `${view}.webp`));
    geometry[view].picture = [width, height];
    console.log(`${view}.webp ${width} x ${height}, ${(size / 1024).toFixed(0)} kB`);
  }
  writeFileSync(join(HERE, 'MccChainGeometry.ts'), `// Made by MccChainRender.mjs: where things are in the pictures, in millimetres.\n// Boxes are [left, top, right, bottom], bleed is the room around the drawing.\n\nexport const CHAIN = ${JSON.stringify(geometry, null, 1).replace(/\n\s+(?=[-\d\]])/g, ' ')};\n`);
} finally {
  await browser.close();
  server.close();
}
