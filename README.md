This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

## Getting Started

First, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

You can start editing the page by modifying `app/page.tsx`. The page auto-updates as you edit the file.

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to automatically optimize and load [Geist](https://vercel.com/font), a new font family for Vercel.

## Module store

`/modules` lists the Eurorack modules, `/modules/<slug>` sells one. Texts, specs and the download list are in
`lib/euro/products.ts`, the files in `public/downloads/<slug>/`, the Multi Mix signal flow in
`app/modules/[slug]/scenes.ts` (words) and `SignalFlowScenes.tsx` (drawings),
the MCC to DAW patch in `app/modules/[slug]/DawPatch.tsx`.

To add a module: an entry in `lib/euro/products.ts`, its files in `public/downloads/<slug>/`, its slug in the `/modules`
redirect of `next.config.ts`, and its 3D model and pictures (`app/modules/viewer`, `public/module-viewer`). When you change one of those files,
give it a new name with the version in `lib/euro/module-assets.ts`: browsers and the image optimizer keep the old one.

### Selling with Stripe

The cart is a drawer on every Eurorack page (`app/components/euro/Cart.tsx`) and payment is on Stripe Checkout.
Names and amounts at checkout come from Stripe: change a price there. The price IDs and the shipping rate are in
`lib/euro/stripe.ts`. A changed price is a new ID in Stripe, so replace it there too.

| Variable | Value |
|---|---|
| `STRIPE_SECRET_KEY` | Production: the live key. Anywhere else: the test key (`.env.local` on your computer). |
| `APP_ENV` | `production` in production only. It selects the live price IDs. |
| `STRIPE_WEBHOOK_SECRET` | For stock, see below. |

- A live key without `APP_ENV=production`, or a test key with it, closes the shop. The server log says so.
- Without a key the button is **Buy by email**: an order request to hello@breadmodular.com, prefilled.
- In test mode the prices of the Original Base module stand in for all modules.
- The site shows a new price or stock within about a minute. Checkout always asks Stripe.

### Stock

1. In Stripe, open the product and add the metadata `stock` with the units you have: `25`. Without it there is no limit,
   `0` is sold out. To restock, change the number.
2. Once: add a webhook in Stripe to `https://breadmodular.com/api/stripe-webhook` with the events
   `checkout.session.completed` and `checkout.session.async_payment_succeeded`, and put its signing secret in
   `STRIPE_WEBHOOK_SECRET`. **Without it paid orders do not count the stock down.**

The website writes `stock_orders` next to it: the last orders it counted. Stock is not held while someone pays, so two people
can buy the last unit at the same moment. A refund does not add the unit back.

Check the store with `npm run test:store` (Node 22.18 or newer).

### Before the first units ship

- [ ] Set the Stripe variables above, and `stock` for each module.
- [ ] Multi Mix: replace the USB IDs `1209:0005` and `1209:0006` in the firmware and bootloader. They are shared
      pid.codes test IDs, for development only.
- [ ] Multi Mix: measure the current it draws, then replace the estimate in its specs.
- [ ] MCC: measure the current it draws and add it to its specs.
- [ ] Update the texts under "Before you order" in `lib/euro/products.ts`.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.
