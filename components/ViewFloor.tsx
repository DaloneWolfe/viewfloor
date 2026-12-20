"use client";

import { useEffect, useLayoutEffect, useMemo, useState } from "react";
import { CampaignCard } from "./CampaignCard";
import { accessQuery, cleanCheckoutUrl, resolveAccess } from "../lib/access";
import { formatCaptured, formatCompactMoney, platformLabel } from "../lib/format";
import {
  MIN_FILTERS,
  PLATFORM_FILTERS,
  QUICK_CATEGORIES,
  SORTS,
  applyFilters,
  campaignsToCsv,
  defaultFilters,
  earningFor,
  filtersToQuery,
  parseFilters,
  summarize,
  underThousand,
  visibleCampaigns,
} from "../lib/select";
import type { Dataset, Filters, MinViewFilter, PlatformId, SortKey } from "../lib/types";

const VIEW_PRESETS = [500, 1000, 1500, 5000, 10000];

const checkoutUrl = cleanCheckoutUrl(process.env.NEXT_PUBLIC_WHOP_CHECKOUT_URL);

function writeCookie(name: string, value: string) {
  document.cookie = `${name}=${value}; Max-Age=31536000; Path=/; SameSite=Lax`;
}

function readCookie(name: string) {
  const match = document.cookie.match(new RegExp(`(?:^|; )${name}=([^;]*)`));
  return match ? decodeURIComponent(match[1]) : "";
}

function readSearch() {
  return Object.fromEntries(new URLSearchParams(window.location.search));
}

export function ViewFloor({ dataset }: { dataset: Dataset }) {
  const [filters, setFilters] = useState(defaultFilters());
  const [draftViews, setDraftViews] = useState(String(defaultFilters().myViews));
  const [previewOn, setPreviewOn] = useState(!checkoutUrl);
  const [proOn, setProOn] = useState(false);
  const [booted, setBooted] = useState(false);
  const [muted, setMuted] = useState(false);
  const [seenIds, setSeenIds] = useState<string[] | null>(null);

  const pro = checkoutUrl ? proOn : previewOn;
  const feeRate = dataset.feeRate || 0.1;

  useLayoutEffect(() => {
    const search = readSearch();
    const nextFilters = parseFilters(search);
    const access = resolveAccess({
      checkoutUrl,
      previewParam: search.preview ?? "",
      previewCookie: readCookie("viewfloor_preview"),
      whopParam: search.whop ?? "",
      proCookie: readCookie("viewfloor_pro"),
    });
    setFilters(nextFilters);
    setPreviewOn(access.previewOn);
    setProOn(access.proOn);
    if (checkoutUrl && access.proOn) writeCookie("viewfloor_pro", "1");
    setBooted(true);
  }, []);

  useEffect(() => {
    try {
      const raw = localStorage.getItem("viewfloor.seen1k");
      setSeenIds(raw ? (JSON.parse(raw) as string[]) : []);
    } catch {
      setSeenIds([]);
    }
    setMuted(localStorage.getItem("viewfloor.alertMuted") === "1");
  }, []);

  useEffect(() => {
    setDraftViews(String(filters.myViews));
  }, [filters.myViews]);

  useEffect(() => {
    if (!booted) return;
    const next = filtersToQuery(filters, accessQuery(checkoutUrl, previewOn));
    const desired = `${window.location.pathname}${next}`;
    if (`${window.location.pathname}${window.location.search}` !== desired) {
      window.history.replaceState(null, "", desired);
    }
  }, [filters, previewOn, booted]);

  useEffect(() => {
    const onPop = () => {
      const search = readSearch();
      setFilters(parseFilters(search));
      const access = resolveAccess({
        checkoutUrl,
        previewParam: search.preview ?? "",
        previewCookie: readCookie("viewfloor_preview"),
        whopParam: search.whop ?? "",
        proCookie: readCookie("viewfloor_pro"),
      });
      setPreviewOn(access.previewOn);
      if (checkoutUrl) setProOn(access.proOn);
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  const categories = useMemo(() => {
    const counts = new Map<string, number>();
    for (const campaign of dataset.campaigns) {
      for (const category of campaign.categories) counts.set(category, (counts.get(category) ?? 0) + 1);
    }
    return [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  }, [dataset.campaigns]);

  const filtered = useMemo(
    () => applyFilters(dataset.campaigns, filters, feeRate),
    [dataset.campaigns, filters, feeRate],
  );
  const summary = useMemo(() => summarize(filtered, filters.platform), [filtered, filters.platform]);
  const { shown, hidden } = visibleCampaigns(filtered, pro, filters, feeRate);
  const alerts = useMemo(
    () => underThousand(dataset.campaigns, filters),
    [dataset.campaigns, filters],
  );
  const freshAlerts = seenIds ? alerts.filter((campaign) => !seenIds.includes(campaign.id)).length : null;

  function patch(partial: Partial<Filters>) {
    setFilters((current) => ({ ...current, ...partial }));
  }

  function setMyViews(value: number) {
    const next = Math.max(0, Math.min(1_000_000, Math.round(value)));
    patch({ myViews: next });
    setDraftViews(String(next));
  }

  function setPreview(on: boolean) {
    setPreviewOn(on);
    writeCookie("viewfloor_preview", on ? "1" : "0");
  }

  function downloadCsv() {
    const csv = campaignsToCsv(filtered, filters, feeRate);
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `viewfloor-${dataset.capturedAt}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  }

  function markAlertsSeen() {
    const ids = alerts.map((campaign) => campaign.id);
    setSeenIds(ids);
    localStorage.setItem("viewfloor.seen1k", JSON.stringify(ids));
  }

  function toggleMute() {
    const next = !muted;
    setMuted(next);
    localStorage.setItem("viewfloor.alertMuted", next ? "1" : "0");
  }

  const quickCategories = QUICK_CATEGORIES.filter((name) => categories.some(([category]) => category === name));
  const sourceLabel =
    dataset.source === "snapshot"
      ? `${formatCaptured(dataset.capturedAt)} snapshot`
      : `Updated ${formatCaptured(dataset.capturedAt)} from Content Rewards`;
  const dirty =
    filters.minViews !== 1000 ||
    filters.platform !== "all" ||
    filters.category !== "" ||
    filters.instant ||
    filters.query !== "" ||
    filters.sort !== "fit" ||
    filters.myViews !== 1500;

  return (
    <div className="page">
      <a className="skip" href="#results">
        Skip to campaigns
      </a>
      <header className="topbar">
        <a className="logo" href="/">
          <svg className="mark" viewBox="0 0 32 32" aria-hidden="true">
            <rect width="32" height="32" rx="9" fill="#171b14" />
            <path d="M7 23.5h18" stroke="#d6ff4a" strokeWidth="2.4" strokeLinecap="round" />
            <path d="M9 23V15M14 23V11M19 23V7M24 23V13" stroke="#f6f3ec" strokeWidth="2.4" strokeLinecap="round" />
          </svg>
          ViewFloor
        </a>
        <p className="tag">Content Rewards campaign finder</p>
        {checkoutUrl ? (
          pro ? (
            <span className="prochip">Pro</span>
          ) : (
            <a className="protoggle" href={checkoutUrl} target="_blank" rel="noopener noreferrer">
              Pro · $7/mo
            </a>
          )
        ) : (
          <button
            type="button"
            className="protoggle"
            aria-pressed={previewOn}
            data-testid="preview-pro"
            onClick={() => setPreview(!previewOn)}
          >
            {previewOn ? "Pro preview on" : "Preview Pro"}
          </button>
        )}
      </header>

      <main className="shell">
        <form className="panel" onSubmit={(event) => event.preventDefault()}>
          <div className="lede">
            <h1>Campaigns that pay at your view count.</h1>
            <p>Filter live clipping campaigns by the minimum views Content Rewards doesn&apos;t list.</p>
          </div>

          <div className="field">
            <div className="field-label">
              <label htmlFor="my-views">My avg views per Short</label>
              <strong className="views-readout">{filters.myViews.toLocaleString("en-US")}</strong>
            </div>
            <input
              id="my-views-range"
              type="range"
              min={0}
              max={20000}
              step={50}
              value={Math.min(20000, filters.myViews)}
              aria-label="Average views slider"
              aria-valuetext={`${filters.myViews} views`}
              onChange={(event) => setMyViews(Number(event.target.value))}
            />
            <div className="views-row">
              <div className="scroller" role="group" aria-label="View presets">
                {VIEW_PRESETS.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    className="pill mini"
                    aria-pressed={filters.myViews === preset}
                    onClick={() => setMyViews(preset)}
                  >
                    {preset >= 1000 ? `${preset / 1000}K` : preset}
                  </button>
                ))}
              </div>
              <input
                id="my-views"
                className="text views-input"
                inputMode="numeric"
                type="number"
                min={0}
                max={1000000}
                value={draftViews}
                onChange={(event) => {
                  setDraftViews(event.target.value);
                  const next = Number(event.target.value);
                  if (event.target.value.trim() !== "" && Number.isFinite(next)) setMyViews(next);
                }}
                onBlur={() => {
                  const next = Number(draftViews);
                  if (draftViews.trim() === "" || !Number.isFinite(next)) setDraftViews(String(filters.myViews));
                  else setMyViews(next);
                }}
              />
            </div>
          </div>

          <div className="field">
            <div className="field-label">Min views to get paid</div>
            <div className="pills" role="radiogroup" aria-label="Minimum views" data-testid="min-views">
              {MIN_FILTERS.map((item) => (
                <button
                  key={String(item.id)}
                  type="button"
                  className="pill"
                  role="radio"
                  aria-checked={filters.minViews === item.id}
                  onClick={() => patch({ minViews: item.id as MinViewFilter })}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>
          <a className="jump" href="#results">
            See {summary.count.toLocaleString("en-US")} matching campaigns
          </a>

          <div className="field">
            <div className="field-label">Platform</div>
            <div className="pills" role="radiogroup" aria-label="Platform">
              {PLATFORM_FILTERS.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className="pill"
                  role="radio"
                  aria-checked={filters.platform === item.id}
                  onClick={() => patch({ platform: item.id })}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>

          <div className="field">
            <div className="field-label">Category</div>
            <div className="pills" role="radiogroup" aria-label="Category">
              <button type="button" className="pill" role="radio" aria-checked={filters.category === ""} onClick={() => patch({ category: "" })}>
                All
              </button>
              {quickCategories.map((category) => (
                <button
                  key={category}
                  type="button"
                  className="pill"
                  role="radio"
                  aria-checked={filters.category === category}
                  onClick={() => patch({ category })}
                >
                  {category}
                </button>
              ))}
            </div>
            <label className="sr" htmlFor="category">
              More categories
            </label>
            <select
              id="category"
              className="select"
              value={categories.some(([category]) => category === filters.category) || filters.category === "" ? filters.category : ""}
              onChange={(event) => patch({ category: event.target.value })}
            >
              <option value="">All categories</option>
              {filters.category && !categories.some(([category]) => category === filters.category) ? (
                <option value={filters.category}>{filters.category}</option>
              ) : null}
              {categories.map(([category, count]) => (
                <option key={category} value={category}>
                  {category} ({count})
                </option>
              ))}
            </select>
          </div>

          <div className="switch-row">
            <div>
              <div className="switch-title">Instant approval</div>
              <div className="switch-help">No application required</div>
            </div>
            <button
              type="button"
              className="switch"
              role="switch"
              aria-checked={filters.instant}
              aria-label="Instant approval only"
              onClick={() => patch({ instant: !filters.instant })}
            >
              <span className="knob" />
            </button>
          </div>

          <div className="field">
            <label className="field-label" htmlFor="search">
              Search
            </label>
            <input
              id="search"
              className="text"
              data-testid="search"
              type="search"
              placeholder="Title, brand, or category"
              value={filters.query}
              maxLength={120}
              onChange={(event) => patch({ query: event.target.value })}
            />
          </div>

          <div className="field">
            <label className="field-label" htmlFor="sort">
              Sort
            </label>
            <select id="sort" className="select" value={filters.sort} onChange={(event) => patch({ sort: event.target.value as SortKey })}>
              {SORTS.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.label}
                </option>
              ))}
            </select>
          </div>

          {dirty ? (
            <button type="button" className="textbtn" onClick={() => setFilters(defaultFilters())}>
              Reset filters
            </button>
          ) : null}
        </form>

        <section className="results">
          <div className="stats" data-testid="stats" aria-live="polite">
            <div className="stat">
              <b data-testid="stats-count">{summary.count.toLocaleString("en-US")}</b>
              <span>
                {summary.count === 1 ? "campaign" : "campaigns"}
                {hidden > 0 ? ` · ${shown.length} shown` : ""}
              </span>
            </div>
            <div className="stat">
              <b>{formatCompactMoney(summary.budget)}</b>
              <span>budget left</span>
            </div>
            <div className="stat">
              <b>{summary.avgRate == null ? "—" : `$${summary.avgRate.toFixed(2)}`}</b>
              <span>avg / 1K</span>
            </div>
          </div>
          <p className="note">
            {sourceLabel}. Budgets and rules change daily — open each brief on Content Rewards before you post.
          </p>

          {pro ? (
            <div className="toolbar">
              <button type="button" className="tool" onClick={downloadCsv} data-testid="csv">
                Export CSV
              </button>
              <button type="button" className="tool" onClick={toggleMute}>
                {muted ? "Unmute 1K alerts" : "Mute 1K alerts"}
              </button>
            </div>
          ) : null}

          {pro && !muted ? (
            <div className="alert" data-testid="alerts">
              <div>
                <strong>Daily 1K alert</strong>
                <p>
                  {alerts.length.toLocaleString("en-US")} campaigns pay at 1,000 views or fewer
                  {filters.platform !== "all" ? ` on ${platformLabel(filters.platform)}` : ""}
                  {filters.category ? ` in ${filters.category}` : ""}.
                  {freshAlerts != null && seenIds && seenIds.length > 0
                    ? ` ${freshAlerts.toLocaleString("en-US")} new since you last checked.`
                    : " Open ViewFloor after each refresh to catch what cleared the bar."}
                </p>
              </div>
              <div className="alert-actions">
                <button
                  type="button"
                  className="cta small"
                  onClick={() => {
                    patch({ minViews: 1000, query: "", sort: "budget" });
                    document.getElementById("results")?.scrollIntoView({ behavior: "smooth", block: "start" });
                  }}
                >
                  Show them
                </button>
                <button type="button" className="tool" onClick={markAlertsSeen}>
                  Mark seen
                </button>
              </div>
            </div>
          ) : null}

          {shown.length === 0 ? (
            <div className="empty" id="results">
              <h2>No campaigns match.</h2>
              <p>Widen the view floor, clear search, or switch platforms.</p>
              <button type="button" className="cta" onClick={() => setFilters(defaultFilters())}>
                Reset filters
              </button>
            </div>
          ) : (
            <div className="cards" id="results">
              {shown.map((campaign) => (
                <CampaignCard
                  key={campaign.id}
                  campaign={campaign}
                  platform={filters.platform}
                  myViews={filters.myViews}
                  earning={earningFor(campaign, filters.myViews, filters.platform as PlatformId | "all", feeRate)}
                />
              ))}
            </div>
          )}

          {hidden > 0 ? (
            <aside className="pro" data-testid="pro-gate">
              <p className="eyebrow">ViewFloor Pro</p>
              <h2>
                {hidden.toLocaleString("en-US")} more {hidden === 1 ? "campaign is" : "campaigns are"} behind this filter.
              </h2>
              <p>
                You&apos;re seeing the top {shown.length} of {summary.count.toLocaleString("en-US")} matches. Pro is $7/mo and unlocks the
                full list, CSV export, and a daily check for campaigns that pay at 1,000 views or fewer.
              </p>
              <div className="pro-actions">
                {checkoutUrl ? (
                  <a className="cta" href={checkoutUrl} target="_blank" rel="noopener noreferrer">
                    Unlock Pro · $7/mo
                  </a>
                ) : (
                  <button type="button" className="cta" onClick={() => setPreview(true)}>
                    Preview Pro Mode
                  </button>
                )}
                <span className="price">$7/mo</span>
              </div>
            </aside>
          ) : null}

          {pro && hidden === 0 && summary.count > 0 ? (
            <p className="note">Pro is on. Every match is listed, and CSV export is in the toolbar.</p>
          ) : null}
          {!pro && hidden === 0 && summary.count > 0 ? (
            <p className="note">Every match fits in the free list. Pro adds CSV export and the daily 1K alert.</p>
          ) : null}
        </section>
      </main>

      <footer className="legal">
        <p>
          Budgets, rates, and rules change daily. ViewFloor calculates minimum views from each campaign&apos;s published minimum payout and
          rate per 1,000 views: (minimum payout ÷ rate) × 1,000. When a rate varies by country, the floor is an estimate at the campaign&apos;s
          top rate and the real threshold can be higher. Payouts in the calculator subtract Content Rewards&apos; 10% fee and are not a
          guarantee. Read the full brief on{" "}
          <a href="https://contentrewards.com/c/discover/clipping" target="_blank" rel="noopener noreferrer">
            contentrewards.com
          </a>{" "}
          before you post.
        </p>
        <p>
          Data: {sourceLabel}, {dataset.campaignCount.toLocaleString("en-US")} campaigns. Run <code>npm run refresh</code> to pull a newer
          listing. {dataset.source === "snapshot" ? "Twelve briefs were missing from the Dec 19 capture, so those floors are unpublished." : null}
        </p>
      </footer>
    </div>
  );
}
