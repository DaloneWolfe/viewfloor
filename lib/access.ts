export function cleanCheckoutUrl(value: string | undefined): string {
  const url = (value || "").trim();
  if (!/^https?:\/\//i.test(url)) return "";
  return url.slice(0, 500);
}

export type AccessState = {
  previewOn: boolean;
  proOn: boolean;
};

/**
 * Pro and Preview Pro are decided in the browser.
 * With no checkout URL, Preview Pro starts on.
 * `?preview=0` or a saved `0` cookie turns it off; `?preview=1` or a `1` cookie turns it on.
 * With a checkout URL, `?whop=success` or a saved pro cookie unlocks Pro.
 */
export function resolveAccess(input: {
  checkoutUrl: string;
  previewParam: string;
  previewCookie: string;
  whopParam: string;
  proCookie: string;
}): AccessState {
  if (input.checkoutUrl) {
    return {
      previewOn: false,
      proOn: input.whopParam === "success" || input.proCookie === "1",
    };
  }
  if (input.previewParam === "0" || input.previewParam === "1") {
    return { previewOn: input.previewParam === "1", proOn: false };
  }
  if (input.previewCookie === "0" || input.previewCookie === "1") {
    return { previewOn: input.previewCookie === "1", proOn: false };
  }
  return { previewOn: true, proOn: false };
}

/** Query flags that differ from the static default. Preview on is the default, so only off is written. */
export function accessQuery(checkoutUrl: string, previewOn: boolean): Record<string, string> | undefined {
  if (!checkoutUrl && !previewOn) return { preview: "0" };
  return undefined;
}
