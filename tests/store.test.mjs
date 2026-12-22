import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { ORDER_EMAIL, getBuying, orderMailto, parseCheckoutUrl, parsePrice, storeEnvNames } from '../lib/euro/checkout.ts';
import { PRODUCTS, downloadUrl } from '../lib/euro/products.ts';
import { FLOW_VIEWS, levels } from '../lib/euro/multi-mix-flow.ts';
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
    assert.doesNotMatch(JSON.stringify([product, FLOW_VIEWS]), /prototype|untested|not (?:yet )?(?:a )?(?:tested|rated)/i, product.slug);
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

test('the signal flow follows the firmware: OUT = MAIN x (VOL + send x RETURN)', () => {
  const l = levels({ vol: 0.5, sendA: 0.5, sendB: 0, returnA: 0.5, returnB: 0, main: 0.5 });
  assert.deepEqual([l.dryOut, l.sendA, l.wetOut, l.out], [0.25, 0.25, 0.0625, 0.3125]);
  const closed = levels({ vol: 0, sendA: 1, sendB: 1, returnA: 1, returnB: 1, main: 1 });
  assert.equal(closed.sendA, 0, 'the sends are after VOL');
  assert.equal(closed.out, 0);
  const view = id => FLOW_VIEWS.find(v => v.id === id).paths({ vol: 0, sendA: 0, sendB: 0, returnA: 0, returnB: 0, main: 0 });
  assert.deepEqual(view('record'), { 'in-usb': 1, 'rtnA-usb': 1, 'rtnB-usb': 1 }, 'recorded before the knobs');
  assert.equal(view('play')['usb-usb1'], 1, 'no knob between the computer and USB 1');
});
