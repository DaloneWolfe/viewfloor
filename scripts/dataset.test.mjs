import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const dataset = JSON.parse(readFileSync(new URL("../data/campaigns.json", import.meta.url), "utf8"));
const snapshot = JSON.parse(readFileSync(new URL("../data/snapshot.json", import.meta.url), "utf8"));

test("bundled dataset matches the snapshot envelope", () => {
  assert.equal(dataset.schemaVersion, 1);
  assert.equal(dataset.source, "snapshot");
  assert.equal(dataset.capturedAt, "2026-12-19");
  assert.equal(dataset.feeRate, 0.1);
  assert.ok(dataset.campaignCount >= 500);
  assert.equal(dataset.campaignCount, dataset.campaigns.length);
  assert.equal(snapshot.campaignCount, dataset.campaignCount);
});

test("every campaign has an id, a content rewards url, and a consistent view floor", () => {
  const ids = new Set();
  const categories = new Set();
  for (const campaign of dataset.campaigns) {
    assert.match(campaign.id, /^[a-f0-9-]{36}$/);
    assert.equal(ids.has(campaign.id), false);
    ids.add(campaign.id);
    assert.equal(campaign.url, `https://contentrewards.com/c/campaigns/${campaign.id}`);
    assert.ok(campaign.title);
    assert.ok(campaign.brand);
    for (const category of campaign.categories) categories.add(category);
    for (const platform of campaign.platforms) {
      assert.match(platform.id, /^(tiktok|instagram|youtube|facebook|x)$/);
      if (platform.ratePer1k != null && platform.minPayout != null && platform.minViews != null) {
        const minCents = Math.round(platform.minPayout * 100);
        const rateCents = Math.round(platform.ratePer1k * 100);
        const expected = Math.round((minCents / rateCents) * 1000);
        assert.equal(platform.minViews, expected, `${campaign.title} ${platform.name}`);
      }
      if (!platform.rateVaries && platform.minViews != null) assert.equal(platform.minViewsEstimated, false);
      if (platform.rateVaries && platform.minViews != null) assert.equal(platform.minViewsEstimated, true);
    }
  }
  for (const name of ["Gaming", "Roblox", "Music", "Mobile App", "Streamer"]) {
    assert.equal(categories.has(name), true, name);
  }
});
