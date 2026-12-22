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

How a module is bought is set in the server's environment (in Vercel: Project Settings, Environment Variables):

| Variable | Example |
|---|---|
| `STORE_USB_POWER_15W_CHECKOUT_URL`, `STORE_MULTI_MIX_CHECKOUT_URL`, `STORE_MCC_CHECKOUT_URL` | `https://buy.stripe.com/...` |
| `STORE_USB_POWER_15W_PRICE`, `STORE_MULTI_MIX_PRICE`, `STORE_MCC_PRICE` | `USD 129.00` |

- All are optional. The checkout link is a page hosted by the payment provider (a Stripe Payment Link, for example).
  It must be `https`. With it, the button is **Buy now** and opens that page.
- Without a link the button is **Buy by email**: an order request to hello@breadmodular.com, prefilled.
- The price is a three letter currency code, a space and the amount. Use the same amount as the checkout page.
  Without it the page shows no price.
- A value that is not valid is ignored, and the server log says so.
- The pages are built ahead of time: **build and deploy again after a change**.

Check the store with `npm run test:store` (Node 22.18 or newer).

### Before the first units ship

- [ ] Set the checkout links and prices above, or keep the order by email and make sure hello@breadmodular.com is read.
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
