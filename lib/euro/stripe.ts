// The shop in Stripe: prices, shipping, stock and Checkout. Server only.
//
// Stock is a number in the metadata of the Stripe product ("stock"): the units
// left. A paid order counts it down (app/api/stripe-webhook). Without it the
// module is not limited.

import Stripe from 'stripe';
import { MAX_QUANTITY, cartLines, quantityProblem, toPrice, type Cart, type Offer, type Store } from './checkout.ts';
import { PRODUCTS, type ProductSlug } from './products.ts';

type Env = Record<string, string | undefined>;
type Mode = 'live' | 'test';

export const PRICE_IDS: Record<Mode, Record<ProductSlug, string>> = {
  live: {
    'usb-power-15w': 'price_1UphH2DOvwMyUDfcPbFMbzqA',
    'multi-mix': 'price_1UphJpDOvwMyUDfcy8kC7OEy',
    'mcc': 'price_1UphM3DOvwMyUDfc2diqfJ9D',
  },
  // The test prices of the Original Base module stand in: there are two, for three
  // modules. Names and amounts in test mode are not the real ones.
  test: {
    'usb-power-15w': 'price_1QyTNUDOvwMyUDfcWPMy3X6d',
    'multi-mix': 'price_1QyTNEDOvwMyUDfcGhoaTh51',
    'mcc': 'price_1QyTNUDOvwMyUDfcWPMy3X6d',
  },
};

export const SHIPPING_RATES: Record<Mode, string> = {
  live: 'shr_1QyQmRDOvwMyUDfcApXTHgQz',
  test: 'shr_1QyTRKDOvwMyUDfcNI3kuhdA',
};

const COUNTRIES: Stripe.Checkout.SessionCreateParams.ShippingAddressCollection.AllowedCountry[] = [
  'AC', 'AD', 'AE', 'AF', 'AG', 'AI', 'AL', 'AM', 'AO', 'AQ', 'AR', 'AT', 'AU', 'AW', 'AX', 'AZ', 'BA', 'BB', 'BD', 'BE',
  'BF', 'BG', 'BH', 'BI', 'BJ', 'BL', 'BM', 'BN', 'BO', 'BQ', 'BR', 'BS', 'BT', 'BV', 'BW', 'BY', 'BZ', 'CA', 'CD', 'CF',
  'CG', 'CH', 'CI', 'CK', 'CL', 'CM', 'CN', 'CO', 'CR', 'CV', 'CW', 'CY', 'CZ', 'DE', 'DJ', 'DK', 'DM', 'DO', 'DZ', 'EC',
  'EE', 'EG', 'EH', 'ER', 'ES', 'ET', 'FI', 'FJ', 'FK', 'FO', 'FR', 'GA', 'GB', 'GD', 'GE', 'GF', 'GG', 'GH', 'GI', 'GL',
  'GM', 'GN', 'GP', 'GQ', 'GR', 'GS', 'GT', 'GU', 'GW', 'GY', 'HK', 'HN', 'HR', 'HT', 'HU', 'ID', 'IE', 'IL', 'IM', 'IN',
  'IO', 'IQ', 'IS', 'IT', 'JE', 'JM', 'JO', 'JP', 'KE', 'KG', 'KH', 'KI', 'KM', 'KN', 'KR', 'KW', 'KY', 'KZ', 'LA', 'LB',
  'LC', 'LI', 'LK', 'LR', 'LS', 'LT', 'LU', 'LV', 'LY', 'MA', 'MC', 'MD', 'ME', 'MF', 'MG', 'MK', 'ML', 'MM', 'MN', 'MO',
  'MQ', 'MR', 'MS', 'MT', 'MU', 'MV', 'MW', 'MX', 'MY', 'MZ', 'NA', 'NC', 'NE', 'NG', 'NI', 'NL', 'NO', 'NP', 'NR', 'NU',
  'NZ', 'OM', 'PA', 'PE', 'PF', 'PG', 'PH', 'PK', 'PL', 'PM', 'PN', 'PR', 'PS', 'PT', 'PY', 'QA', 'RE', 'RO', 'RS', 'RU',
  'RW', 'SA', 'SB', 'SC', 'SD', 'SE', 'SG', 'SH', 'SI', 'SJ', 'SK', 'SL', 'SM', 'SN', 'SO', 'SR', 'SS', 'ST', 'SV', 'SX',
  'SZ', 'TA', 'TC', 'TD', 'TF', 'TG', 'TH', 'TJ', 'TK', 'TL', 'TM', 'TN', 'TO', 'TR', 'TT', 'TV', 'TW', 'TZ', 'UA', 'UG',
  'US', 'UY', 'UZ', 'VA', 'VC', 'VE', 'VG', 'VN', 'VU', 'WF', 'WS', 'XK', 'YE', 'YT', 'ZA', 'ZM', 'ZW', 'ZZ',
];

export interface Shop {
  stripe: Stripe;
  mode: Mode;
}

// null: no payments here, for lack of a key or because the key is for the other mode
export function getShop(env: Env = process.env): Shop | null {
  const key = env.STRIPE_SECRET_KEY?.trim();
  if (!key) return null;
  const mode: Mode = env.APP_ENV === 'production' ? 'live' : 'test';
  if (!key.includes(`_${mode}_`)) {
    console.error(`STRIPE_SECRET_KEY is not a ${mode} key, but APP_ENV asks for ${mode} mode: the shop is closed.`);
    return null;
  }
  return { stripe: new Stripe(key), mode };
}

// Units left, or null when the product has no limit
export function parseStock(product: Pick<Stripe.Product, 'id' | 'metadata'>): number | null {
  const value = product.metadata.stock?.trim();
  if (!value) return null;
  if (/^\d+$/.test(value)) return Number(value);
  // A typo must not sell units that may not exist
  console.error(`Stripe product ${product.id}: stock "${value}" is not a whole number. Showing it as sold out.`);
  return 0;
}

async function getProductOfPrice({ stripe }: Shop, priceId: string) {
  const price = await stripe.prices.retrieve(priceId, { expand: ['product'] });
  const product = price.product as Stripe.Product | Stripe.DeletedProduct;
  return { price, product: product.deleted ? null : product };
}

async function getOffer(shop: Shop, slug: ProductSlug): Promise<Offer | null> {
  const id = PRICE_IDS[shop.mode][slug];
  try {
    const { price, product } = await getProductOfPrice(shop, id);
    if (!price.active || !product?.active || price.type !== 'one_time' || !price.unit_amount) {
      console.error(`${slug}: Stripe price ${id} is archived, or not a one-time price.`);
      return null;
    }
    const stock = parseStock(product);
    return { price: toPrice(price.unit_amount, price.currency), left: stock === null ? null : Math.min(stock, MAX_QUANTITY) };
  } catch (error) {
    // One wrong ID closes one module. Anything else is a problem with Stripe.
    if (!(error instanceof Stripe.errors.StripeInvalidRequestError)) throw error;
    console.error(`${slug}: ${error.message}`);
    return null;
  }
}

export async function fetchStore(shop: Shop): Promise<Store> {
  const [rate, ...offers] = await Promise.all([
    shop.stripe.shippingRates.retrieve(SHIPPING_RATES[shop.mode]),
    ...PRODUCTS.map(({ slug }) => getOffer(shop, slug)),
  ]);
  return {
    offers: Object.fromEntries(PRODUCTS.flatMap(({ slug }, i) => offers[i] ? [[slug, offers[i]]] : [])),
    shipping: rate.fixed_amount ? toPrice(rate.fixed_amount.amount, rate.fixed_amount.currency) : null,
  };
}

// The address of a Stripe Checkout page, or what is wrong with the cart
export async function createCheckout(shop: Shop, cart: Cart, origin: string): Promise<{ url: string } | { problem: string }> {
  const lines = cartLines(cart);
  if (!lines.length) return { problem: 'Your cart is empty.' };

  const { offers } = await fetchStore(shop);
  for (const { product, quantity } of lines) {
    const problem = quantityProblem(offers[product.slug], quantity);
    if (problem) return { problem: `${product.name}: ${problem.toLowerCase()}.` };
  }

  const limited = lines.some(({ product }) => offers[product.slug]!.left !== null);
  const session = await shop.stripe.checkout.sessions.create({
    mode: 'payment',
    line_items: lines.map(({ product, quantity }) => ({ price: PRICE_IDS[shop.mode][product.slug], quantity })),
    success_url: `${origin}/checkout/success?session_id={CHECKOUT_SESSION_ID}`,
    cancel_url: `${origin}/checkout/canceled`,
    billing_address_collection: 'required',
    shipping_address_collection: { allowed_countries: COUNTRIES },
    shipping_options: [{ shipping_rate: SHIPPING_RATES[shop.mode] }],
    phone_number_collection: { enabled: true },
    customer_creation: 'always',
    custom_text: {
      shipping_address: { message: 'Please provide your complete shipping address for delivery.' },
      submit: { message: 'We\'ll process your order as soon as payment is confirmed.' },
    },
    // Stock is not held while someone pays, so do not leave the page open for a
    // day. 30 minutes is the least Stripe takes.
    ...(limited && { expires_at: Math.floor(Date.now() / 1000) + 31 * 60 }),
    metadata: {
      order_id: `order-${Date.now()}`,
      cart: JSON.stringify(cart),
    },
  });
  if (!session.url) throw new Error(`Checkout session ${session.id} has no address`);
  return { url: session.url };
}

// Takes a paid order off the stock. Stripe can send the same order again: the
// last orders are kept next to the number, written in the same update.
export async function countDownStock(shop: Shop, session: Stripe.Checkout.Session): Promise<void> {
  const cart = session.metadata?.cart;
  if (!cart || session.payment_status === 'unpaid') return;   // not from this shop, or not paid yet
  const order = typeof session.payment_intent === 'string' ? session.payment_intent : session.payment_intent?.id ?? session.id;

  const sold = new Map<string, number>();   // by price: test prices are shared
  for (const [slug, quantity] of Object.entries(JSON.parse(cart) as Cart)) {
    const id = PRICE_IDS[shop.mode][slug as ProductSlug];
    if (id) sold.set(id, (sold.get(id) ?? 0) + quantity);
  }
  for (const [priceId, quantity] of sold) {
    const { product } = await getProductOfPrice(shop, priceId);
    const stock = product && parseStock(product);
    if (!product || stock === null) continue;
    const counted = product.metadata.stock_orders?.split(' ') ?? [];
    if (counted.includes(order)) continue;
    if (quantity > stock) console.error(`${product.name}: order ${order} took ${quantity}, but only ${stock} were left.`);
    await shop.stripe.products.update(product.id, {
      metadata: {
        stock: String(Math.max(0, stock - quantity)),
        stock_orders: [order, ...counted].slice(0, 7).join(' '),   // a value has 500 characters at most
      },
    });
  }
}
