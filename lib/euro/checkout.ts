// How a module is bought. The hosted checkout link and the price come from the
// server's environment (README.md, "Module store"), so no payment link or
// amount is written in the code. Without a link the page offers an order by email.

export const ORDER_EMAIL = 'hello@breadmodular.com';

export interface Price {
  amount: string;     // "129.00", as configured
  currency: string;   // ISO 4217: "USD"
  text: string;       // "$129.00"
}

export interface Buying {
  checkout: { url: string; host: string } | null;
  price: Price | null;
}

type Env = Record<string, string | undefined>;

// usb-power-15w -> STORE_USB_POWER_15W_CHECKOUT_URL, STORE_USB_POWER_15W_PRICE
export function storeEnvNames(slug: string) {
  const key = `STORE_${slug.toUpperCase().replace(/[^A-Z0-9]+/g, '_')}`;
  return { checkoutUrl: `${key}_CHECKOUT_URL`, price: `${key}_PRICE` };
}

// Only an https link to a real host, without a user name or password in it
export function parseCheckoutUrl(value: string | undefined): Buying['checkout'] {
  if (!value?.trim()) return null;
  let url: URL;
  try {
    url = new URL(value.trim());
  } catch {
    return null;
  }
  if (url.protocol !== 'https:' || url.username || url.password || !url.hostname.includes('.')) return null;
  return { url: url.href, host: url.hostname.replace(/^www\./, '') };
}

// "USD 129" or "USD 129.00": the currency is never guessed
export function parsePrice(value: string | undefined): Price | null {
  const match = value?.trim().match(/^([A-Z]{3}) (\d{1,6}(?:\.\d{1,2})?)$/);
  if (!match || Number(match[2]) <= 0) return null;
  const [, currency, amount] = match;
  try {
    return { amount, currency, text: new Intl.NumberFormat('en-US', { style: 'currency', currency }).format(Number(amount)) };
  } catch {
    return null;
  }
}

export function getBuying(slug: string, env: Env = process.env): Buying {
  const names = storeEnvNames(slug);
  const buying = { checkout: parseCheckoutUrl(env[names.checkoutUrl]), price: parsePrice(env[names.price]) };
  // A typo must not go unnoticed: the page falls back, the server log says why
  if (env[names.checkoutUrl]?.trim() && !buying.checkout) console.warn(`${names.checkoutUrl} is not a valid https link: showing order by email.`);
  if (env[names.price]?.trim() && !buying.price) console.warn(`${names.price} is not like "USD 129.00": showing no price.`);
  return buying;
}

export function orderSubject(name: string): string {
  return `Order request: ${name}`;
}

export function orderText(name: string, price: Price | null): string {
  return [
    'Hello Bread Modular,',
    '',
    `I would like to order: ${name}`,
    ...(price ? [`Price on the website: ${price.text} ${price.currency}`] : []),
    'Quantity: 1',
    '',
    'My name:',
    'Ship to (city, postal code, country):',
    'Questions:',
    '',
    'Please send me the total with shipping, the availability and how to pay.',
  ].join('\n');
}

export function orderMailto(name: string, price: Price | null): string {
  const body = orderText(name, price).replace(/\n/g, '\r\n');
  return `mailto:${ORDER_EMAIL}?subject=${encodeURIComponent(orderSubject(name))}&body=${encodeURIComponent(body)}`;
}
