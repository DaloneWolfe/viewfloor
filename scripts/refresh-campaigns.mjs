#!/usr/bin/env node
/**
 * Refresh ViewFloor's campaign dataset from Content Rewards.
 *
 * Discovers live clipping campaigns at
 *   https://contentrewards.com/c/discover/clipping
 * and reads each brief at
 *   https://contentrewards.com/c/campaigns/<id>.md
 *
 * If the network, a rate limit, or a page-shape change blocks a useful
 * refresh, the current dataset is left in place. If that file is missing,
 * it is restored from the bundled snapshot in data/snapshot.json.
 *
 *   node scripts/refresh-campaigns.mjs
 *   node scripts/refresh-campaigns.mjs --max-pages 1 --limit 5 --out /tmp/viewfloor.json
 */
import { copyFileSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import {
  buildCampaign,
  datasetEnvelope,
  extractIdsFromMarkdownIndex,
  extractInitialCampaigns,
} from "./lib/campaigns.mjs";

const DISCOVER = "https://contentrewards.com/c/discover/clipping";
const USER_AGENT = "ViewFloorCampaignRefresh/1.0 (campaign research; respects rate limits)";

const args = process.argv.slice(2);

function option(name, fallback) {
  const index = args.indexOf(name);
  if (index === -1 || !args[index + 1] || args[index + 1].startsWith("--")) return fallback;
  return args[index + 1];
}

function hasFlag(name) {
  return args.includes(name);
}

if (hasFlag("--help")) {
  console.log(`Usage: node scripts/refresh-campaigns.mjs [options]

Options:
  --max-pages <n>     Discover pages to read (default 8)
  --limit <n>         Max campaign briefs to fetch (default: all)
  --concurrency <n>   Parallel brief downloads (default 3)
  --delay <ms>        Pause after each brief (default 180)
  --out <file>        Output JSON (default data/campaigns.json)
  --snapshot <file>   Bundled fallback (default data/snapshot.json)
  --allow-partial     Allow a limited run to overwrite the default dataset
  --dry-run           Parse and print a summary without writing
  --help              Show this help
`);
  process.exit(0);
}

const maxPages = Number(option("--max-pages", "8"));
const limit = Number(option("--limit", "0"));
const concurrency = Math.max(1, Number(option("--concurrency", "3")));
const delayMs = Math.max(0, Number(option("--delay", "180")));
const outPath = resolve(option("--out", "data/campaigns.json"));
const snapshotPath = resolve(option("--snapshot", "data/snapshot.json"));
const dryRun = hasFlag("--dry-run");
const allowPartial = hasFlag("--allow-partial");
const defaultOut = resolve("data/campaigns.json");

function sleep(ms) {
  return new Promise((resolveSleep) => setTimeout(resolveSleep, ms));
}

async function fetchText(url, accept) {
  const response = await fetch(url, {
    redirect: "follow",
    headers: {
      "user-agent": USER_AGENT,
      accept,
    },
    signal: AbortSignal.timeout(25000),
  });
  if (response.status === 404) {
    const error = new Error(`404 ${url}`);
    error.status = 404;
    throw error;
  }
  if (response.status === 429 || response.status === 503) {
    const error = new Error(`${response.status} ${url}`);
    error.status = response.status;
    throw error;
  }
  if (!response.ok) throw new Error(`${response.status} ${url}`);
  return response.text();
}

function loadSnapshot() {
  if (!existsSync(snapshotPath)) return null;
  try {
    const parsed = JSON.parse(readFileSync(snapshotPath, "utf8"));
    if (!Array.isArray(parsed.campaigns)) return null;
    return parsed;
  } catch {
    return null;
  }
}

function keepExisting(reason) {
  console.warn(`Refresh unavailable (${reason}).`);
  if (existsSync(outPath)) {
    console.warn(`Kept the existing dataset at ${outPath}.`);
    return;
  }
  if (!existsSync(snapshotPath)) {
    console.error("No bundled snapshot was available to fall back to.");
    process.exitCode = 1;
    return;
  }
  mkdirSync(dirname(outPath), { recursive: true });
  copyFileSync(snapshotPath, outPath);
  console.warn(`Restored the bundled snapshot to ${outPath}.`);
}

function writeDataset(dataset) {
  mkdirSync(dirname(outPath), { recursive: true });
  const temporary = `${outPath}.tmp`;
  writeFileSync(temporary, `${JSON.stringify(dataset, null, 2)}\n`);
  renameSync(temporary, outPath);
}

async function mapPool(items, worker) {
  const results = new Array(items.length);
  let cursor = 0;
  async function run() {
    while (cursor < items.length) {
      const index = cursor;
      cursor += 1;
      results[index] = await worker(items[index], index);
    }
  }
  await Promise.all(Array.from({ length: Math.min(worker ? concurrency : 1, items.length) }, () => run()));
  return results;
}

async function discoverListings() {
  const listings = [];
  const seen = new Set();
  let blocked = false;

  for (let page = 1; page <= maxPages; page += 1) {
    const url = page === 1 ? DISCOVER : `${DISCOVER}?page=${page}`;
    let html = "";
    try {
      html = await fetchText(url, "text/html,application/xhtml+xml");
    } catch (error) {
      if (page === 1) throw error;
      if (error.status === 404) break;
      blocked = true;
      console.warn(`Stopped at discover page ${page}: ${error.message}`);
      break;
    }

    let cards = [];
    try {
      cards = extractInitialCampaigns(html);
    } catch (error) {
      console.warn(`Could not parse discover page ${page}: ${error.message}`);
    }

    if (!cards.length) {
      try {
        const markdown = await fetchText(page === 1 ? `${DISCOVER}.md` : `${DISCOVER}.md?page=${page}`, "text/markdown,text/plain");
        const ids = extractIdsFromMarkdownIndex(markdown);
        cards = ids.map((id) => ({ id }));
      } catch (error) {
        if (page === 1 && !listings.length) throw error;
        break;
      }
    }

    let fresh = 0;
    for (const card of cards) {
      if (!card?.id || seen.has(card.id)) continue;
      seen.add(card.id);
      listings.push(card);
      fresh += 1;
    }
    console.log(`Discover page ${page}: ${fresh} new campaigns`);
    if (!fresh) break;
    await sleep(120);
  }

  return { listings, blocked };
}

async function main() {
  const partial = (limit > 0 && limit < 400) || maxPages < 6;
  if (partial && outPath === defaultOut && !allowPartial && !dryRun) {
    console.error("Refusing to overwrite data/campaigns.json with a partial refresh. Pass --out or --allow-partial.");
    process.exit(1);
  }

  let discovered;
  try {
    discovered = await discoverListings();
  } catch (error) {
    keepExisting(error.message || "discover failed");
    return;
  }

  let { listings } = discovered;
  if (limit > 0) listings = listings.slice(0, limit);
  if (listings.length < (limit > 0 ? 1 : 30)) {
    keepExisting(`only ${listings.length} campaigns were listed`);
    return;
  }

  const snapshot = loadSnapshot();
  const snapshotById = new Map((snapshot?.campaigns || []).map((campaign) => [campaign.id, campaign]));
  let failures = 0;
  let rateLimited = false;

  const built = await mapPool(listings, async (listing) => {
    const url = `https://contentrewards.com/c/campaigns/${listing.id}.md`;
    try {
      const markdown = await fetchText(url, "text/markdown, text/plain;q=0.9,*/*;q=0.8");
      await sleep(delayMs);
      return buildCampaign({ id: listing.id, markdown, listing });
    } catch (error) {
      failures += 1;
      if (error.status === 429 || error.status === 503) rateLimited = true;
      const cached = snapshotById.get(listing.id);
      if (cached) return { ...cached, fromSnapshot: true };
      console.warn(`Brief failed for ${listing.id}: ${error.message}`);
      await sleep(delayMs);
      return buildCampaign({ id: listing.id, markdown: "", listing });
    }
  });

  if (rateLimited && failures > built.length * 0.5) {
    keepExisting(`rate limited (${failures} of ${built.length} briefs failed)`);
    return;
  }
  if (failures > built.length * 0.5) {
    keepExisting(`${failures} of ${built.length} briefs failed`);
    return;
  }

  const filled = built.filter((campaign) => campaign.fromSnapshot).length;
  const today = new Date().toISOString().slice(0, 10);
  const dataset = datasetEnvelope(
    built.map(({ fromSnapshot, ...campaign }) => campaign),
    {
      source: filled > 0 || discovered.blocked ? "mixed" : "live",
      capturedAt: today,
      generatedAt: new Date().toISOString(),
    },
  );

  const withFloor = dataset.campaigns.filter((campaign) =>
    campaign.platforms.some((platform) => platform.minViews != null),
  ).length;
  console.log(
    `${dataset.source} dataset: ${dataset.campaigns.length} campaigns, ${withFloor} with a view floor, ${failures} briefs fell back (${filled} from snapshot).`,
  );

  if (dryRun) {
    console.log("Dry run — nothing written.");
    return;
  }
  writeDataset(dataset);
  console.log(`Wrote ${outPath}`);
}

main().catch((error) => {
  keepExisting(error.message || "unexpected error");
});
