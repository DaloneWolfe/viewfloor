export type PlatformId = "tiktok" | "instagram" | "youtube" | "facebook" | "x";

export type PlatformTerms = {
  id: PlatformId;
  name: string;
  ratePer1k: number | null;
  perPost: number | null;
  minPayout: number | null;
  maxPayout: number | null;
  rateVaries: boolean;
  minViews: number | null;
  minViewsEstimated: boolean;
};

export type CampaignType = "cpm" | "pool" | "perPost";

export type Campaign = {
  id: string;
  title: string;
  brand: string;
  status: string | null;
  type: CampaignType;
  categories: string[];
  platforms: PlatformTerms[];
  rateLabel: string;
  budgetTotal: number | null;
  budgetLeft: number | null;
  requiresApplication: boolean | null;
  description: string;
  thumbnail: string | null;
  avatar: string | null;
  verified: boolean;
  url: string;
  launched: string | null;
  submissions: number | null;
  creators: number | null;
  search: string;
};

export type Dataset = {
  schemaVersion: number;
  source: "snapshot" | "live" | "mixed";
  capturedAt: string;
  generatedAt: string;
  feeRate: number;
  campaignCount: number;
  campaigns: Campaign[];
};

export type MinViewFilter = 500 | 1000 | 2000 | 5000 | "all";
export type SortKey = "budget" | "rate" | "minviews" | "fit";

export type Filters = {
  minViews: MinViewFilter;
  platform: PlatformId | "all";
  category: string;
  instant: boolean;
  query: string;
  sort: SortKey;
  myViews: number;
};

export type EarningState = "earn" | "below" | "pool" | "post" | "unknown" | "missing";

export type Earning = {
  state: EarningState;
  minViews: number | null;
  minViewsEstimated: boolean;
  ratePer1k: number | null;
  rateVaries: boolean;
  perPost: number | null;
  gross: number | null;
  net: number | null;
  capped: boolean;
  platformName: string | null;
  viewsShort: number;
};
