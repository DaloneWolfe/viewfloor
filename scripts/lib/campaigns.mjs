/**
 * Shared parsers for Content Rewards campaign markdown and discover HTML.
 * Used by the snapshot normalizer and the live refresh script.
 */

const PLATFORM_ORDER = ["tiktok", "instagram", "youtube", "facebook", "x"];

const PLATFORM_NAMES = {
  tiktok: "TikTok",
  instagram: "Instagram",
  youtube: "YouTube",
  facebook: "Facebook",
  x: "X",
};

export function platformId(name) {
  const key = String(name || "")
    .toLowerCase()
    .replace(/\s+/g, "");
  if (key === "tiktok") return "tiktok";
  if (key === "instagram" || key === "ig" || key === "reels") return "instagram";
  if (key === "youtube" || key === "youtubeshorts" || key === "shorts") return "youtube";
  if (key === "facebook" || key === "fb") return "facebook";
  if (key === "x" || key === "twitter") return "x";
  return null;
}

export function unescapeText(value) {
  return String(value || "")
    .replace(/\\([&|\[\]()!#])/g, "$1")
    .replace(/[ \t]+/g, " ")
    .trim();
}

export function parseMoney(value) {
  if (value == null) return null;
  const cleaned = String(value).replace(/[$,\s]/g, "");
  if (!cleaned) return null;
  const number = Number(cleaned);
  return Number.isFinite(number) ? Math.round(number * 100) / 100 : null;
}

export function viewsFor(minPayout, rate) {
  if (minPayout == null || rate == null || rate <= 0) return null;
  const minCents = Math.round(minPayout * 100);
  const rateCents = Math.round(rate * 100);
  if (rateCents <= 0) return null;
  return Math.round((minCents / rateCents) * 1000);
}

function field(markdown, label) {
  const match = markdown.match(new RegExp(`^- ${label}:\\s*(.+)$`, "m"));
  return match ? match[1].trim() : null;
}

function cleanBrand(raw) {
  if (!raw) return "";
  const linked = raw.match(/\[([^\]]+)\]\(/);
  return unescapeText(linked ? linked[1] : raw);
}

function splitList(raw) {
  if (!raw) return [];
  return raw
    .split(",")
    .map((part) => unescapeText(part))
    .filter(Boolean);
}

function campaignType(model) {
  const text = (model || "").toLowerCase();
  if (text.includes("prize")) return "pool";
  if (text.includes("post")) return "perPost";
  if (text.includes("1,000") || text.includes("1000") || text.includes("view")) return "cpm";
  return null;
}

function parseUpTo(rateLine) {
  if (!rateLine) return null;
  const match = rateLine.match(/up to\s+\$([0-9,]+(?:\.\d+)?)/i);
  return match ? parseMoney(match[1]) : null;
}

function emptyPlatform(id) {
  return {
    id,
    name: PLATFORM_NAMES[id],
    ratePer1k: null,
    perPost: null,
    minPayout: null,
    maxPayout: null,
    rateVaries: false,
    minViews: null,
    minViewsEstimated: false,
  };
}

function parsePlatformLine(line, upToRate) {
  const match = line.match(/^- ([^:]+):\s*(.+)$/);
  if (!match) return null;
  const id = platformId(match[1]);
  if (!id) return null;
  const rest = match[2];
  const varies = /varies by audience country/i.test(rest);
  const perPostMatch = rest.match(/\$([0-9,]+(?:\.\d+)?)\s+per approved post/i);
  const rateMatch = rest.match(/\$([0-9,]+(?:\.\d+)?)\s+per 1,000 views/i);
  const minMatch = rest.match(/min payout\s+\$([0-9,]+(?:\.\d+)?)/i);
  const maxMatch = rest.match(/max payout\s+\$([0-9,]+(?:\.\d+)?)/i);
  const minPayout = minMatch ? parseMoney(minMatch[1]) : null;
  const maxPayout = maxMatch ? parseMoney(maxMatch[1]) : null;
  const perPost = perPostMatch ? parseMoney(perPostMatch[1]) : null;
  const fixedRate = rateMatch ? parseMoney(rateMatch[1]) : null;
  const ratePer1k = fixedRate ?? (varies ? upToRate : null);
  const estimated = Boolean(varies && ratePer1k != null && fixedRate == null);
  return {
    id,
    name: PLATFORM_NAMES[id],
    ratePer1k,
    perPost,
    minPayout,
    maxPayout,
    rateVaries: varies,
    minViews: viewsFor(minPayout, ratePer1k),
    minViewsEstimated: estimated && viewsFor(minPayout, ratePer1k) != null,
  };
}

export function parseMarkdown(markdown) {
  const text = String(markdown || "").replace(/\r\n/g, "\n");
  const model = field(text, "Payout model");
  const type = campaignType(model);
  const rateLine = field(text, "Rate");
  const upTo = parseUpTo(rateLine);
  const budgetRaw = field(text, "Budget");
  const leftRaw = field(text, "Budget left \\(estimate\\)");
  const prizeRaw = field(text, "Prize pool");
  const leftMatch = leftRaw ? leftRaw.match(/\$([0-9,]+(?:\.\d+)?)/) : null;
  const prizeMatch = prizeRaw ? prizeRaw.match(/\$([0-9,]+(?:\.\d+)?)/) : null;
  const budgetMatch = budgetRaw ? budgetRaw.match(/\$([0-9,]+(?:\.\d+)?)/) : null;

  const ratesIndex = text.indexOf("## Rates by platform");
  const ratesBody = ratesIndex >= 0 ? text.slice(ratesIndex).split("\n## ")[0] : "";
  const platforms = [];
  for (const line of ratesBody.split("\n")) {
    if (!line.startsWith("- ")) continue;
    const parsed = parsePlatformLine(line, upTo);
    if (parsed) platforms.push(parsed);
  }

  if (platforms.length === 0) {
    for (const name of splitList(field(text, "Platforms"))) {
      const id = platformId(name);
      if (id && !platforms.some((platform) => platform.id === id)) platforms.push(emptyPlatform(id));
    }
  }

  platforms.sort((a, b) => PLATFORM_ORDER.indexOf(a.id) - PLATFORM_ORDER.indexOf(b.id));

  const urlMatch = text.match(/https:\/\/contentrewards\.com\/c\/campaigns\/([a-f0-9-]{36})/i);
  const updatedMatch = text.match(/^Updated:\s*(\d{4}-\d{2}-\d{2})/m);

  return {
    id: urlMatch ? urlMatch[1] : null,
    title: unescapeText(field(text, "Campaign") || ""),
    brand: cleanBrand(field(text, "Brand")),
    status: field(text, "Status"),
    model,
    type,
    categories: splitList(field(text, "Categories")),
    platforms,
    budgetTotal: parseMoney(prizeMatch ? prizeMatch[1] : budgetMatch ? budgetMatch[1] : null),
    budgetLeft: leftMatch ? parseMoney(leftMatch[1]) : null,
    launched: field(text, "Launched"),
    updated: updatedMatch ? updatedMatch[1] : null,
    rateLine: rateLine ? unescapeText(rateLine) : null,
  };
}

function titlesSimilar(a, b) {
  const norm = (value) =>
    unescapeText(value)
      .toLowerCase()
      .replace(/\$+/g, "")
      .replace(/[^a-z0-9]+/g, " ")
      .trim();
  const left = norm(a);
  const right = norm(b);
  if (!left || !right) return true;
  if (left === right || left.includes(right) || right.includes(left)) return true;
  const stop = new Set(["the", "and", "for", "with", "per", "views", "clipping", "campaign", "clips"]);
  const tokens = (value) => value.split(" ").filter((word) => word.length > 2 && !stop.has(word));
  const leftTokens = new Set(tokens(left));
  const rightTokens = tokens(right);
  if (!rightTokens.length || !leftTokens.size) return false;
  const overlap = rightTokens.filter((word) => leftTokens.has(word)).length;
  return overlap >= Math.min(2, rightTokens.length);
}

function parseListingRate(label) {
  if (!label) return null;
  const clean = String(label).replace(/[⁦⁩]/g, "").replace(/\$\$/g, "$");
  const numbers = [...clean.matchAll(/([0-9]+(?:\.[0-9]+)?)/g)]
    .map((match) => Number(match[1]))
    .filter((number) => Number.isFinite(number));
  if (!numbers.length) return null;
  return { low: Math.min(...numbers), high: Math.max(...numbers), varies: numbers.length > 1 || clean.includes("–") || clean.includes("-") };
}

function listingPlatforms(listing) {
  const platforms = [];
  for (const name of listing?.platforms || []) {
    const id = platformId(name);
    if (id && !platforms.some((platform) => platform.id === id)) platforms.push(emptyPlatform(id));
  }
  platforms.sort((a, b) => PLATFORM_ORDER.indexOf(a.id) - PLATFORM_ORDER.indexOf(b.id));
  return platforms;
}

function safeUrl(value) {
  if (typeof value !== "string" || !value.startsWith("https://")) return null;
  return value;
}

export function rateLabelFor(type, platforms) {
  if (type === "pool") return "Prize pool";
  if (type === "perPost") {
    const amounts = platforms.map((platform) => platform.perPost).filter((amount) => amount != null);
    if (!amounts.length) return "Per post";
    const low = Math.min(...amounts);
    const high = Math.max(...amounts);
    return low === high ? `$${low.toFixed(2)}/post` : `$${low.toFixed(2)}–$${high.toFixed(2)}/post`;
  }
  const fixed = platforms.filter((platform) => platform.ratePer1k != null && !platform.rateVaries).map((platform) => platform.ratePer1k);
  const caps = platforms.filter((platform) => platform.rateVaries && platform.ratePer1k != null).map((platform) => platform.ratePer1k);
  if (!fixed.length && !caps.length) return "Rate unpublished";
  if (caps.length) {
    const top = Math.max(...fixed, ...caps);
    return `Up to $${top.toFixed(2)}/1K`;
  }
  const low = Math.min(...fixed);
  const high = Math.max(...fixed);
  return low === high ? `$${low.toFixed(2)}/1K` : `$${low.toFixed(2)}–$${high.toFixed(2)}/1K`;
}

export function buildCampaign({ id, markdown, listing }) {
  const parsed = markdown ? parseMarkdown(markdown) : null;
  const listTitle = unescapeText(listing?.title || "");
  const title = parsed?.title || listTitle || "Untitled campaign";
  const sameListing = titlesSimilar(title, listTitle);
  const type = parsed?.type || (listing?.type === "pool" || listing?.type === "perPost" || listing?.type === "cpm" ? listing.type : "cpm");

  let platforms = parsed?.platforms?.length ? parsed.platforms.map((platform) => ({ ...platform })) : listingPlatforms(listing);
  if (type === "cpm" && platforms.every((platform) => platform.ratePer1k == null && platform.minViews == null)) {
    const hinted = parseListingRate(listing?.ratePer1kLabel);
    if (hinted && !hinted.varies) {
      platforms = platforms.map((platform) => ({ ...platform, ratePer1k: hinted.high }));
    }
  }
  if (!platforms.length) platforms = listingPlatforms(listing);

  let budgetTotal = parsed?.budgetTotal ?? (Number.isFinite(listing?.budgetTotalRaw) ? Math.round(listing.budgetTotalRaw * 100) / 100 : null);
  let budgetLeft = parsed?.budgetLeft ?? (Number.isFinite(listing?.availableBudgetRaw) ? Math.round(listing.availableBudgetRaw * 100) / 100 : null);
  if (parsed?.budgetTotal != null && budgetLeft != null && budgetLeft > parsed.budgetTotal * 1.02) {
    budgetTotal = parsed.budgetTotal;
    budgetLeft = parsed.budgetLeft ?? parsed.budgetTotal;
  }

  const categories = parsed?.categories?.length
    ? parsed.categories
    : listing?.category
      ? [unescapeText(String(listing.category).replace(/&amp;/g, "&"))]
      : [];

  const brand = parsed?.brand || unescapeText(listing?.brand || "") || "Unknown brand";
  const searchParts = [title, brand, ...categories];
  if (sameListing && listTitle && listTitle.toLowerCase() !== title.toLowerCase()) searchParts.push(listTitle);

  const requiresApplication =
    typeof listing?.requiresApplication === "boolean" ? listing.requiresApplication : null;

  return {
    id,
    title,
    brand,
    status: parsed?.status || null,
    type,
    categories,
    platforms,
    rateLabel: rateLabelFor(type, platforms),
    budgetTotal,
    budgetLeft,
    requiresApplication,
    description: sameListing ? String(listing?.description || "").trim().slice(0, 800) : "",
    thumbnail: sameListing ? safeUrl(listing?.thumbnail) : null,
    avatar: safeUrl(listing?.avatar),
    verified: Boolean(listing?.isVerified),
    url: `https://contentrewards.com/c/campaigns/${id}`,
    launched: parsed?.launched || null,
    submissions: Number.isFinite(listing?.submissionCountRaw) ? listing.submissionCountRaw : null,
    creators: Number.isFinite(listing?.creatorCountRaw) ? listing.creatorCountRaw : null,
    search: searchParts.join(" ").toLowerCase(),
  };
}

/**
 * Pull the discover page's initialResults campaign array out of the Next.js
 * flight payload. Quotes are escaped as \" inside a JS string.
 */
export function extractInitialCampaigns(html) {
  const source = String(html || "");
  const escaped = source.indexOf('initialResults\\":');
  if (escaped >= 0) {
    const start = source.indexOf("[", escaped);
    if (start < 0) return [];
    return campaignsFromParsed(parseEscapedJsonArray(source, start));
  }
  const plain = source.indexOf('"initialResults":');
  if (plain < 0) return [];
  const start = source.indexOf("[", plain);
  if (start < 0) return [];
  return campaignsFromParsed(parsePlainJsonArray(source, start));
}

function campaignsFromParsed(parsed) {
  if (!Array.isArray(parsed) || !parsed.length) return [];
  if (parsed.some((page) => Array.isArray(page?.campaigns))) {
    return parsed.flatMap((page) => (Array.isArray(page?.campaigns) ? page.campaigns : [])).filter((campaign) => campaign && campaign.id);
  }
  if (parsed[0]?.id) return parsed.filter((campaign) => campaign && campaign.id);
  return [];
}

function parseEscapedJsonArray(html, start) {
  let depth = 0;
  let inString = false;
  let out = "";
  for (let i = start; i < html.length; i++) {
    const char = html[i];
    if (char === "\\") {
      const next = html[i + 1];
      if (next === '"') {
        out += '"';
        inString = !inString;
        i += 1;
        continue;
      }
      if (next === "\\") {
        out += "\\";
        i += 1;
        continue;
      }
      if (next === "n") {
        out += "\\n";
        i += 1;
        continue;
      }
      if (next === "r") {
        out += "\\r";
        i += 1;
        continue;
      }
      if (next === "t") {
        out += "\\t";
        i += 1;
        continue;
      }
      if (next === "u") {
        out += html.slice(i, i + 6);
        i += 5;
        continue;
      }
      if (next === "/") {
        out += "/";
        i += 1;
        continue;
      }
      out += next ?? "";
      i += 1;
      continue;
    }
    if (!inString) {
      if (char === "[" || char === "{") depth += 1;
      else if (char === "]" || char === "}") {
        depth -= 1;
        out += char;
        if (depth === 0) return JSON.parse(out);
        continue;
      }
    }
    out += char;
  }
  throw new Error("Could not find the end of the discover campaign JSON");
}

function parsePlainJsonArray(html, start) {
  let depth = 0;
  let inString = false;
  let escaped = false;
  for (let i = start; i < html.length; i++) {
    const char = html[i];
    if (inString) {
      if (escaped) escaped = false;
      else if (char === "\\") escaped = true;
      else if (char === '"') inString = false;
      continue;
    }
    if (char === '"') {
      inString = true;
      continue;
    }
    if (char === "[" || char === "{") depth += 1;
    else if (char === "]" || char === "}") {
      depth -= 1;
      if (depth === 0) return JSON.parse(html.slice(start, i + 1));
    }
  }
  throw new Error("Could not find the end of the discover campaign JSON");
}

export function extractIdsFromMarkdownIndex(markdown) {
  return [...String(markdown || "").matchAll(/campaigns\/([a-f0-9-]{36})/g)].map((match) => match[1]);
}

export function datasetEnvelope(campaigns, meta) {
  return {
    schemaVersion: 1,
    source: meta.source,
    capturedAt: meta.capturedAt,
    generatedAt: meta.generatedAt,
    feeRate: 0.1,
    campaignCount: campaigns.length,
    campaigns,
  };
}
