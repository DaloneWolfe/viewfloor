# ViewFloor

ViewFloor is a mobile-first finder for live [Content Rewards](https://contentrewards.com) clipping campaigns. It filters by the **minimum views required to get paid**, which the Content Rewards discover page does not.

Minimum views are `(minimum payout ÷ rate per 1,000 views) × 1,000`. When a campaign's rate varies by viewer country, the floor is marked as an estimate at the published top rate.

## Run

```bash
npm install
npm test
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

## Cloudflare Pages

The app is a static Next.js export. `app/page.tsx` does not read cookies or request data, so the build needs no Node server.

| Setting | Value |
| --- | --- |
| Build command | `npm run build` |
| Output directory | `out` |
| Environment variable | `NEXT_PUBLIC_WHOP_CHECKOUT_URL` |

Set `NEXT_PUBLIC_WHOP_CHECKOUT_URL` in the Pages project before the build. Next inlines it into the static files. A runtime-only variable will not show up.

The bundled dataset is a normalized snapshot captured on **Dec 19, 2026** (`data/campaigns.json`, with an identical fallback in `data/snapshot.json`). Twelve campaign briefs were missing from that capture, so those view floors stay unpublished until a refresh fills them in.

## Refresh live campaigns

```bash
npm run refresh
```

The script reads `https://contentrewards.com/c/discover/clipping` (and later pages) and each `https://contentrewards.com/c/campaigns/<id>.md` brief. If the network or a rate limit gets in the way, it keeps the dataset already on disk. If that file is missing, it restores `data/snapshot.json`.

Partial runs will not overwrite the app dataset unless you ask:

```bash
node scripts/refresh-campaigns.mjs --max-pages 1 --limit 5 --out /tmp/viewfloor.json
```

Rebuild the bundled snapshot from the original row and listing files with:

```bash
node scripts/normalize-snapshot.mjs --rows rows.json --listing listing.json
```

## Pro

The free view shows the top 15 matches, with full filtering and the earnings calculator. Pro is **$7/mo** and unlocks the rest of the list, CSV export, and an in-app daily alert for campaigns that pay at 1,000 views or fewer.

Set the checkout link at build time:

```bash
NEXT_PUBLIC_WHOP_CHECKOUT_URL=https://whop.com/checkout/... npm run build
```

Point Whop's return URL at `https://YOUR_DOMAIN/?whop=success`. The browser stores that unlock in a `viewfloor_pro` cookie. This build does not call the Whop API; add a webhook check before you treat that cookie as payment proof.

When `NEXT_PUBLIC_WHOP_CHECKOUT_URL` is not set, the header shows **Preview Pro**, and it starts **on** so the full list, CSV export, and 1K alerts are available immediately. Turn it off to review the free 15-campaign preview and the Pro unlock card. `?preview=0` or the saved toggle turns Preview Pro off.

## Disclaimer

Budgets, rates, and rules change daily. The calculator subtracts Content Rewards' 10% fee. Numbers are estimates. Read the campaign brief before posting.
