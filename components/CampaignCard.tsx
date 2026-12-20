"use client";

import { useState } from "react";
import { formatMoney, formatViews } from "../lib/format";
import { floorPresentation, rateLabel } from "../lib/select";
import type { Campaign, Earning, PlatformId } from "../lib/types";

function Avatar({ src, name }: { src: string | null; name: string }) {
  const [failed, setFailed] = useState(false);
  const letter = (name.trim().charAt(0) || "?").toUpperCase();
  if (!src || failed) {
    return (
      <span className="avatar fallback" aria-hidden="true">
        {letter}
      </span>
    );
  }
  return <img className="avatar" src={src} alt="" width={36} height={36} loading="lazy" decoding="async" onError={() => setFailed(true)} />;
}

function Gate({ requiresApplication }: { requiresApplication: boolean | null }) {
  if (requiresApplication === false) return <span className="gatepill instant">Instant</span>;
  if (requiresApplication === true) return <span className="gatepill apply">Apply</span>;
  return <span className="gatepill check">Check</span>;
}

export function CampaignCard({
  campaign,
  earning,
  platform,
  myViews,
}: {
  campaign: Campaign;
  earning: Earning;
  platform: PlatformId | "all";
  myViews: number;
}) {
  const floor = floorPresentation(campaign, platform);
  const rate = rateLabel(campaign, platform);
  const categories = campaign.categories.slice(0, 3);
  const extraCategories = campaign.categories.length - categories.length;
  const floorClass =
    floor.kind === "views" ? (floor.estimated ? "badge floor est" : "badge floor") : `badge floor ${floor.kind}`;

  return (
    <article className={`card ${earning.state}`} data-testid="campaign-card" data-state={earning.state}>
      <header className="card-head">
        <Avatar src={campaign.avatar} name={campaign.brand} />
        <div className="who">
          <div className="brandline">
            <span>{campaign.brand}</span>
            {campaign.verified ? (
              <svg className="check" viewBox="0 0 16 16" aria-label="Verified brand">
                <circle cx="8" cy="8" r="7" fill="currentColor" />
                <path d="M4.5 8.2 7 10.5 11.5 5.5" fill="none" stroke="#142000" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            ) : null}
          </div>
          <h2 className="title">{campaign.title}</h2>
        </div>
        <Gate requiresApplication={campaign.requiresApplication} />
      </header>

      <div className="metrics">
        <div className={floorClass}>
          <small>{floor.estimated ? "Est. min views" : "Min views to earn"}</small>
          <strong>{floor.estimated ? `≈ ${floor.text}` : floor.text}</strong>
        </div>
        <div className="badge rate">
          <small>{campaign.type === "pool" ? "Payout" : campaign.type === "perPost" ? "Per post" : "Rate / 1K"}</small>
          <strong>{rate}</strong>
        </div>
        {campaign.budgetLeft != null ? (
          <div className="badge budget">
            <small>Budget left</small>
            <strong>{formatMoney(campaign.budgetLeft)} left</strong>
          </div>
        ) : null}
      </div>

      {floor.detail ? <p className="detail">{floor.detail}</p> : null}

      <div className="tags">
        {campaign.platforms.map((item) => (
          <span className={`plat${item.id === platform ? " on" : ""}`} key={item.id}>
            {item.name}
          </span>
        ))}
        {categories.map((category) => (
          <span className="cat" key={category}>
            {category}
          </span>
        ))}
        {extraCategories > 0 ? <span className="cat">+{extraCategories}</span> : null}
      </div>

      <EarningLine campaign={campaign} earning={earning} myViews={myViews} />

      {campaign.description ? <p className="desc">{campaign.description}</p> : null}

      <a className="out" href={campaign.url} target="_blank" rel="noopener noreferrer">
        Open on Content Rewards
        <span aria-hidden="true">→</span>
      </a>
    </article>
  );
}

function EarningLine({ campaign, earning, myViews }: { campaign: Campaign; earning: Earning; myViews: number }) {
  if (earning.state === "earn" && earning.net != null) {
    return (
      <div className="earn" data-testid="earn">
        <div>
          <small>{earning.rateVaries ? "Est. net up to" : "Est. net"}</small>
          <b>{formatMoney(earning.net, "always")}</b>
        </div>
        <p>
          {formatViews(myViews)} on {earning.platformName}
          {earning.capped && campaign.platforms.some((platform) => platform.maxPayout != null)
            ? " · hits the max payout"
            : ""}
          {earning.rateVaries ? " · top country rate, real rate can be lower" : " · after the 10% fee"}
        </p>
      </div>
    );
  }

  if (earning.state === "post" && earning.net != null) {
    return (
      <div className="earn" data-testid="earn">
        <div>
          <small>Est. net</small>
          <b>{formatMoney(earning.net, "always")}</b>
        </div>
        <p>Per approved post{earning.platformName ? ` on ${earning.platformName}` : ""} · after the 10% fee</p>
      </div>
    );
  }

  if (earning.state === "pool") {
    return (
      <p className="flag info" data-testid="earn">
        Prize pool. There is no per-clip view minimum — payout is a share of{" "}
        {campaign.budgetLeft != null ? formatMoney(campaign.budgetLeft) : "the pool"}.
      </p>
    );
  }

  if (earning.state === "below" && earning.minViews != null) {
    return (
      <p className={earning.minViewsEstimated ? "flag warn" : "flag bad"} data-testid="earn">
        {earning.minViewsEstimated ? "May sit under the minimum. " : "Under the minimum. "}
        Your {myViews.toLocaleString("en-US")} avg needs {earning.viewsShort.toLocaleString("en-US")} more views to reach{" "}
        {earning.minViews.toLocaleString("en-US")}
        {earning.platformName ? ` on ${earning.platformName}` : ""}
        {earning.minViewsEstimated ? " at the top country rate" : ""}.
      </p>
    );
  }

  return (
    <p className="flag info" data-testid="earn">
      Minimum views aren&apos;t published for this campaign. Confirm the floor on Content Rewards before you post.
    </p>
  );
}
