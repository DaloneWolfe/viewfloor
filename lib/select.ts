import type { Campaign, Earning, Filters, MinViewFilter, PlatformId, PlatformTerms, SortKey } from "./types";

export const FREE_LIMIT = 15;
export const DEFAULT_MY_VIEWS = 1500;
export const FEE_RATE = 0.1;

export const MIN_FILTERS: { id: MinViewFilter; label: string }[] = [
  { id: 500, label: "≤ 500" },
  { id: 1000, label: "≤ 1K" },
  { id: 2000, label: "≤ 2K" },
  { id: 5000, label: "≤ 5K" },
  { id: "all", label: "All" },
];

export const PLATFORM_FILTERS: { id: PlatformId | "all"; label: string }[] = [
  { id: "all", label: "All" },
  { id: "youtube", label: "YouTube" },
  { id: "tiktok", label: "TikTok" },
  { id: "instagram", label: "Instagram" },
  { id: "facebook", label: "Facebook" },
  { id: "x", label: "X" },
];

export const QUICK_CATEGORIES = ["Gaming", "Roblox", "Music", "Mobile App", "Streamer"];

export const SORTS: { id: SortKey; label: string }[] = [
  { id: "fit", label: "Best Fit for My Views" },
  { id: "budget", label: "Most Budget Left" },
  { id: "rate", label: "Highest Rate / 1K" },
  { id: "minviews", label: "Lowest Min Views" },
];

const MIN_VALUES = new Set(["500", "1000", "2000", "5000", "all"]);
const PLATFORMS = new Set(["all", "youtube", "tiktok", "instagram", "facebook", "x"]);
const SORT_KEYS = new Set(["budget", "rate", "minviews", "fit"]);

export function defaultFilters(): Filters {
  return {
    minViews: 1000,
    platform: "all",
    category: "",
    instant: false,
    query: "",
    sort: "fit",
    myViews: DEFAULT_MY_VIEWS,
  };
}

export function parseFilters(search: Record<string, string | string[] | undefined>): Filters {
  const read = (key: string) => {
    const value = search[key];
    return (Array.isArray(value) ? value[0] : value) ?? "";
  };
  const filters = defaultFilters();
  const min = read("min");
  if (MIN_VALUES.has(min)) filters.minViews = min === "all" ? "all" : (Number(min) as 500 | 1000 | 2000 | 5000);
  const platform = read("platform").toLowerCase();
  if (PLATFORMS.has(platform)) filters.platform = platform as Filters["platform"];
  const sort = read("sort");
  if (SORT_KEYS.has(sort)) filters.sort = sort as SortKey;
  const myRaw = read("my");
  if (myRaw !== "") {
    const my = Number(myRaw);
    if (Number.isFinite(my) && my >= 0 && my <= 1_000_000) filters.myViews = Math.round(my);
  }
  filters.category = read("cat").slice(0, 80);
  filters.instant = read("instant") === "1";
  filters.query = read("q").slice(0, 120);
  return filters;
}

export function filtersToQuery(filters: Filters, extra?: Record<string, string>): string {
  const params = new URLSearchParams();
  if (filters.minViews !== 1000) params.set("min", String(filters.minViews));
  if (filters.platform !== "all") params.set("platform", filters.platform);
  if (filters.category) params.set("cat", filters.category);
  if (filters.instant) params.set("instant", "1");
  if (filters.query) params.set("q", filters.query);
  if (filters.sort !== "fit") params.set("sort", filters.sort);
  if (filters.myViews !== DEFAULT_MY_VIEWS) params.set("my", String(filters.myViews));
  if (extra) {
    for (const [key, value] of Object.entries(extra)) {
      if (value) params.set(key, value);
    }
  }
  const query = params.toString();
  return query ? `?${query}` : "";
}

export function platformsFor(campaign: Campaign, platform: PlatformId | "all"): PlatformTerms[] {
  if (platform === "all") return campaign.platforms;
  return campaign.platforms.filter((item) => item.id === platform);
}

export function representativeRate(platforms: PlatformTerms[]): number | null {
  const rates = platforms.map((platform) => platform.ratePer1k).filter((rate): rate is number => rate != null);
  if (!rates.length) return null;
  return Math.max(...rates);
}

function roundMoney(value: number): number {
  return Math.round(value * 100) / 100;
}

function payout(platform: PlatformTerms, views: number, feeRate: number) {
  const rate = platform.ratePer1k ?? 0;
  let gross = (views / 1000) * rate;
  let capped = false;
  if (platform.maxPayout != null && gross > platform.maxPayout) {
    gross = platform.maxPayout;
    capped = true;
  }
  return { gross: roundMoney(gross), net: roundMoney(gross * (1 - feeRate)), capped };
}

export function earningFor(
  campaign: Campaign,
  myViews: number,
  platform: PlatformId | "all",
  feeRate = FEE_RATE,
): Earning {
  const views = Math.max(0, myViews);
  const relevant = platformsFor(campaign, platform);
  const blank: Earning = {
    state: "unknown",
    minViews: null,
    minViewsEstimated: false,
    ratePer1k: null,
    rateVaries: false,
    perPost: null,
    gross: null,
    net: null,
    capped: false,
    platformName: null,
    viewsShort: 0,
  };

  if (platform !== "all" && relevant.length === 0) return { ...blank, state: "missing" };

  if (campaign.type === "pool") {
    return { ...blank, state: "pool", platformName: relevant[0]?.name ?? null };
  }

  if (campaign.type === "perPost") {
    const paying = relevant.filter((item) => item.perPost != null);
    const options = (paying.length ? paying : relevant).slice();
    options.sort((a, b) => (b.perPost ?? 0) - (a.perPost ?? 0));
    const chosen = options[0];
    const perPost = chosen?.perPost ?? null;
    return {
      ...blank,
      state: "post",
      perPost,
      gross: perPost,
      net: perPost == null ? null : roundMoney(perPost * (1 - feeRate)),
      platformName: chosen?.name ?? null,
    };
  }

  const usable = relevant.filter((item) => item.ratePer1k != null || item.minViews != null);
  if (!usable.length) return blank;

  const qualifying = usable.filter(
    (item) => item.minViews != null && item.ratePer1k != null && views + 1e-9 >= item.minViews,
  );
  if (qualifying.length) {
    const scored = qualifying.map((item) => ({ item, ...payout(item, views, feeRate) }));
    scored.sort((a, b) => b.net - a.net);
    const best = scored[0];
    return {
      state: "earn",
      minViews: best.item.minViews,
      minViewsEstimated: best.item.minViewsEstimated,
      ratePer1k: best.item.ratePer1k,
      rateVaries: best.item.rateVaries,
      perPost: null,
      gross: best.gross,
      net: best.net,
      capped: best.capped,
      platformName: best.item.name,
      viewsShort: 0,
    };
  }

  const withFloor = usable.filter((item) => item.minViews != null);
  if (!withFloor.length) {
    return {
      ...blank,
      ratePer1k: representativeRate(usable),
      rateVaries: usable.some((item) => item.rateVaries),
    };
  }
  withFloor.sort((a, b) => a.minViews! - b.minViews! || Number(a.minViewsEstimated) - Number(b.minViewsEstimated));
  const floor = withFloor[0];
  return {
    state: "below",
    minViews: floor.minViews,
    minViewsEstimated: floor.minViewsEstimated,
    ratePer1k: floor.ratePer1k,
    rateVaries: floor.rateVaries,
    perPost: null,
    gross: null,
    net: null,
    capped: false,
    platformName: floor.name,
    viewsShort: Math.max(0, Math.ceil((floor.minViews ?? 0) - views)),
  };
}

export function matchesFilters(campaign: Campaign, filters: Filters): boolean {
  if (filters.platform !== "all" && !campaign.platforms.some((platform) => platform.id === filters.platform)) {
    return false;
  }
  if (filters.instant && campaign.requiresApplication !== false) return false;
  if (filters.category) {
    const wanted = filters.category.toLowerCase();
    if (!campaign.categories.some((category) => category.toLowerCase() === wanted)) return false;
  }
  const query = filters.query.trim().toLowerCase();
  if (query && !campaign.search.includes(query)) return false;
  const viewCap = filters.minViews;
  if (viewCap !== "all") {
    if (campaign.type === "pool" || campaign.type === "perPost") return true;
    const relevant = platformsFor(campaign, filters.platform);
    if (!relevant.some((platform) => platform.minViews != null && platform.minViews <= viewCap)) return false;
  }
  return true;
}

function minViewsKey(campaign: Campaign, platform: PlatformId | "all"): number {
  if (campaign.type === "pool" || campaign.type === "perPost") return 0;
  const floors = platformsFor(campaign, platform).filter((item) => item.minViews != null);
  if (!floors.length) return Number.POSITIVE_INFINITY;
  floors.sort((a, b) => a.minViews! - b.minViews! || Number(a.minViewsEstimated) - Number(b.minViewsEstimated));
  return floors[0].minViews! + (floors[0].minViewsEstimated ? 0.01 : 0);
}

function fitParts(campaign: Campaign, earning: Earning): [number, number, number] {
  if (earning.state === "earn") return [0, -(earning.net ?? 0), -(campaign.budgetLeft ?? 0)];
  if (earning.state === "post") return [1, -(earning.net ?? 0), -(campaign.budgetLeft ?? 0)];
  if (earning.state === "pool") return [2, -(campaign.budgetLeft ?? 0), 0];
  if (earning.state === "below") return [3, earning.viewsShort, -(campaign.budgetLeft ?? 0)];
  return [4, -(campaign.budgetLeft ?? 0), 0];
}

export function sortCampaigns(campaigns: Campaign[], filters: Filters, feeRate = FEE_RATE): Campaign[] {
  return campaigns
    .map((campaign, index) => ({
      campaign,
      index,
      earning: earningFor(campaign, filters.myViews, filters.platform, feeRate),
    }))
    .sort((a, b) => {
      if (filters.sort === "budget") {
        const delta = (b.campaign.budgetLeft ?? -1) - (a.campaign.budgetLeft ?? -1);
        if (delta) return delta;
      } else if (filters.sort === "rate") {
        const left = representativeRate(platformsFor(a.campaign, filters.platform));
        const right = representativeRate(platformsFor(b.campaign, filters.platform));
        const delta = (right ?? -1) - (left ?? -1);
        if (delta) return delta;
      } else if (filters.sort === "minviews") {
        const delta = minViewsKey(a.campaign, filters.platform) - minViewsKey(b.campaign, filters.platform);
        if (delta) return delta;
      } else {
        const left = fitParts(a.campaign, a.earning);
        const right = fitParts(b.campaign, b.earning);
        for (let i = 0; i < left.length; i += 1) {
          if (left[i] !== right[i]) return left[i] - right[i];
        }
      }
      const budget = (b.campaign.budgetLeft ?? -1) - (a.campaign.budgetLeft ?? -1);
      if (budget) return budget;
      const title = a.campaign.title.localeCompare(b.campaign.title);
      if (title) return title;
      return a.index - b.index;
    })
    .map((item) => item.campaign);
}

export function applyFilters(campaigns: Campaign[], filters: Filters, feeRate = FEE_RATE): Campaign[] {
  return sortCampaigns(
    campaigns.filter((campaign) => matchesFilters(campaign, filters)),
    filters,
    feeRate,
  );
}

export function summarize(campaigns: Campaign[], platform: PlatformId | "all") {
  let budget = 0;
  let rateSum = 0;
  let rateCount = 0;
  for (const campaign of campaigns) {
    if (campaign.budgetLeft != null) budget += campaign.budgetLeft;
    if (campaign.type !== "cpm") continue;
    const rate = representativeRate(platformsFor(campaign, platform));
    if (rate == null) continue;
    rateSum += rate;
    rateCount += 1;
  }
  return {
    count: campaigns.length,
    budget,
    avgRate: rateCount ? rateSum / rateCount : null,
  };
}

export function visibleCampaigns(campaigns: Campaign[], pro: boolean, filters?: Filters, feeRate = FEE_RATE) {
  if (pro) return { shown: campaigns, hidden: 0 };
  if (!filters || filters.sort !== "fit") {
    return {
      shown: campaigns.slice(0, FREE_LIMIT),
      hidden: Math.max(0, campaigns.length - FREE_LIMIT),
    };
  }

  const payable: Campaign[] = [];
  const misses: Campaign[] = [];
  const other: Campaign[] = [];
  for (const campaign of campaigns) {
    const state = earningFor(campaign, filters.myViews, filters.platform, feeRate).state;
    if (state === "earn" || state === "post" || state === "pool") payable.push(campaign);
    else if (state === "below") misses.push(campaign);
    else other.push(campaign);
  }

  const shown: Campaign[] = [];
  const used = new Set<string>();
  const take = (list: Campaign[], limit: number) => {
    for (const campaign of list) {
      if (shown.length >= limit) return;
      if (used.has(campaign.id)) continue;
      used.add(campaign.id);
      shown.push(campaign);
    }
  };
  // Keep the best payable campaigns up front, then the closest misses so the
  // under-minimum flag is still on screen in the free list.
  take(payable, Math.min(12, FREE_LIMIT));
  take(misses, FREE_LIMIT);
  take(payable, FREE_LIMIT);
  take(other, FREE_LIMIT);
  return { shown, hidden: Math.max(0, campaigns.length - shown.length) };
}

export function rateLabel(campaign: Campaign, platform: PlatformId | "all"): string {
  const relevant = platformsFor(campaign, platform);
  if (campaign.type === "pool") return "Prize pool";
  if (campaign.type === "perPost") {
    const amounts = relevant.map((item) => item.perPost).filter((amount): amount is number => amount != null);
    if (!amounts.length) return campaign.rateLabel || "Per post";
    const low = Math.min(...amounts);
    const high = Math.max(...amounts);
    return low === high ? `$${low.toFixed(2)}/post` : `$${low.toFixed(2)}–$${high.toFixed(2)}/post`;
  }
  const fixed = relevant.filter((item) => item.ratePer1k != null && !item.rateVaries).map((item) => item.ratePer1k!);
  const caps = relevant.filter((item) => item.rateVaries && item.ratePer1k != null).map((item) => item.ratePer1k!);
  if (!fixed.length && !caps.length) return campaign.rateLabel || "Rate unpublished";
  if (caps.length) return `Up to $${Math.max(...fixed, ...caps).toFixed(2)}/1K`;
  const low = Math.min(...fixed);
  const high = Math.max(...fixed);
  return low === high ? `$${low.toFixed(2)}/1K` : `$${low.toFixed(2)}–$${high.toFixed(2)}/1K`;
}

export function floorPresentation(campaign: Campaign, platform: PlatformId | "all") {
  if (campaign.type === "pool") {
    return { text: "No per-clip minimum", estimated: false, kind: "pool" as const, detail: null as string | null };
  }
  if (campaign.type === "perPost") {
    return { text: "No view minimum", estimated: false, kind: "post" as const, detail: null };
  }
  const relevant = platformsFor(campaign, platform).filter((item) => item.minViews != null);
  if (!relevant.length) {
    return { text: "Min views unpublished", estimated: false, kind: "unknown" as const, detail: null };
  }
  const low = Math.min(...relevant.map((item) => item.minViews!));
  const high = Math.max(...relevant.map((item) => item.minViews!));
  const atFloor = relevant.filter((item) => item.minViews === low);
  const estimated = atFloor.every((item) => item.minViewsEstimated);
  const text =
    low === high
      ? `${low.toLocaleString("en-US")} views`
      : `${low.toLocaleString("en-US")}–${high.toLocaleString("en-US")} views`;
  const distinct = new Set(relevant.map((item) => item.minViews));
  const detail =
    distinct.size > 1
      ? relevant
          .map((item) => `${item.name} ${item.minViewsEstimated ? "≈" : ""}${item.minViews!.toLocaleString("en-US")}`)
          .join(" · ")
      : null;
  return { text, estimated, kind: "views" as const, detail };
}

export function underThousand(campaigns: Campaign[], filters: Pick<Filters, "platform" | "category" | "instant">) {
  return campaigns.filter((campaign) => {
    if (campaign.type !== "cpm") return false;
    if (filters.instant && campaign.requiresApplication !== false) return false;
    if (filters.category && !campaign.categories.some((category) => category.toLowerCase() === filters.category.toLowerCase())) {
      return false;
    }
    return platformsFor(campaign, filters.platform).some((platform) => platform.minViews != null && platform.minViews <= 1000);
  });
}

export function campaignsToCsv(campaigns: Campaign[], filters: Filters, feeRate = FEE_RATE): string {
  const headers = [
    "title",
    "brand",
    "url",
    "type",
    "categories",
    "platforms",
    "min_views",
    "min_views_estimated",
    "rate",
    "budget_left",
    "requires_application",
    "my_views",
    "qualifies",
    "est_net",
    "platform_used",
  ];
  const lines = [headers.join(",")];
  for (const campaign of campaigns) {
    const earning = earningFor(campaign, filters.myViews, filters.platform, feeRate);
    const floor = floorPresentation(campaign, filters.platform);
    const row = [
      campaign.title,
      campaign.brand,
      campaign.url,
      campaign.type,
      campaign.categories.join("; "),
      campaign.platforms.map((platform) => platform.name).join("; "),
      floor.kind === "views" ? floor.text : "",
      floor.estimated ? "yes" : "no",
      rateLabel(campaign, filters.platform),
      campaign.budgetLeft ?? "",
      campaign.requiresApplication == null ? "" : campaign.requiresApplication ? "yes" : "no",
      filters.myViews,
      earning.state === "earn" || earning.state === "post" || earning.state === "pool" ? "yes" : "no",
      earning.net ?? "",
      earning.platformName ?? "",
    ];
    lines.push(row.map(csvCell).join(","));
  }
  return `\uFEFF${lines.join("\n")}`;
}

function csvCell(value: string | number | boolean | null): string {
  const text = value == null ? "" : String(value);
  if (/[",\n]/.test(text)) return `"${text.replace(/"/g, '""')}"`;
  return text;
}
