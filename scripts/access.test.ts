import assert from "node:assert/strict";
import test from "node:test";
import { accessQuery, cleanCheckoutUrl, resolveAccess } from "../lib/access.ts";

const blank = {
  checkoutUrl: "",
  previewParam: "",
  previewCookie: "",
  whopParam: "",
  proCookie: "",
};

test("checkout url keeps only http(s) links", () => {
  assert.equal(cleanCheckoutUrl("  https://whop.com/checkout/abc  "), "https://whop.com/checkout/abc");
  assert.equal(cleanCheckoutUrl("http://example.com/pay"), "http://example.com/pay");
  assert.equal(cleanCheckoutUrl("javascript:alert(1)"), "");
  assert.equal(cleanCheckoutUrl("/relative"), "");
  assert.equal(cleanCheckoutUrl(undefined), "");
  assert.equal(cleanCheckoutUrl(`https://whop.com/${"a".repeat(600)}`).length, 500);
});

test("preview pro starts on when no checkout url is configured", () => {
  const access = resolveAccess(blank);
  assert.equal(access.previewOn, true);
  assert.equal(access.proOn, false);
  assert.equal(accessQuery("", true), undefined);
  assert.deepEqual(accessQuery("", false), { preview: "0" });
});

test("preview query and cookie can turn preview pro off", () => {
  assert.equal(resolveAccess({ ...blank, previewParam: "0" }).previewOn, false);
  assert.equal(resolveAccess({ ...blank, previewParam: "1" }).previewOn, true);
  assert.equal(resolveAccess({ ...blank, previewCookie: "0" }).previewOn, false);
  assert.equal(resolveAccess({ ...blank, previewCookie: "1" }).previewOn, true);
  assert.equal(resolveAccess({ ...blank, previewParam: "1", previewCookie: "0" }).previewOn, true);
  assert.equal(resolveAccess({ ...blank, whopParam: "success", proCookie: "1" }).proOn, false);
});

test("whop success unlocks pro only when a checkout url is set", () => {
  const checkoutUrl = "https://whop.com/checkout/viewfloor";
  assert.equal(resolveAccess({ ...blank, checkoutUrl }).proOn, false);
  assert.equal(resolveAccess({ ...blank, checkoutUrl }).previewOn, false);
  assert.equal(resolveAccess({ ...blank, checkoutUrl, whopParam: "success" }).proOn, true);
  assert.equal(resolveAccess({ ...blank, checkoutUrl, proCookie: "1" }).proOn, true);
  assert.equal(resolveAccess({ ...blank, checkoutUrl, previewParam: "1" }).proOn, false);
  assert.equal(accessQuery(checkoutUrl, false), undefined);
});
