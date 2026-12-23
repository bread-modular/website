import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { ORDER_EMAIL, orderMailto, parseCart, quantityProblem, toPrice } from '../lib/euro/checkout.ts';
import { PRICE_IDS, SHIPPING_RATES, countDownStock, createCheckout, fetchStore, getShop } from '../lib/euro/stripe.ts';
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

// Stripe with these products by slug: { price, stock, orders, active }
function fakeShop(products, mode = 'live') {
  const sessions = [];
  const updates = [];
  const slugOf = id => Object.keys(products).find(slug => PRICE_IDS[mode][slug] === id);
  const stripe = {
    prices: {
      async retrieve(id) {
        const slug = slugOf(id);
        const { price = 12900, stock, orders, active = true } = products[slug] ?? {};
        const metadata = { ...(stock !== undefined && { stock }), ...(orders && { stock_orders: orders }) };
        return { active, type: 'one_time', unit_amount: price, currency: 'usd', product: { id: `prod_${slug}`, name: slug, active: true, metadata } };
      },
    },
    shippingRates: { async retrieve(id) { assert.equal(id, SHIPPING_RATES[mode]); return { fixed_amount: { amount: 1500, currency: 'usd' } }; } },
    products: {
      async update(id, { metadata }) {
        updates.push([id, metadata.stock]);
        Object.assign(products[id.slice(5)], { stock: metadata.stock, orders: metadata.stock_orders });
      },
    },
    checkout: { sessions: { async create(params) { sessions.push(params); return { id: 'cs_1', url: 'https://checkout.stripe.com/c/1' }; } } },
  };
  return { shop: { stripe, mode }, sessions, updates, products };
}

const quiet = t => t.mock.method(console, 'error', () => {});

test('live prices need APP_ENV=production and a live key, never one without the other', t => {
  quiet(t);
  assert.equal(getShop({}), null);
  assert.equal(getShop({ STRIPE_SECRET_KEY: 'sk_test_x' }).mode, 'test');
  assert.equal(getShop({ STRIPE_SECRET_KEY: 'sk_live_x', APP_ENV: 'production' }).mode, 'live');
  assert.equal(getShop({ STRIPE_SECRET_KEY: 'sk_live_x' }), null);
  assert.equal(getShop({ STRIPE_SECRET_KEY: 'sk_test_x', APP_ENV: 'production' }), null);
});

test('every module has its own live price, and a test price', () => {
  const live = PRODUCTS.map(({ slug }) => PRICE_IDS.live[slug]);
  assert.equal(new Set(live).size, PRODUCTS.length);
  for (const { slug } of PRODUCTS) {
    assert.match(PRICE_IDS.test[slug], /^price_/);
    assert.ok(!live.includes(PRICE_IDS.test[slug]), slug);
  }
});

test('amounts are written as Stripe counts them', () => {
  assert.deepEqual(toPrice(12950, 'usd'), { unit: 12950, amount: '129.50', currency: 'USD', text: '$129.50' });
  assert.equal(toPrice(5000, 'jpy').text, '¥5,000');
});

test('a cart from the browser holds only our modules, in whole numbers', () => {
  assert.deepEqual(parseCart({ mcc: 2 }), { mcc: 2 });
  for (const bad of [null, [], 'mcc', { nope: 1 }, { mcc: 0 }, { mcc: -1 }, { mcc: 1.5 }, { mcc: '2' }, { mcc: 11 }, { __proto__: null, constructor: 1 }]) {
    assert.equal(parseCart(bad), null, JSON.stringify(bad));
  }
});

test('stock limits what can be ordered', () => {
  const offer = left => ({ price: toPrice(100, 'usd'), left });
  assert.equal(quantityProblem(undefined, 1), 'Not available right now');
  assert.equal(quantityProblem(offer(null), 10), null);
  assert.equal(quantityProblem(offer(0), 1), 'Sold out');
  assert.equal(quantityProblem(offer(2), 2), null);
  assert.equal(quantityProblem(offer(2), 3), 'Only 2 left');
});

test('the store reads prices, shipping and stock from Stripe', async t => {
  quiet(t);
  const { shop } = fakeShop({ 'usb-power-15w': { price: 4900 }, 'multi-mix': { stock: '3' }, mcc: { active: false } });
  const store = await fetchStore(shop);
  assert.equal(store.shipping.text, '$15.00');
  assert.deepEqual(store.offers, {
    'usb-power-15w': { price: toPrice(4900, 'usd'), left: null },
    'multi-mix': { price: toPrice(12900, 'usd'), left: 3 },
  });
  for (const [stock, left] of [['250', 10], ['0', 0], ['ten', 0], ['-1', 0], ['', null]]) {
    assert.equal((await fetchStore(fakeShop({ mcc: { stock } }).shop)).offers.mcc.left, left, `stock "${stock}"`);
  }
});

test('checkout uses our prices and refuses more than the stock', async () => {
  const { shop, sessions } = fakeShop({ mcc: { stock: '2' }, 'multi-mix': {} });
  assert.deepEqual(await createCheckout(shop, {}, 'https://x.test'), { problem: 'Your cart is empty.' });
  assert.deepEqual(await createCheckout(shop, { mcc: 3 }, 'https://x.test'), { problem: 'MCC: only 2 left.' });
  assert.equal(sessions.length, 0);

  assert.deepEqual(await createCheckout(shop, { mcc: 2, 'multi-mix': 1 }, 'https://x.test'), { url: 'https://checkout.stripe.com/c/1' });
  const [session] = sessions;
  assert.deepEqual(session.line_items, [{ price: PRICE_IDS.live['multi-mix'], quantity: 1 }, { price: PRICE_IDS.live.mcc, quantity: 2 }]);
  assert.deepEqual(session.shipping_options, [{ shipping_rate: SHIPPING_RATES.live }]);
  assert.equal(session.success_url, 'https://x.test/checkout/success?session_id={CHECKOUT_SESSION_ID}');
  assert.ok(session.expires_at > Date.now() / 1000 + 30 * 60, 'Stripe wants 30 minutes or more');
  await createCheckout(shop, { 'multi-mix': 1 }, 'https://x.test');
  assert.equal(sessions[1].expires_at, undefined);
});

test('a paid order counts the stock down once', async t => {
  quiet(t);
  const { shop, updates, products } = fakeShop({ mcc: { stock: '5' }, 'multi-mix': {} });
  const order = (id, cart, payment_status = 'paid') => ({ id: `cs_${id}`, payment_intent: `pi_${id}`, payment_status, metadata: { cart: JSON.stringify(cart) } });
  await countDownStock(shop, order(1, { mcc: 2, 'multi-mix': 1 }));
  await countDownStock(shop, order(1, { mcc: 2, 'multi-mix': 1 }));   // sent again
  assert.deepEqual(updates, [['prod_mcc', '3']], 'Multi Mix has no limit');
  await countDownStock(shop, order(2, { mcc: 1 }, 'unpaid'));
  await countDownStock(shop, { id: 'cs_old', payment_status: 'paid', metadata: {} });
  assert.equal(products.mcc.stock, '3');
  for (let id = 3; id < 20; id++) await countDownStock(shop, order(id, { mcc: 1 }));
  assert.equal(products.mcc.stock, '0', 'never below zero');
  assert.ok(products.mcc.orders.startsWith('pi_19 pi_18 ') && 7 * 67 < 500);
});

test('test prices are shared by modules: both quantities count', async () => {
  const { shop, updates } = fakeShop({ 'usb-power-15w': { stock: '9' } }, 'test');
  await countDownStock(shop, { id: 'cs_1', payment_intent: 'pi_1', payment_status: 'paid', metadata: { cart: '{"mcc":1,"usb-power-15w":2}' } });
  assert.deepEqual(updates, [['prod_usb-power-15w', '6']]);
});

test('without Stripe a module is ordered by email, prefilled and with no price', () => {
  const link = new URL(orderMailto('Multi Mix'));
  assert.equal(link.protocol, 'mailto:');
  assert.equal(link.pathname, ORDER_EMAIL);
  assert.equal(link.searchParams.get('subject'), 'Order request: Multi Mix');
  const body = link.searchParams.get('body');
  assert.match(body, /I would like to order: Multi Mix\r\n/);
  assert.doesNotMatch(body, /Price|\$/);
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
