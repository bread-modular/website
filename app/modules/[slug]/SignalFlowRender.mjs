// Makes the pictures of the Multi Mix workflows, public/images/multi-mix-flow/*.webp,
// and SignalFlowGeometry.ts: where the leads, knobs and screens are in them.
//
//   npm i --no-save playwright-core
//   node 'app/modules/[slug]/SignalFlowRender.mjs' [samples] [scenario ...]
//
// Run it from the root of the site. Needs a Chromium (CHROMIUM=path, or the one of
// Playwright). The scenes are in SignalFlowRenderScene.mjs; the modules in them are
// the models of the 3D viewer.

import { createServer } from 'node:http';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { extname, join, normalize } from 'node:path';
import { createRequire } from 'node:module';
import sharp from 'sharp';

const { chromium } = createRequire(process.env.PLAYWRIGHT ?? import.meta.url)('playwright-core');

const HERE = 'app/modules/[slug]', OUT = 'public/images/multi-mix-flow';
const VIEWS = ['local', 'record', 'sends', 'daw'];
const [samples = '160', ...only] = process.argv.slice(2);
const WIDTH = 1500;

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
  const size = await page.evaluate(async ([scene, width, count]) => {
    const studio = await import(scene);
    await studio.load('/public/module-viewer');
    window.studio = studio.createStudio(width, count);
    return { ...studio.SIZE, bleed: studio.BLEED };
  }, [`/${encodeURI(HERE)}/SignalFlowRenderScene.mjs`, WIDTH, Number(samples)]);

  mkdirSync(OUT, { recursive: true });
  const geometry = {};
  for (const view of VIEWS) {
    const made = await page.evaluate(name => window.studio.render(name), view);
    geometry[view] = made.geometry;
    if (only.length && !only.includes(view)) continue;
    for (const [name, url] of Object.entries(made.images)) {
      const image = sharp(Buffer.from(url.split(',')[1], 'base64'));
      const lines = name !== view;
      const { size: bytes } = await (lines ? image.resize(Math.round(WIDTH * 0.75)) : image).webp(lines ? { quality: 60, alphaQuality: 70 } : { quality: 86, alphaQuality: 90, effort: 6 }).toFile(join(OUT, `${name}.webp`));
      console.log(`${name}.webp ${(bytes / 1024).toFixed(0)} kB`);
    }
  }
  const first = geometry.local;
  const shared = { sources: first.sources, knobs: first.knobs, jacks: first.jacks, usb: first.usb };
  const views = Object.fromEntries(VIEWS.map(view => [view, Object.fromEntries(Object.entries(geometry[view]).filter(([key]) => !(key in shared)))]));
  const path = ([start, ...pieces]) => `M${start.join(' ')}${pieces.map(p => `C${p.join(' ')}`).join('')}`;
  for (const view of VIEWS) views[view].leads = Object.fromEntries(Object.entries(views[view].leads).map(([id, pieces]) => [id, path(pieces)]));
  writeFileSync(join(HERE, 'SignalFlowGeometry.ts'), `// Made by SignalFlowRender.mjs: where things are in the pictures, in millimetres.\n// Knobs and cones are [x, y, radius], boxes [left, top, right, bottom].\n\nexport const SIZE = ${JSON.stringify(size)};\n\nexport const MIX = ${JSON.stringify(shared, null, 1).replace(/\n\s+(?=[-\d\]])/g, ' ')};\n\nexport const VIEWS = ${JSON.stringify(views, null, 1).replace(/\n\s+(?=[-\d\]])/g, ' ')};\n`);
} finally {
  await browser.close();
  server.close();
}
