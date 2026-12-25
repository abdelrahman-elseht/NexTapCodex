// Owner photo upload through the live editor: pick a file, adjust the crop, confirm, then check the request and the customer preview.
// Uses synthetic local owner data only. The 3000x2000 source JPEG is made at runtime from a sample PNG (canvas in the page).
import { expect, test, type ConsoleMessage, type Locator, type Page, type Request, type Response } from "@playwright/test";
import { mkdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { pickTemplateOnce, proxyLocalWorker } from "./local-worker";
import { evidenceRoot, samplePhotoFolder } from "../fixtures/photo-samples/paths";
import { PHOTO_SLOT_PIXELS, photoSlotByteCap, type PhotoSlot } from "../../workers/phase1-foundation/src/domain/media-slots";

const ownerOrigin = "http://127.0.0.1:4194";
const workerOrigin = "http://127.0.0.1:8787";
const liveEditorUrl = "http://127.0.0.1:4194/owner/businesses/biz-test-001/pages/page-test-001/pages?view=edit";
const customerPreviewUrl = `${workerOrigin}/local/preview/page-test-001`;
const staffHeaders = { "x-local-test-staff": "test-admin" };
const ownerIdentity = { "x-local-test-owner": "phase2-owner", "x-local-test-owner-email": "owner@example.test" };
const sourcePng = `${samplePhotoFolder}/cat-coffee.png`;
const evidenceDir = `${evidenceRoot}/owner-photo-ui`;
const forbiddenOwnerText = /\b(bytes?|KB|quality|AVIF|compress\w*)\b/i;

type Part = { name: string | undefined; bytes: number };
type FilePayload = { name: string; mimeType: string; buffer: Buffer };

test.use({ video: "on" });

test.beforeEach(async ({ page }) => {
  mkdirSync(evidenceDir, { recursive: true });
  if (test.info().project.name === "desktop-chromium") await page.setViewportSize({ width: 1280, height: 800 });
  await pickTemplateOnce(page, ownerIdentity);
  await proxyLocalWorker(page, ownerIdentity);
  // Routes registered later run first: Vite module URLs can contain "/owner/" (the cache dir is E:/nextap-tmp/vite/owner),
  // which proxyLocalWorker would otherwise send to the Worker, so they go straight to Vite.
  await page.route(/\/@(fs|vite|id)\//, (route) => route.continue());
  // The live editor's preview iframe loads an HTML document, which proxyLocalWorker leaves to Vite; Vite forwards it
  // without the owner identity, so the Worker answers unauthorized. Fetch the preview from the Worker with the identity.
  // The frame's address carries a query (?ui=en, ?view=customer), which the pattern and the forwarded URL keep.
  await page.route(/\/owner\/businesses\/[^/]+\/pages\/[^/]+\/preview(\?[^/]*)?$/, async (route) => {
    try {
      const source = new URL(route.request().url());
      const upstream = await route.fetch({
        url: `${workerOrigin}${source.pathname}${source.search}`,
        headers: { ...route.request().headers(), ...ownerIdentity },
      });
      await route.fulfill({ response: upstream });
    } catch {
      // A preview reload still in flight when the test ends is cancelled, not a failure of the flow under test.
      await route.abort().catch(() => {});
    }
  });
});

test.describe("owner cover photo crop and upload", () => {
  test("crop confirm uploads the cover file and the customer preview shows it", { tag: "@domain:owner-media @risk:normal @env:local @mutation:write" }, async ({ page }, info) => {
    test.slow();
    const mobile = info.project.name === "mobile-chromium";
    const posts: Request[] = [];
    page.on("request", (request) => { if (request.method() === "POST" && request.url().endsWith("/media")) posts.push(request); });
    const seenText: string[] = [];
    const sourceJpeg = await makeSourceJpeg(page);

    await openLiveEditor(page);
    const frame = page.frameLocator('[data-testid="live-editor-preview"]');
    await frame.locator('[data-edit-section="profile-hero"]').first().click();
    // The top of the page opens "Name, logo and cover"; the cover's row holds the picker and saves by itself.
    const identity = page.getByTestId("page-identity");
    await identity.locator('[data-help="identity.cover"]').click();
    const coverInput = identity.locator('[data-help="photo.cover"] input[type="file"]');

    const crop = await chooseFile(page, sourceJpeg, coverInput);
    await expectCropFrame(crop, "cover", mobile);
    await collectText(page, seenText);
    await page.screenshot({ path: `${evidenceDir}/${info.project.name}-crop-before.png` });

    // Zoom in before dragging: at 100% the image width equals the frame width, so a horizontal drag cannot move it.
    const frameBox = await cropFrameBox(crop);
    const centre = { x: frameBox.x + frameBox.width / 2, y: frameBox.y + frameBox.height / 2 };
    await crop.getByRole("button", { name: "Zoom in" }).click();
    await crop.getByRole("button", { name: "Zoom in" }).click();
    const zoomBefore = await zoomPercent(crop);
    await page.mouse.move(centre.x + 40, centre.y);
    const leftBeforeDrag = (await imageBox(crop)).x;
    await page.mouse.down();
    await page.mouse.move(centre.x - 40, centre.y, { steps: 8 });
    await page.mouse.up();
    const leftAfterDrag = (await imageBox(crop)).x;
    expect(leftAfterDrag, "drag left moves the image left").toBeLessThan(leftBeforeDrag - 1);

    await crop.getByRole("button", { name: "Zoom in" }).click();
    const zoomAfterButton = await zoomPercent(crop);
    expect(zoomAfterButton, "+ button zooms in").toBeGreaterThan(zoomBefore);

    await page.mouse.move(centre.x, centre.y);
    await page.mouse.wheel(0, -120);
    await expect.poll(() => zoomPercent(crop), { message: "wheel up zooms in" }).toBeGreaterThan(zoomAfterButton);

    const xBeforeKey = (await imageBox(crop)).x;
    await crop.getByRole("button", { name: "Zoom in" }).focus();
    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("ArrowRight");
    expect((await imageBox(crop)).x, "ArrowRight moves the image").not.toBe(xBeforeKey);

    // Zoom out until 100%: every step must keep the frame fully covered by the image.
    let steps = 0;
    while ((await zoomPercent(crop)) > 100 && steps < 40) {
      await crop.getByRole("button", { name: "Zoom out" }).click();
      await expectCovered(crop);
      steps += 1;
    }
    await crop.getByRole("button", { name: "Zoom out" }).click();
    await expectCovered(crop);
    expect(await zoomPercent(crop), "zoom floor is 100%").toBe(100);
    expect(posts.length, "no upload before confirm").toBe(0);

    // Escape cancels without an upload.
    await page.keyboard.press("Escape");
    await expect(crop).toBeHidden();
    expect(posts.length, "Escape does not upload").toBe(0);

    const second = await chooseFile(page, sourceJpeg, coverInput);
    await second.getByRole("button", { name: "Zoom in" }).click();
    await second.getByRole("button", { name: "Zoom in" }).click();
    await expectCovered(second);
    await page.screenshot({ path: `${evidenceDir}/${info.project.name}-crop-after.png` });
    await collectText(page, seenText);

    const response = await uploadAfter(page, () => second.getByRole("button", { name: "Confirm" }).click());
    expect(response.status()).toBe(201);
    const asset = (await response.json()) as { id: string; companionAssetId?: string | null };
    expect(posts.length, "one POST per confirm").toBe(1);
    const parts = multipartParts(posts[0]!);
    const names = parts.map((part) => part.name);
    expect(names).toContain("photo");
    expect(names).toContain("slot");
    const photo = parts.find((part) => part.name === "photo")!;
    expect(photo.bytes, "photo within the cover cap").toBeLessThanOrEqual(photoSlotByteCap("cover"));
    // A cover is one file; only product photos and logos carry a companion file.
    expect(names).not.toContain("companion");
    expect(asset.companionAssetId ?? null, "no companion for a cover").toBeNull();
    await info.attach("multipart-parts", { body: JSON.stringify(parts), contentType: "application/json" });

    // The row's small picture becomes the upload. The second project uploads the same bytes, which the server keeps as
    // one photo, so there may be nothing new to save: wait for the saved page to hold it, not for a "Saved" mark.
    await expect(identity.locator('[data-help="identity.cover"] img')).toHaveAttribute("src", new RegExp(asset.id));
    await expect.poll(async () => (await page.request.get(customerPreviewUrl, { headers: staffHeaders })).text()).toContain(asset.id);
    await collectText(page, seenText);
    for (const text of seenText) expect(text, "owner-visible text").not.toMatch(forbiddenOwnerText);

    // Customer preview: the saved photo is served as its one file, with no srcset.
    const html = await (await page.request.get(customerPreviewUrl, { headers: staffHeaders })).text();
    const imgTag = html.match(new RegExp(`<img[^>]*${escapeRegExp(asset.id)}[^>]*>`))?.[0] ?? "";
    expect(imgTag, "customer preview renders the uploaded cover").not.toBe("");
    expect(imgTag, "one file per slot, no srcset").not.toMatch(/srcset=/);
    const src = /src="([^"]+)"/.exec(imgTag)?.[1] ?? "";
    expect((await page.request.get(new URL(src, workerOrigin).href, { headers: staffHeaders })).status()).toBe(200);

    if (mobile) {
      mkdirSync(evidenceDir, { recursive: true });
      await page.close();
      await page.video()?.saveAs(`${evidenceDir}/crop.webm`);
    }
  });

  test("catalog product photo uploads a card file and an item-window file from two crops",{ tag: "@domain:owner-media @risk:normal @env:local @mutation:write" }, async ({ page }, info) => {
    test.slow();
    const mobile = info.project.name === "mobile-chromium";
    const posts: Request[] = [];
    page.on("request", (request) => { if (request.method() === "POST" && request.url().endsWith("/media")) posts.push(request); });
    const seenText: string[] = [];

    await openLiveEditor(page);
    const frame = page.frameLocator('[data-testid="live-editor-preview"]');
    // Catalog product marks render only on the preview's catalog tab (.tab[data-index="1"], see editor-bridge.js).
    await frame.locator('.tab[data-index="1"]').click();
    await frame.locator('[data-edit-section="catalog-products"] [data-edit-item]').first().click();
    const editor = page.getByRole("dialog").filter({ hasNot: page.locator('[aria-label="Crop photo"]') }).first();
    await editor.getByRole("button", { name: /^(Choose photo|Change photo)$/ }).first().click();

    const crop = await chooseFile(page, sourcePng);
    await expectCropFrame(crop, "catalog", mobile);
    await crop.getByRole("button", { name: "Zoom in" }).click();
    await expectCovered(crop);
    await crop.getByRole("button", { name: "Confirm" }).click();
    // The second crop sets the item window's part of the same photo.
    const windowCrop = page.getByRole("dialog", { name: "Crop for the item window" });
    await expect(windowCrop).toBeVisible();
    await expectCropFrame(windowCrop, "item-window", mobile);
    expect(posts.length, "no upload before the window crop is confirmed").toBe(0);
    expect((await uploadAfter(page, () => windowCrop.getByRole("button", { name: "Confirm" }).click())).status()).toBe(201);
    expect(posts.length).toBe(1);
    const parts = multipartParts(posts[0]!);
    const photo = parts.find((part) => part.name === "photo");
    const companion = parts.find((part) => part.name === "companion");
    expect(photo?.bytes).toBeLessThanOrEqual(photoSlotByteCap("catalog" as PhotoSlot));
    expect(companion?.bytes).toBeLessThanOrEqual(photoSlotByteCap("item-window" as PhotoSlot));
    await info.attach("catalog-multipart-parts", { body: JSON.stringify(parts), contentType: "application/json" });
    await collectText(page, seenText);
    for (const text of seenText) expect(text, "owner-visible text").not.toMatch(forbiddenOwnerText);
  });
});

// Same owner setup as owner-full-journey.spec.ts: discover the business and page, open the workspace, then the live editor.
async function openLiveEditor(page: Page) {
  await page.goto(`${ownerOrigin}/`);
  // An owner with one business and one page goes straight to the overview (fresh CI database); with more, they choose.
  const chooseBusiness = page.getByRole("button", { name: "Choose business" });
  const choosePage = page.getByRole("button", { name: "Choose page" });
  const overview = page.locator('[data-testid="owner-main"][data-page="owner-overview"]');
  await expect(chooseBusiness.or(choosePage).or(overview).first()).toBeVisible({ timeout: 20_000 });
  // The redirect follows the discovery answer within a render; a chooser still shown after 3 s needs the owner's choice.
  if (!(await overview.waitFor({ timeout: 3_000 }).then(() => true, () => false))) {
    if (await chooseBusiness.isVisible()) {
      await chooseBusiness.click();
      await page.getByRole("menuitem", { name: /Synthetic Local Business/ }).click();
    }
    await choosePage.click();
    await page.getByRole("menuitem", { name: /Synthetic Profile/ }).click();
    await page.getByRole("button", { name: "Open workspace" }).click();
  }
  await expect(page).toHaveURL(/\/owner\/businesses\/biz-test-001\/pages\/page-test-001\/overview$/);
  await expect(page.getByTestId("owner-main")).toHaveAttribute("data-page", "owner-overview", { timeout: 20_000 });
  await page.goto(liveEditorUrl);
  await expect(page.getByTestId("live-editor-preview")).toBeVisible({ timeout: 20_000 });
  // The editor drops preview clicks until the saved page model has loaded; the status line appears with it.
  await expect(page.getByText("Saved privately")).toBeVisible({ timeout: 20_000 });
  // The preview's editor bridge marks sections with "Edit" pills once it is running; clicks before that are not handled.
  await expect(page.frameLocator('[data-testid="live-editor-preview"]').locator(".nextap-editor-pill").first()).toBeAttached({ timeout: 20_000 });
}

// Runs the action that starts an upload and returns the media POST's response. When none comes (the photo is still
// being prepared, or preparing failed), the error names what the owner sees and what the page logged, to read on CI.
async function uploadAfter(page: Page, action: () => Promise<void>): Promise<Response> {
  const logged: string[] = [];
  const onConsole = (message: ConsoleMessage) => { if (message.type() === "error" || message.type() === "warning") logged.push(`${message.type()}: ${message.text()}`); };
  const onError = (error: Error) => logged.push(`pageerror: ${error.message}`);
  const onFailed = (request: Request) => logged.push(`requestfailed: ${request.method()} ${request.url().slice(0, 160)} ${request.failure()?.errorText ?? ""}`);
  page.on("console", onConsole);
  page.on("requestfailed", onFailed);
  page.on("pageerror", onError);
  const uploaded = page.waitForResponse((response) => response.request().method() === "POST" && response.url().endsWith("/media"), { timeout: 40_000 });
  try {
    await action();
    return await uploaded;
  } catch (error) {
    const shown = (await page.locator("body").innerText().catch(() => "")).replace(/\s+/g, " ").slice(-300);
    // The picker shows one text for any failure; prepare a small photo directly in the page to name the real error.
    const modulePath = fileURLToPath(new URL("../../workers/phase1-foundation/src/browser-media/compress-for-upload.ts", import.meta.url));
    const direct = await page.evaluate(async (path) => {
      try {
        const canvas = new OffscreenCanvas(900, 600);
        const context = canvas.getContext("2d")!;
        context.fillStyle = "#a0522d"; context.fillRect(0, 0, 900, 600); context.fillStyle = "#ffe4b5"; context.fillRect(100, 100, 400, 300);
        const file = new File([await canvas.convertToBlob({ type: "image/png" })], "probe.png", { type: "image/png" });
        const module = await import(/* @vite-ignore */ `/@fs${path.startsWith("/") ? "" : "/"}${path}`) as { preparePhoto: (file: File, slot: string) => Promise<{ photo: { blob: Blob } }> };
        const prepared = await module.preparePhoto(file, "catalog");
        return `prepared ${prepared.photo.blob.size} bytes`;
      } catch (failure) {
        const value = failure as { message?: string; code?: string; cause?: unknown };
        return `prepare failed: ${value?.message ?? String(failure)} code=${value?.code ?? ""} cause=${String(value?.cause ?? "")}`;
      }
    }, modulePath).catch((failure: unknown) => `probe could not run: ${String(failure)}`);
    throw new Error(`No media upload response. Page text: ${shown}\nDirect prepare: ${direct}\nPage log: ${logged.join(" | ").slice(0, 1200)}`, { cause: error });
  } finally {
    page.off("console", onConsole);
    page.off("pageerror", onError);
    page.off("requestfailed", onFailed);
  }
}

// A large camera-like JPEG (3000x2000) drawn from a sample PNG on a canvas in the test page; no file outside the repo.
async function makeSourceJpeg(page: Page): Promise<FilePayload> {
  const png = readFileSync(`${samplePhotoFolder}/cover.png`).toString("base64");
  const base64 = await page.evaluate(async (data) => {
    const image = new Image();
    image.src = `data:image/png;base64,${data}`;
    await image.decode();
    const canvas = document.createElement("canvas");
    canvas.width = 3000;
    canvas.height = 2000;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("canvas unavailable");
    context.imageSmoothingQuality = "high";
    context.drawImage(image, 0, 0, 3000, 2000);
    const blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob((value) => (value ? resolve(value) : reject(new Error("JPEG encode failed"))), "image/jpeg", 0.9));
    const bytes = new Uint8Array(await blob.arrayBuffer());
    let text = "";
    for (let index = 0; index < bytes.length; index += 0x8000) text += String.fromCharCode(...bytes.subarray(index, index + 0x8000));
    return btoa(text);
  }, png);
  return { name: "source-3000x2000.jpg", mimeType: "image/jpeg", buffer: Buffer.from(base64, "base64") };
}

async function chooseFile(page: Page, file: string | FilePayload, input: Locator = page.getByLabel("Upload a new photo")): Promise<Locator> {
  await input.setInputFiles(file);
  const crop = page.getByRole("dialog", { name: "Crop photo" });
  await expect(crop).toBeVisible();
  await expect.poll(() => crop.locator('div[style*="aspect-ratio"] img').first().evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);
  return crop;
}

async function expectCropFrame(crop: Locator, slot: keyof typeof PHOTO_SLOT_PIXELS, mobile: boolean) {
  const dims = PHOTO_SLOT_PIXELS[slot];
  const box = await cropFrameBox(crop);
  const ratio = box.width / box.height;
  expect(Math.abs(ratio / (dims.width / dims.height) - 1), `${mobile ? "mobile" : "desktop"} frame aspect vs ${slot}`).toBeLessThan(0.01);
}

async function cropFrameBox(crop: Locator) {
  const box = await crop.locator('div[style*="aspect-ratio"]').first().boundingBox();
  if (!box) throw new Error("crop frame not visible");
  return box;
}

async function imageBox(crop: Locator) {
  const box = await crop.locator('div[style*="aspect-ratio"] img.absolute').first().boundingBox();
  if (!box) throw new Error("crop image not visible");
  return box;
}

async function zoomPercent(crop: Locator): Promise<number> {
  const text = await crop.locator("span").filter({ hasText: /^\d+%$/ }).first().innerText();
  return Number.parseInt(text, 10);
}

async function expectCovered(crop: Locator) {
  const frame = await cropFrameBox(crop);
  const img = await imageBox(crop);
  const gaps = {
    left: img.x - frame.x,
    top: img.y - frame.y,
    right: img.x + img.width - (frame.x + frame.width),
    bottom: img.y + img.height - (frame.y + frame.height),
  };
  for (const [edge, gap] of Object.entries(gaps)) {
    const covered = edge === "left" || edge === "top" ? gap <= 0.5 : gap >= -0.5;
    expect(covered, `image covers ${edge} edge (gap ${gap.toFixed(2)} px)`).toBe(true);
  }
}

async function collectText(page: Page, into: string[]) {
  into.push(await page.locator("body").innerText());
  for (const dialog of await page.getByRole("dialog").all()) into.push(await dialog.innerText().catch(() => ""));
}

function multipartParts(request: Request): Part[] {
  const body = request.postDataBuffer();
  const boundary = /boundary=(.+)$/.exec(request.headers()["content-type"] ?? "")?.[1];
  if (!body || !boundary) throw new Error("multipart body missing");
  const text = body.toString("latin1");
  return text.split(`--${boundary}`).slice(1, -1).map((part) => {
    const headerEnd = part.indexOf("\r\n\r\n");
    const name = /name="([^"]+)"/.exec(part.slice(0, headerEnd))?.[1];
    return { name, bytes: part.length - (headerEnd + 4) - 2 };
  });
}

function escapeRegExp(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

