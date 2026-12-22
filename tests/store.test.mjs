import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { ORDER_EMAIL, getBuying, orderMailto, parseCheckoutUrl, parsePrice, storeEnvNames } from '../lib/euro/checkout.ts';
import { PRODUCTS, downloadUrl } from '../lib/euro/products.ts';
import { FIRMWARES } from '../lib/euro/firmwares.ts';
import { SCENES } from '../app/modules/[slug]/scenes.ts';
import { VIEWS } from '../app/modules/[slug]/SignalFlowGeometry.ts';
import { CHAIN } from '../app/modules/[slug]/MccChainGeometry.ts';
import { MIX, startDemo } from '../app/modules/[slug]/SignalFlowAudio.ts';
import settingsPage from '../app/firmwares/apps/multi-mix/markup.ts';
import nextConfig from '../next.config.ts';

const { pathToRegexp } = createRequire(import.meta.url)('next/dist/compiled/path-to-regexp');
const root = fileURLToPath(new URL('..', import.meta.url));

test('without configuration a module is ordered by email, with no price', () => {
  for (const { slug } of PRODUCTS) assert.deepEqual(getBuying(slug, {}), { checkout: null, price: null });
});

test('each module has its own checkout link and price', () => {
  assert.deepEqual(storeEnvNames('usb-power-15w'), { checkoutUrl: 'STORE_USB_POWER_15W_CHECKOUT_URL', price: 'STORE_USB_POWER_15W_PRICE' });
  const env = { STORE_MULTI_MIX_CHECKOUT_URL: ' https://pay.example.com/multi-mix ', STORE_MULTI_MIX_PRICE: 'USD 12.50' };
  assert.deepEqual(getBuying('multi-mix', env), {
    checkout: { url: 'https://pay.example.com/multi-mix', host: 'pay.example.com' },
    price: { amount: '12.50', currency: 'USD', text: '$12.50' },
  });
  assert.deepEqual(getBuying('usb-power-15w', env), { checkout: null, price: null });
});

test('only https links to a real host are a checkout', () => {
  for (const bad of [undefined, '', ' ', 'pay.example.com', 'http://pay.example.com', 'javascript:alert(1)', 'https://user:pw@pay.example.com', 'https://localhost/x', '/checkout']) {
    assert.equal(parseCheckoutUrl(bad), null, String(bad));
  }
});

test('a price needs a currency and a positive amount', () => {
  assert.equal(parsePrice('EUR 99').text, '€99.00');
  for (const bad of [undefined, '', '99', '$99', 'usd 99', 'USD 0', 'USD 0.00', 'USD -5', 'USD 9.999', 'USD 1,299', 'USD TBD']) {
    assert.equal(parsePrice(bad), null, String(bad));
  }
});

test('the order email is addressed, prefilled and makes up no amount', () => {
  const link = new URL(orderMailto('Multi Mix', null));
  assert.equal(link.protocol, 'mailto:');
  assert.equal(link.pathname, ORDER_EMAIL);
  assert.equal(link.searchParams.get('subject'), 'Order request: Multi Mix');
  const body = link.searchParams.get('body');
  assert.match(body, /I would like to order: Multi Mix\r\n/);
  assert.match(body, /Quantity: 1/);
  assert.doesNotMatch(body, /Price|\$/);
  assert.match(new URL(orderMailto('Multi Mix', parsePrice('USD 12.50'))).searchParams.get('body'), /Price on the website: \$12\.50 USD/);
});

test('old module links still go to the Original pages, the Eurorack ones do not', async () => {
  const redirects = await nextConfig.redirects();
  const target = path => {
    for (const { source, destination, permanent } of redirects) {
      const match = pathToRegexp(source).exec(path);
      if (match) return `${permanent ? 308 : 307} ${destination.replace(':path', match[1])}`;
    }
    return null;
  };
  const eurorack = PRODUCTS.map(({ slug }) => slug);
  for (const id of readdirSync(`${root}content/modules`).map(file => file.replace(/^[\d.]+-/, '').replace(/\.md$/, ''))) {
    if (eurorack.includes(id)) continue;   // MCC: the Eurorack module has the short address
    assert.equal(target(`/modules/${id}`), `308 /original/modules/${id}`);
  }
  assert.equal(target('/modules/16bit.md'), '308 /original/modules/16bit.md');
  assert.equal(target('/modules/mcc.md'), '308 /original/modules/mcc.md');
  assert.equal(target('/modules/a/b'), '308 /original/modules/a/b');
  assert.equal(target('/modules/multi-mixer'), '308 /original/modules/multi-mixer');
  assert.equal(target('/modules'), null);
  for (const { slug } of PRODUCTS) assert.equal(target(`/modules/${slug}`), null);
  assert.equal(target('/case'), '308 /eurorack-case');
});

test('no module is sold as a prototype or as untested', () => {
  for (const product of PRODUCTS) {
    assert.doesNotMatch(JSON.stringify([product, SCENES]), /prototype|untested|not (?:yet )?(?:a )?(?:tested|rated)/i, product.slug);
    assert.notEqual(product.status, '', 'leave the notice out instead');
  }
  const power = PRODUCTS.find(({ slug }) => slug === 'usb-power-15w');
  assert.match(power.status, /USB-C PD charger that offers 9 V/);
  assert.match(power.status, /Never connect it to a rack that has another power supply/);
});

test('every download is there, with the size and checksum of the release', () => {
  for (const product of PRODUCTS) {
    assert.ok(product.downloads.length > 0, `${product.slug} has no downloads`);
    const files = [...product.downloads, ...product.parts.flatMap(part => part.files)];
    assert.deepEqual(files.map(({ file }) => file).sort(), readdirSync(`${root}public/downloads/${product.slug}`).sort(), 'every file is linked');
    for (const download of files) {
      const path = `${root}public${downloadUrl(product, download.file)}`;
      assert.ok(existsSync(path), path);
      const data = readFileSync(path);
      assert.equal(data.length, download.bytes, download.file);
      assert.equal(createHash('sha256').update(data).digest('hex'), download.sha256, download.file);
    }
  }
});

const scene = id => SCENES.find(s => s.id === id);
const steps = (id, kind) => scene(id).steps.filter(step => step.kind === kind).map(({ text }) => text).join(' ');

test('the four workflows say what goes where', () => {
  assert.deepEqual(SCENES.map(({ id }) => id), ['local', 'record', 'sends', 'daw']);
  assert.equal(steps('local', 'midi'), '', 'no computer, no MIDI');
  assert.match(steps('record', 'audio'), /IN 1–4 record on tracks 1–4, each at full level, before VOL/);
  assert.match(steps('record', 'audio'), /RETURN A and B record on tracks 5 and 6/);
  assert.match(steps('record', 'midi'), /Knob positions record alongside the tracks, as MIDI CCs/);
  assert.match(steps('sends', 'audio'), /inputs reach the DAW, and record there/);
  assert.match(steps('sends', 'audio'), /outputs 3\/4 return/);
  assert.match(steps('daw', 'audio'), /outputs 1\/2 leave at the USB 1 and USB 2 jacks/);
});

test('MIDI control is something you map, not automatic', () => {
  assert.match(steps('sends', 'midi'), /Map the SEND knobs to your DAW’s sends/);
  assert.match(steps('daw', 'midi'), /Map the VOL CCs to its faders/);
  assert.match(steps('daw', 'midi'), /through MIDI IN and the same USB cable/);
  assert.deepEqual(scene('daw').mapping.map(({ sends }) => sends), ['CC 7, channels 1–4', 'CC 20–23, channel 2']);
});

test('what the computer plays on outputs 3/4 is never shown as recorded', () => {
  for (const { id, alt, steps } of SCENES) {
    const words = JSON.stringify([alt, steps]);
    if (id === 'record') assert.doesNotMatch(words, /outputs? 3/i);
    else assert.doesNotMatch(words, /tracks? (?:5|6)/i, id);
  }
  assert.match(scene('sends').alt, /not recorded again/);
});

test('USB Sends says to set both returns to USB, as the settings page names it', () => {
  assert.equal(scene('sends').note, 'In the firmware UI, set both returns to USB.');
  assert.ok(FIRMWARES.some(({ id }) => id === 'multi-mix'), '/firmwares/multi-mix');
  for (const name of ['A', 'B']) {
    const setting = settingsPage.split(`>Return ${name} source</span>`)[1]?.split('</div>')[0] ?? '';
    assert.deepEqual([...setting.matchAll(/<button [^>]*>(\w+)<\/button>/g)].map(match => match[1]), ['Jack', 'USB', 'Both']);
  }
});

test('the workflow pictures show one USB lead where a computer takes part, and the real patch', () => {
  const leads = Object.fromEntries(Object.entries(VIEWS).map(([id, view]) => [id, Object.keys(view.leads).sort()]));
  const inputs = ['in1', 'in2', 'in3', 'in4'];
  assert.deepEqual(leads, {
    local: [...inputs, 'main', 'returnA', 'returnB', 'sendA', 'sendB'],
    record: [...inputs, 'returnA', 'returnB', 'sendA', 'sendB', 'usb'],
    sends: [...inputs, 'main', 'mcc', 'usb'],
    daw: [...inputs, 'mcc', 'usb', 'usb1', 'usb2'],
  });
  for (const { id } of SCENES) assert.ok(existsSync(new URL(`../public/images/multi-mix-flow/${id}.webp`, import.meta.url)), id);
});

test('links in the workflows go to a module page', () => {
  const links = SCENES.flatMap(({ steps }) => steps.flatMap(({ link }) => link ?? []));
  assert.deepEqual(links, Array(2).fill({ href: '/modules/mcc', label: 'MCC' }), 'in USB Sends and Full DAW Mix');
  for (const { href } of links) assert.ok(PRODUCTS.some(({ slug }) => href === `/modules/${slug}`), href);
});

test('MCC is sold with its black blank panel, and up to three together', () => {
  const mcc = PRODUCTS.find(({ slug }) => slug === 'mcc');
  assert.equal(mcc.specs.find(({ label }) => label === 'Front panel').value, 'Black and blank, 3D printed, included');
  assert.match(mcc.specs.find(({ label }) => label === 'Chaining').value, /Up to 3, for 12 controls/);
  assert.doesNotMatch(JSON.stringify(mcc), /label+ed/i, 'there is no labelled panel to choose');
});

test('the MCC chain goes from each MIDI OUT to the next MIDI IN, and into Multi Mix', () => {
  const { holes } = JSON.parse(readFileSync(`${root}lib/euro/panels.json`, 'utf8')).mcc;
  const [midiIn, midiOut] = ['j1', 'j2'].map(id => holes.find(hole => hole.id === id));
  const mixIn = { x: 94.85, y: 67.9 };   // MIDI IN on the Multi Mix panel
  assert.ok(midiIn.x < midiOut.x);
  for (const [view, { mcc, mix, arrows }] of Object.entries(CHAIN)) {
    assert.ok(existsSync(`${root}public/images/mcc-chain/${view}.webp`), view);
    assert.equal(mcc.length, 3);
    assert.equal(arrows.length, 3);
    arrows.forEach((lead, i) => {
      const from = [mcc[i][0] + midiOut.x, mcc[i][1] + midiOut.y];
      const to = i < 2 ? [mcc[i + 1][0] + midiIn.x, mcc[i + 1][1] + midiIn.y] : [mix[0] + mixIn.x, mix[1] + mixIn.y];
      const away = ([x, y], [jx, jy]) => Math.hypot(x - jx, y - jy);
      assert.ok(away(lead[0], from) < 15, `${view} ${i} starts at MIDI OUT`);
      assert.ok(away(lead.at(-1), to) < 15, `${view} ${i} ends at MIDI IN`);
    });
  }
});

test('the Local Mix sound is wired like the firmware: sends after VOL, returns only into MAIN', t => {
  t.mock.timers.enable({ apis: ['setInterval', 'setTimeout'] });
  const nodes = [];
  const param = () => ({ value: 0, setValueAtTime() {}, linearRampToValueAtTime() {}, exponentialRampToValueAtTime() {}, setTargetAtTime(value) { this.value = value; } });
  const node = kind => {
    const made = { kind, to: [], connect(next) { this.to.push(next); }, start() {}, stop() {} };
    for (const name of ['gain', 'threshold', 'ratio', 'delayTime', 'frequency', 'Q', 'detune']) made[name] = param();
    nodes.push(made);
    return made;
  };
  let closed = false;
  const before = globalThis.AudioContext;
  t.after(() => { globalThis.AudioContext = before; });
  globalThis.AudioContext = class {
    currentTime = 0;
    sampleRate = 100;
    destination = node('out');
    async resume() {}
    async close() { closed = true; }
    createBuffer(channels, length) { return { getChannelData: () => new Float32Array(length) }; }
    createGain() { return node('gain'); }
    createDelay() { return node('delay'); }
    createConvolver() { return node('reverb'); }
    createBiquadFilter() { return node('filter'); }
    createDynamicsCompressor() { return node('limiter'); }
    createOscillator() { return node('source'); }
    createBufferSource() { return node('source'); }
  };

  const demo = startDemo();
  const find = kind => nodes.find(n => n.kind === kind);
  const into = target => nodes.filter(n => n.to.includes(target));
  const [main] = into(find('limiter'));
  const channels = into(main).filter(n => n.to.length === 3);
  assert.deepEqual(channels.map(n => n.gain.value), MIX.vol);
  assert.deepEqual(channels.map(n => n.to[1].gain.value), MIX.a);
  assert.deepEqual(channels.map(n => n.to[2].gain.value), MIX.b);
  for (const { to } of channels) {
    assert.deepEqual(to[1].to, [find('delay')]);
    assert.deepEqual(to[2].to, [find('reverb')]);
  }

  const returns = into(main).filter(n => !channels.includes(n));
  assert.deepEqual(returns.map(n => [n.gain.value, n.to.length]), [[0, 1], [0, 1]], 'closed at first, and only into MAIN');
  demo.setReturn('a', true);
  assert.deepEqual(returns.map(n => n.gain.value > 0), [true, false]);
  demo.stop();
  t.mock.timers.tick(200);
  assert.ok(closed, 'the audio is released');
});
