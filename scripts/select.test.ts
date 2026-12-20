import assert from "node:assert/strict";
import test from "node:test";
import {
  FREE_LIMIT,
  applyFilters,
  campaignsToCsv,
  defaultFilters,
  earningFor,
  parseFilters,
  underThousand,
  visibleCampaigns,
} from "../lib/select.ts";
import type { Campaign, Filters } from "../lib/types.ts";

function platform(
  id: Campaign["platforms"][number]["id"],
  name: string,
  rate: number | null,
  minPayout: number | null,
  minViews: number | null,
  extra: Partial<Campaign["platforms"][number]> = {},
): Campaign["platforms"][number] {
  return {
    id,
    name,
    ratePer1k: rate,
    perPost: null,
    minPayout,
    maxPayout: extra.maxPayout ?? null,
    rateVaries: extra.rateVaries ?? false,
    minViews,
    minViewsEstimated: extra.minViewsEstimated ?? false,
  };
}

function campaign(partial: Partial<Campaign> & Pick<Campaign, "id" | "title">): Campaign {
  return {
    brand: "Brand",
    status: "Accepting clips",
    type: "cpm",
    categories: ["Gaming"],
    platforms: [platform("tiktok", "TikTok", 2, 2, 1000)],
    rateLabel: "$2.00/1K",
    budgetTotal: 1000,
    budgetLeft: 500,
    requiresApplication: false,
    description: "",
    thumbnail: null,
    avatar: null,
    verified: false,
    url: `https://contentrewards.com/c/campaigns/${partial.id}`,
    launched: null,
    submissions: null,
    creators: null,
    search: `${partial.title} Brand Gaming`.toLowerCase(),
    ...partial,
  };
}

test("net payout subtracts the 10% fee and respects the max", () => {
  const hit = campaign({ id: "a", title: "Hit", budgetLeft: 900 });
  const earning = earningFor(hit, 1500, "all", 0.1);
  assert.equal(earning.state, "earn");
  assert.equal(earning.gross, 3);
  assert.equal(earning.net, 2.7);
  assert.equal(earning.platformName, "TikTok");

  const capped = campaign({
    id: "b",
    title: "Cap",
    platforms: [platform("youtube", "YouTube", 2, 2, 1000, { maxPayout: 3 })],
  });
  const atCap = earningFor(capped, 10000, "youtube", 0.1);
  assert.equal(atCap.gross, 3);
  assert.equal(atCap.net, 2.7);
  assert.equal(atCap.capped, true);
});

test("flags averages that sit under the view floor", () => {
  const hit = campaign({ id: "a", title: "Hit" });
  const earning = earningFor(hit, 800, "all", 0.1);
  assert.equal(earning.state, "below");
  assert.equal(earning.minViews, 1000);
  assert.equal(earning.viewsShort, 200);
  assert.equal(earning.net, null);
});

test("uses the best platform the clipper actually qualifies for", () => {
  const mixed = campaign({
    id: "m",
    title: "Mixed",
    platforms: [
      platform("tiktok", "TikTok", 1, 1, 1000),
      platform("youtube", "YouTube", 4, 8, 2000),
    ],
  });
  const at1500 = earningFor(mixed, 1500, "all", 0.1);
  assert.equal(at1500.state, "earn");
  assert.equal(at1500.platformName, "TikTok");
  assert.equal(at1500.net, 1.35);
  const at2500 = earningFor(mixed, 2500, "all", 0.1);
  assert.equal(at2500.platformName, "YouTube");
  assert.equal(at2500.net, 9);
});

test("min-view, platform, instant, category, and search filters combine", () => {
  const easy = campaign({ id: "easy", title: "Easy Music", categories: ["Music"], search: "easy music brand music" });
  const steep = campaign({
    id: "steep",
    title: "Steep",
    platforms: [platform("youtube", "YouTube", 1, 5, 5000)],
    search: "steep brand gaming",
    categories: ["Gaming"],
  });
  const apply = campaign({
    id: "apply",
    title: "Apply",
    requiresApplication: true,
    search: "apply brand gaming",
  });
  const pool = campaign({
    id: "pool",
    title: "Pool",
    type: "pool",
    platforms: [platform("tiktok", "TikTok", null, null, null)],
    search: "pool brand gaming",
    budgetLeft: 8000,
  });
  const all = [easy, steep, apply, pool];
  const filters: Filters = { ...defaultFilters(), minViews: 1000, platform: "tiktok", instant: true, query: "" };
  const matched = applyFilters(all, filters);
  assert.deepEqual(matched.map((item) => item.id), ["easy", "pool"]);

  const music = applyFilters(all, { ...filters, category: "Music", platform: "all", instant: false });
  assert.deepEqual(music.map((item) => item.id), ["easy"]);

  const searched = applyFilters(all, { ...defaultFilters(), minViews: "all", query: "STEEP" });
  assert.deepEqual(searched.map((item) => item.id), ["steep"]);
});

test("best fit ranks payable campaigns by net, then near misses", () => {
  const rich = campaign({ id: "rich", title: "Rich", budgetLeft: 100, platforms: [platform("tiktok", "TikTok", 4, 4, 1000)] });
  const thin = campaign({ id: "thin", title: "Thin", budgetLeft: 9000, platforms: [platform("tiktok", "TikTok", 1, 1, 1000)] });
  const close = campaign({ id: "close", title: "Close", budgetLeft: 50, platforms: [platform("tiktok", "TikTok", 3, 6, 2000)] });
  const far = campaign({ id: "far", title: "Far", budgetLeft: 50, platforms: [platform("tiktok", "TikTok", 3, 15, 5000)] });
  const ordered = applyFilters([far, close, thin, rich], { ...defaultFilters(), minViews: "all", sort: "fit", myViews: 1500 });
  assert.deepEqual(ordered.map((item) => item.id), ["rich", "thin", "close", "far"]);
});

test("free mode keeps the first 15 sorted matches", () => {
  const campaigns = Array.from({ length: 20 }, (_, index) =>
    campaign({ id: `c${index}`, title: `C${index}`, budgetLeft: index, search: `c${index} brand gaming` }),
  );
  const sorted = applyFilters(campaigns, { ...defaultFilters(), sort: "budget", minViews: "all" });
  const free = visibleCampaigns(sorted, false);
  const pro = visibleCampaigns(sorted, true);
  assert.equal(free.shown.length, FREE_LIMIT);
  assert.equal(free.hidden, 5);
  assert.equal(free.shown[0].id, "c19");
  assert.equal(pro.hidden, 0);
  assert.equal(pro.shown.length, 20);
});

test("free best-fit list keeps the closest misses visible", () => {
  const payable = Array.from({ length: 20 }, (_, index) =>
    campaign({
      id: `p${index}`,
      title: `P${index}`,
      budgetLeft: 1000 - index,
      platforms: [platform("tiktok", "TikTok", 2, 1, 500)],
      search: `p${index} brand gaming`,
    }),
  );
  const miss = campaign({
    id: "miss",
    title: "Miss",
    budgetLeft: 10,
    platforms: [platform("tiktok", "TikTok", 4, 8, 2000)],
    search: "miss brand gaming",
  });
  const filters: Filters = { ...defaultFilters(), minViews: "all", sort: "fit", myViews: 1500 };
  const sorted = applyFilters([...payable, miss], filters);
  const view = visibleCampaigns(sorted, false, filters);
  assert.equal(view.shown.length, FREE_LIMIT);
  assert.equal(view.shown.some((item) => item.id === "miss"), true);
  assert.equal(view.hidden, 6);
  assert.equal(earningFor(view.shown.find((item) => item.id === "miss")!, 1500, "all").state, "below");
});

test("1K alerts and CSV include the calculated floor", () => {
  const low = campaign({ id: "low", title: "Low" });
  const high = campaign({
    id: "high",
    title: "High",
    platforms: [platform("tiktok", "TikTok", 1, 5, 5000)],
    search: "high brand gaming",
  });
  const alerts = underThousand([low, high], { platform: "all", category: "", instant: false });
  assert.deepEqual(alerts.map((item) => item.id), ["low"]);
  const csv = campaignsToCsv([low], { ...defaultFilters(), myViews: 1500 });
  assert.match(csv, /1,000 views/);
  assert.match(csv, /2\.7/);
  assert.match(csv, /https:\/\/contentrewards.com\/c\/campaigns\/low/);
});

test("parseFilters defaults to ≤1K and 1,500 views", () => {
  const filters = parseFilters({});
  assert.equal(filters.minViews, 1000);
  assert.equal(filters.myViews, 1500);
  assert.equal(filters.sort, "fit");
  const custom = parseFilters({ min: "500", platform: "youtube", instant: "1", my: "800", sort: "budget", q: "roblox", cat: "Gaming" });
  assert.equal(custom.minViews, 500);
  assert.equal(custom.platform, "youtube");
  assert.equal(custom.instant, true);
  assert.equal(custom.myViews, 800);
  assert.equal(custom.sort, "budget");
  assert.equal(custom.query, "roblox");
  assert.equal(custom.category, "Gaming");
});
