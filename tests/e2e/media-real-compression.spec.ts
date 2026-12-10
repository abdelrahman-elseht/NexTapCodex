import { expect, test, type Page } from "@playwright/test";
import { proxyLocalWorker } from "./local-worker";
import { photoSlotByteCap } from "../../workers/phase1-foundation/src/domain/media-slots";

const workerOrigin = "http://127.0.0.1:8787";
const businessId = "biz-test-001";
const pageId = "page-test-001";

async function largeJpeg(page: Page, seed: number) {
  const bytes = await page.evaluate(async (value) => {
    const canvas = new OffscreenCanvas(4000, 3000);
    const context = canvas.getContext("2d")!;
    const image = context.createImageData(4000, 3000);
    for (let i = 0; i < image.data.length; i += 4) {
      const pixel = i / 4;
      const x = pixel % 4000;
      const y = Math.floor(pixel / 4000);
      const noise = (x * 17 + y * 31 + value) % 37;
      image.data[i] = (x + noise) % 256;
      image.data[i + 1] = (y + noise) % 256;
      image.data[i + 2] = (x + y + noise) % 256;
      image.data[i + 3] = 255;
    }
    context.putImageData(image, 0, 0);
    const blob = await canvas.convertToBlob({ type: "image/jpeg", quality: 0.82 });
    return Array.from(new Uint8Array(await blob.arrayBuffer()));
  }, seed);
  return Buffer.from(bytes);
}

test("owner and staff compress a real 4000x3000 JPEG before upload", {
  tag: "@domain:media-compression @risk:normal @env:local @mutation:write",
}, async ({ page }, testInfo) => {
  // Two real 12-megapixel encodes plus fixture generation; each upload keeps its own 30 s budget below.
  test.setTimeout(90_000);
  const ownerHeaders = { "x-local-test-owner": "phase2-owner", "x-local-test-owner-email": "owner@example.test" };
  const staffHeaders = { "x-local-test-staff": "test-admin" };
  const jpeg = await largeJpeg(page, `${testInfo.project.name}-${Date.now()}`.split("").reduce((sum, char) => sum + char.charCodeAt(0), 0));
  const uploaded: Array<{ path: string; headers: Record<string, string> }> = [];
  try {
    await proxyLocalWorker(page, ownerHeaders);
    await page.goto(`http://127.0.0.1:4194/owner/businesses/${businessId}/pages/${pageId}/media`);
    const ownerUpload = page.waitForResponse((response) => response.request().method() === "POST" && new URL(response.url()).pathname.endsWith("/media"));
    const ownerStarted = Date.now();
    await page.getByLabel("Upload private image").setInputFiles({ name: `real-${testInfo.project.name}.jpg`, mimeType: "image/jpeg", buffer: jpeg });
    const ownerResponse = await ownerUpload;
    expect(Date.now() - ownerStarted).toBeLessThanOrEqual(30_000);
    expect(ownerResponse.status()).toBe(201);
    const ownerAsset = await ownerResponse.json() as { id: string; contentType: string; byteLength: number };
    expect(["image/avif", "image/webp"]).toContain(ownerAsset.contentType);
    expect(ownerAsset.byteLength).toBeLessThanOrEqual(photoSlotByteCap("gallery", "1x"));
    uploaded.push({ path: `/owner/businesses/${businessId}/pages/${pageId}/media/${encodeURIComponent(ownerAsset.id)}`, headers: ownerHeaders });

    await proxyLocalWorker(page, staffHeaders);
    await page.goto(`http://127.0.0.1:4193/business/${businessId}/media`);
    await page.getByRole("combobox", { name: "Upload target page" }).click();
    await page.getByRole("option", { name: /Synthetic Profile .* page-test-001/ }).click();
    await page.getByRole("button", { name: "Set upload page" }).click();
    await page.getByLabel("Image file").setInputFiles({ name: `real-${testInfo.project.name}.jpg`, mimeType: "image/jpeg", buffer: jpeg });
    const staffUpload = page.waitForResponse((response) => response.request().method() === "PUT" && new URL(response.url()).pathname.endsWith(`/pages/${pageId}/media`));
    const staffStarted = Date.now();
    await page.getByRole("button", { name: "Upload private asset" }).click();
    const staffResponse = await staffUpload;
    expect(Date.now() - staffStarted).toBeLessThanOrEqual(30_000);
    expect(staffResponse.status()).toBe(201);
    const staffAsset = await staffResponse.json() as { id: string; contentType: string; byteLength: number };
    expect(["image/avif", "image/webp"]).toContain(staffAsset.contentType);
    expect(staffAsset.byteLength).toBeLessThanOrEqual(photoSlotByteCap("gallery", "1x"));
    uploaded.push({ path: `/admin/businesses/${businessId}/pages/${pageId}/media/${encodeURIComponent(staffAsset.id)}`, headers: staffHeaders });
  } finally {
    for (const asset of uploaded.reverse()) {
      await page.request.delete(`${workerOrigin}${asset.path}`, { headers: asset.headers });
    }
  }
});