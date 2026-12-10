import { expect, test } from "@playwright/test";
import { proxyLocalWorker } from "./local-worker";
import { opaqueAvif } from "../fixtures/phase1-d1/avif-fixtures";
import { photoSlotByteCap } from "../../workers/phase1-foundation/src/domain/media-slots";

test("owner media upload sends a bounded AVIF", {
  tag: "@domain:owner-media @risk:normal @env:local @mutation:write",
}, async ({ page }) => {
  await proxyLocalWorker(page, {
    "x-local-test-owner": "phase2-owner",
    "x-local-test-owner-email": "owner@example.test",
  });
  await page.goto("http://127.0.0.1:4194/owner/businesses/biz-test-001/pages/page-test-001/media");
  const main = page.getByTestId("owner-main");
  await expect(main).toHaveAttribute("data-page", "owner-media");

  const uploaded = page.waitForResponse((response) =>
    new URL(response.url()).pathname.endsWith("/media") && response.request().method() === "POST",
  );
  await page.getByLabel("Upload private image").setInputFiles({
    // A valid, already-bounded AVIF keeps this UI/API E2E independent of the
    // browser's AVIF/WebP encoder support; encoder behavior is covered by unit tests.
    name: "small-source.avif",
    mimeType: "image/avif",
    buffer: Buffer.from(opaqueAvif, "base64"),
  });
  const response = await uploaded;
  expect(response.status()).toBe(201);
  expect(response.request().headers()["content-type"]).toBe("image/avif");
  expect(response.request().postDataBuffer()?.byteLength).toBeGreaterThan(0);
  expect(response.request().postDataBuffer()?.byteLength).toBeLessThanOrEqual(photoSlotByteCap("gallery", "1x"));
  await expect(page.getByText("Upload complete.", { exact: true })).toHaveText("Upload complete.");
});

test("owner can retry the same image after an upload failure", {
  tag: "@domain:owner-media @risk:normal @env:local @mutation:write",
}, async ({ page }) => {
  await proxyLocalWorker(page, {
    "x-local-test-owner": "phase2-owner",
    "x-local-test-owner-email": "owner@example.test",
  });
  let posts = 0;
  await page.route("**/media", async (route) => {
    if (route.request().method() !== "POST") return route.fallback();
    posts += 1;
    if (posts === 1) return route.fulfill({ status: 500, body: "temporary failure" });
    return route.fallback();
  });
  await page.goto("http://127.0.0.1:4194/owner/businesses/biz-test-001/pages/page-test-001/media");

  const image = {
    name: "retry-this-image.avif",
    mimeType: "image/avif",
    buffer: Buffer.from(opaqueAvif, "base64"),
  };
  const input = page.getByLabel("Upload private image");
  await input.setInputFiles(image);
  await expect(page.getByText("Upload failed. Please try again.", { exact: true })).toHaveText("Upload failed. Please try again.");
  await expect(page.getByText("retry-this-image.avif", { exact: true })).toBeVisible();

  const retry = page.waitForResponse((response) =>
    new URL(response.url()).pathname.endsWith("/media") && response.request().method() === "POST",
  );
  await input.setInputFiles(image);
  expect((await retry).status()).toBe(201);
  await expect(page.getByText("Upload complete.", { exact: true })).toHaveText("Upload complete.");
  expect(posts).toBe(2);
});
