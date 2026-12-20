import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import test from "node:test";
import { buildCampaign, extractInitialCampaigns, parseMarkdown, viewsFor } from "./lib/campaigns.mjs";

const SAMSUNG = `# Samsung Galaxy Foldable Phone \\| ClippedIn Clipping Campaign
URL: https://contentrewards.com/c/campaigns/491167cf-de51-4f1a-aa8a-e2d5dd1b3dad
Updated: 2026-12-19

Samsung Galaxy Foldable Phone — ClippedIn campaign on TikTok, Instagram, YouTube.

## Campaign terms

- Campaign: Samsung Galaxy Foldable Phone Clipping Campaign
- Brand: [ClippedIn](<https://contentrewards.com/clippedin>)
- Status: Accepting clips
- Payout model: Pay per 1,000 views
- Rate: $2.00 per 1,000 views
- Platforms: TikTok, Instagram, YouTube
- Budget: $15,000.00
- Budget left (estimate): $9,536.22. Budget minus recorded spend.
- Launched: Dec 3, 2026
- Categories: Technology

## Rates by platform

- TikTok: $2.00 per 1,000 views; min payout $2.00; max payout $500.00
- Instagram: $2.00 per 1,000 views; min payout $2.00; max payout $500.00
- YouTube: $2.00 per 1,000 views; min payout $2.00; max payout $500.00

Amounts are before fees.
`;

const VARIES = `# TROLLHEIM
URL: https://contentrewards.com/c/campaigns/da1b48e8-d67c-43ad-8518-93ac6fa936f4
Updated: 2026-12-19

## Campaign terms

- Campaign: TROLLHEIM: GNOMES Clipping
- Brand: [ClipUp Official](<https://contentrewards.com/clipup-official>)
- Status: Accepting clips
- Payout model: Pay per 1,000 views
- Rate: Up to $2.00 per 1,000 views; varies by audience country
- Platforms: TikTok, Instagram, YouTube
- Budget: $6,000.00
- Budget left (estimate): $1,680.55. Budget minus recorded spend.
- Launched: Dec 5, 2026
- Categories: PC Gaming, Gaming

## Rates by platform

- TikTok: rate varies by audience country; min payout $4.00; max payout $600.00
- Instagram: rate varies by audience country; min payout $4.00; max payout $600.00
- YouTube: rate varies by audience country; min payout $2.00; max payout $600.00
`;

const POOL = `# Pool
URL: https://contentrewards.com/c/campaigns/664cc1b4-a1a3-41a1-b981-b7c1f869a03e
Updated: 2026-12-19

## Campaign terms

- Campaign: TerraGreen - Nature Pool Campaign (1 MONTH)
- Brand: [Clipping Culture](<https://contentrewards.com/clipping-culture>)
- Status: Accepting clips
- Payout model: Prize pool
- Platforms: TikTok, Instagram, YouTube
- Prize pool: $8,000.00, split by views
- Launched: Dec 9, 2026
- Categories: Entertainment
`;

const POST = `# Post
URL: https://contentrewards.com/c/campaigns/5ad699cd-7aed-44f7-9b57-489fdd6e2628
Updated: 2026-12-19

## Campaign terms

- Campaign: Superstore: Your Shop in One Link
- Brand: Supersto.re
- Status: Accepting clips
- Payout model: Pay per post
- Rate: $10.00 per approved post
- Platforms: TikTok, Instagram, YouTube
- Budget: $1,000.00
- Budget left (estimate): $1,000.00. Budget minus recorded spend.
- Categories: Business

## Rates by platform

- TikTok: $10.00 per approved post
- Instagram: $10.00 per approved post
- YouTube: $10.00 per approved post
`;

test("viewsFor uses minimum payout divided by the per-1K rate", () => {
  assert.equal(viewsFor(2, 2), 1000);
  assert.equal(viewsFor(3, 0.75), 4000);
  assert.equal(viewsFor(7.5, 0.3), 25000);
  assert.equal(viewsFor(1.2, 0.5), 2400);
});

test("parses a fixed CPM brief into a 1,000 view floor", () => {
  const parsed = parseMarkdown(SAMSUNG);
  assert.equal(parsed.title, "Samsung Galaxy Foldable Phone Clipping Campaign");
  assert.equal(parsed.brand, "ClippedIn");
  assert.equal(parsed.type, "cpm");
  assert.equal(parsed.budgetLeft, 9536.22);
  assert.equal(parsed.platforms.length, 3);
  for (const platform of parsed.platforms) {
    assert.equal(platform.ratePer1k, 2);
    assert.equal(platform.minPayout, 2);
    assert.equal(platform.minViews, 1000);
    assert.equal(platform.minViewsEstimated, false);
    assert.equal(platform.maxPayout, 500);
  }
});

test("estimates a view floor from the top country rate when pay varies", () => {
  const parsed = parseMarkdown(VARIES);
  const tiktok = parsed.platforms.find((platform) => platform.id === "tiktok");
  const youtube = parsed.platforms.find((platform) => platform.id === "youtube");
  assert.equal(tiktok.rateVaries, true);
  assert.equal(tiktok.minViews, 2000);
  assert.equal(tiktok.minViewsEstimated, true);
  assert.equal(youtube.minViews, 1000);
  assert.equal(parsed.categories.join(","), "PC Gaming,Gaming");
});

test("parses prize pools and per-post payouts", () => {
  const pool = parseMarkdown(POOL);
  assert.equal(pool.type, "pool");
  assert.equal(pool.budgetTotal, 8000);
  assert.equal(pool.platforms.map((platform) => platform.id).join(","), "tiktok,instagram,youtube");
  const post = parseMarkdown(POST);
  assert.equal(post.type, "perPost");
  assert.equal(post.brand, "Supersto.re");
  assert.equal(post.platforms[0].perPost, 10);
  assert.equal(post.platforms[0].minViews, null);
});

test("buildCampaign keeps the brief when the discover card was rewritten", () => {
  const campaign = buildCampaign({
    id: "c570e3c9-dcc9-49e5-932c-e4d48c5c8710",
    markdown: SAMSUNG.replace("491167cf-de51-4f1a-aa8a-e2d5dd1b3dad", "c570e3c9-dcc9-49e5-932c-e4d48c5c8710").replace(
      "Samsung Galaxy Foldable Phone Clipping Campaign",
      "$2,500 PATCHWRK 'Punch You' Sound Campaign",
    ),
    listing: {
      id: "c570e3c9-dcc9-49e5-932c-e4d48c5c8710",
      title: "ClippedIn's Hit Factory",
      brand: "ClippedIn",
      description: "12 sound campaigns from rising artists",
      availableBudgetRaw: 12727.62,
      budgetTotalRaw: 18000,
      requiresApplication: false,
      platforms: ["tiktok", "instagram"],
      type: "cpm",
    },
  });
  assert.equal(campaign.title, "$2,500 PATCHWRK 'Punch You' Sound Campaign");
  assert.equal(campaign.description, "");
  assert.equal(campaign.budgetLeft, 9536.22);
  assert.equal(campaign.requiresApplication, false);
});

test("extracts campaign cards from an escaped discover payload", () => {
  const data = [
    {
      campaigns: [
        {
          id: "491167cf-de51-4f1a-aa8a-e2d5dd1b3dad",
          title: "Samsung",
          description: "A\nB",
          availableBudgetRaw: 12.5,
        },
      ],
    },
  ];
  const embedded = JSON.stringify(data).replace(/\\/g, "\\\\").replace(/"/g, '\\"');
  const html = `<script>self.__next_f.push([1,"{\\"initialResults\\":${embedded}}"])</script>`;
  const cards = extractInitialCampaigns(html);
  assert.equal(cards.length, 1);
  assert.equal(cards[0].id, "491167cf-de51-4f1a-aa8a-e2d5dd1b3dad");
  assert.equal(cards[0].description, "A\nB");
  assert.equal(cards[0].availableBudgetRaw, 12.5);
});

test("extracts every result page embedded in one discover response", () => {
  const data = [
    { campaigns: [{ id: "491167cf-de51-4f1a-aa8a-e2d5dd1b3dad", title: "One" }] },
    { campaigns: [{ id: "da1b48e8-d67c-43ad-8518-93ac6fa936f4", title: "Two" }] },
  ];
  const embedded = JSON.stringify(data).replace(/\\/g, "\\\\").replace(/"/g, '\\"');
  const html = `<script>self.__next_f.push([1,"{\\"initialResults\\":${embedded}}"])</script>`;
  const cards = extractInitialCampaigns(html);
  assert.deepEqual(
    cards.map((card) => card.id),
    ["491167cf-de51-4f1a-aa8a-e2d5dd1b3dad", "da1b48e8-d67c-43ad-8518-93ac6fa936f4"],
  );
});

test("extracts campaigns from a saved discover page when one is present", () => {
  if (!existsSync("/tmp/cr-discover.html")) return;
  const html = readFileSync("/tmp/cr-discover.html", "utf8");
  const cards = extractInitialCampaigns(html);
  assert.ok(cards.length >= 90, `expected both embedded result pages, got ${cards.length}`);
  assert.match(cards[0].id, /^[a-f0-9-]{36}$/);
  assert.equal(typeof cards[0].availableBudgetRaw, "number");
  assert.equal(typeof cards[0].requiresApplication, "boolean");
});
