#!/usr/bin/env node
/**
 * Build data/campaigns.json and data/snapshot.json from the Dec 19, 2026
 * Content Rewards row + listing snapshots.
 *
 *   node scripts/normalize-snapshot.mjs --rows rows.json --listing listing.json
 */
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { buildCampaign, datasetEnvelope } from "./lib/campaigns.mjs";

const args = process.argv.slice(2);

function option(name, fallback) {
  const index = args.indexOf(name);
  if (index === -1) return fallback;
  return args[index + 1];
}

const rowsPath = option("--rows", "");
const listingPath = option("--listing", "");
const outPath = resolve(option("--out", "data/campaigns.json"));
const snapshotPath = resolve(option("--snapshot", "data/snapshot.json"));

if (!rowsPath || !listingPath) {
  console.error("Usage: node scripts/normalize-snapshot.mjs --rows rows.json --listing listing.json");
  process.exit(1);
}

const rows = JSON.parse(readFileSync(resolve(rowsPath), "utf8"));
const listing = JSON.parse(readFileSync(resolve(listingPath), "utf8"));
const campaigns = [];
let missingBriefs = 0;
let droppedDescriptions = 0;

for (const row of rows) {
  const card = listing[row.id];
  if (!card) {
    console.warn(`No listing card for ${row.id}`);
    continue;
  }
  if (!row.md) missingBriefs += 1;
  const campaign = buildCampaign({
    id: row.id,
    markdown: row.md || "",
    listing: card,
  });
  if (row.md && card.description && !campaign.description) droppedDescriptions += 1;
  campaigns.push(campaign);
}

const dataset = datasetEnvelope(campaigns, {
  source: "snapshot",
  capturedAt: "2026-12-19",
  generatedAt: "2026-12-19T00:00:00.000Z",
});

mkdirSync(dirname(outPath), { recursive: true });
const json = `${JSON.stringify(dataset, null, 2)}\n`;
writeFileSync(outPath, json);
writeFileSync(snapshotPath, json);

const withFloor = campaigns.filter((campaign) =>
  campaign.platforms.some((platform) => platform.minViews != null),
).length;
console.log(
  `Wrote ${campaigns.length} campaigns (${withFloor} with a view floor, ${missingBriefs} briefs missing, ${droppedDescriptions} mismatched descriptions dropped)`,
);
console.log(outPath);
console.log(snapshotPath);
