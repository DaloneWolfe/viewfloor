export function formatMoney(value: number, digits: "auto" | "always" = "auto"): string {
  const cents = digits === "always" || Math.abs(value - Math.round(value)) > 0.001;
  return value.toLocaleString("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: cents ? 2 : 0,
    maximumFractionDigits: 2,
  });
}

export function formatCompactMoney(value: number): string {
  const absolute = Math.abs(value);
  if (absolute >= 1_000_000) {
    const millions = value / 1_000_000;
    return `$${millions.toFixed(millions >= 10 ? 1 : 2)}M`;
  }
  if (absolute >= 10_000) {
    const thousands = value / 1_000;
    return `$${thousands.toFixed(thousands >= 100 ? 0 : 1)}K`;
  }
  return formatMoney(value);
}

export function formatViews(value: number): string {
  return `${Math.round(value).toLocaleString("en-US")} views`;
}

export function formatCaptured(isoDate: string): string {
  const [year, month, day] = isoDate.split("-").map(Number);
  if (!year || !month || !day) return isoDate;
  return new Date(Date.UTC(year, month - 1, day)).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });
}

export function platformLabel(id: string): string {
  switch (id) {
    case "tiktok":
      return "TikTok";
    case "instagram":
      return "Instagram";
    case "youtube":
      return "YouTube";
    case "facebook":
      return "Facebook";
    case "x":
      return "X";
    default:
      return "All platforms";
  }
}
