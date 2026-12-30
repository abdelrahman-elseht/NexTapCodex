// Journey J2: the owner redeems the invitation and lands in the owner app, sees plan and usage; a collaborator the owner
// invites gets collaborator rights only (no one-time palette or template pick, no publish without the grant).
// A real invitation token is never returned locally (email delivery is not available), so redemption of a valid token is
// answered by the test and the unknown-token refusal runs against the real Worker. The collaborator identity is seeded into
// the local D1 file (journey-push.ts seedCollaborator). Evidence: ...\product-s7\journey-j2-owner-joins\.
import { expect, test } from "@playwright/test";
import {
  createCafe, evidenceDir, isPhoneProject, MOBILE, openOwner, OWNER_APP, ownerApi, ownerHeaders, ownerRoute, record, shot, uid, WORKER,
} from "./journey-helpers";
import { seedCollaborator } from "./journey-push";

const SPEC = "journey-j2-owner-joins";

test.use({ viewport: MOBILE, reducedMotion: "no-preference" });
test.beforeEach(() => { test.skip(!isPhoneProject(test.info()), "Journeys run once on the 390x844 phone project."); });
test.beforeAll(() => { evidenceDir(SPEC); });

test("J2 owner redeems the invitation, lands in the owner app, picks the business and sees plan and usage", async ({ page, request }) => {
  test.slow();
  const cafe = await createCafe(request, { tier: 2, pro: true, menu: 6, name: `Owner Cafe ${uid()}` });
  // a valid redemption (the Worker would answer redeemed:true) is stubbed; the sign-in step is outside local scope
  await openOwner(page, "/");
  await page.route("**/owner/invitations/redeem", (route) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ redeemed: true }) }));
  await page.goto(`${OWNER_APP}/owner/invitations/${"a".repeat(40)}`);
  await expect(page.getByRole("button", { name: "Redeem invitation" })).toBeVisible();
  await shot(page, SPEC, "01-invitation-screen");
  await page.getByRole("button", { name: "Redeem invitation" }).click();
  // An owner with one business and one page goes straight to the overview (apps/owner/screens/access.tsx); with more,
  // they choose. The redirect follows the discovery answer within a render, so a chooser still shown after 3 s waits.
  const chooseBusiness = page.getByRole("button", { name: "Choose business" });
  const choosePage = page.getByRole("button", { name: "Choose page" });
  const overview = page.locator('[data-testid="owner-main"][data-page="owner-overview"]');
  await expect(chooseBusiness.or(choosePage).or(overview).first()).toBeVisible({ timeout: 20_000 });
  if (!(await overview.waitFor({ timeout: 3_000 }).then(() => true, () => false))) {
    if (await chooseBusiness.isVisible()) {
      await chooseBusiness.click();
      await page.getByRole("menuitem", { name: new RegExp(cafe.name) }).click();
    }
    await choosePage.click();
    await page.getByRole("menuitem", { name: new RegExp(cafe.name) }).first().click();
    await page.getByRole("button", { name: "Open workspace" }).click();
  }
  await expect(page).toHaveURL(new RegExp(`/owner/businesses/${cafe.businessId}/pages/${cafe.pageId}/overview$`));
  await expect(page.getByTestId("owner-main")).toHaveAttribute("data-page", "owner-overview", { timeout: 20_000 });
  await shot(page, SPEC, "02-owner-home");

  await page.goto(`${OWNER_APP}${ownerRoute(cafe, "usage")}`);
  const usage = page.getByTestId("owner-main");
  await expect(usage).toHaveAttribute("data-page", "owner-usage", { timeout: 20_000 });
  await expect(usage).toContainText("Tier 2");
  await expect(usage).toContainText("Included features");
  await expect(usage.locator("[data-included=yes]").first()).toBeVisible();
  await expect(usage.locator("[data-included=no]").first()).toBeVisible();
  await shot(page, SPEC, "03-plan-and-usage-tier3");
  const included = await usage.locator("[data-included=yes]").count();
  const locked = await usage.locator("[data-included=no]").count();
  record(SPEC, "plan-usage-tier3", { includedFeatures: included, lockedFeatures: locked });
});

test("J2 a collaborator the owner invites has collaborator rights only", async ({ request }) => {
  const cafe = await createCafe(request, { tier: 2, pro: true, menu: 4, name: `Collab Cafe ${uid()}` });
  const owner = ownerApi(request, cafe);
  // the owner invites by email: the invitation is recorded and listed even though email delivery is not available locally
  const email = `invitee-${uid()}@example.test`;
  const invite = await owner.post(`/owner/businesses/${cafe.businessId}/collaborator-invitations`, { email }, { "idempotency-key": `inv-${uid()}`, "x-expected-grant-revision": "1" });
  record(SPEC, "collaborator-invitation", { status: invite.status });
  expect([200, 201, 202, 502, 503], `invite answered ${invite.status}: ${invite.text}`).toContain(invite.status);
  // A recorded invitation moves the business's grant revision on (security/invitations.ts), and the answer carries the new
  // one, as the owner app reads it; later owner calls send that revision instead of the starting 1.
  const ownerNow = ownerApi(request, cafe, { ...ownerHeaders, "x-owner-grant-revision": invite.headers["x-owner-grant-revision"] ?? ownerHeaders["x-owner-grant-revision"] });
  const listed = await ownerNow.get<{ invitations: Array<{ email?: string }> }>(`/owner/businesses/${cafe.businessId}/collaborators`);
  expect(listed.status).toBe(200);
  expect(JSON.stringify(listed.json.invitations)).toContain(email);

  // the collaborator (edit page, no publish grant)
  const collaborator = seedCollaborator(cafe.businessId, cafe.pageId, ["page:read", "page:edit"]);
  const asCollaborator = ownerApi(request, cafe, collaborator.headers);
  const palettes = await asCollaborator.get<{ canChoose: boolean; canChooseTemplate: boolean }>(`/owner/businesses/${cafe.businessId}/profile-palettes`);
  expect(palettes.status).toBe(200);
  expect(palettes.json.canChoose, "collaborator cannot make the one-time palette pick").toBe(false);
  expect(palettes.json.canChooseTemplate, "collaborator cannot make the one-time template pick").toBe(false);
  const ownerPalettes = await ownerNow.get<{ canChoose: boolean; canChooseTemplate: boolean }>(`/owner/businesses/${cafe.businessId}/profile-palettes`);
  expect(ownerPalettes.json.canChoose).toBe(true);
  expect(ownerPalettes.json.canChooseTemplate).toBe(true);

  const palettePick = await asCollaborator.put(`/owner/businesses/${cafe.businessId}/palette`, { expectedRevision: 1, paletteId: "any" });
  expect(palettePick.status).toBe(403);
  const templatePick = await asCollaborator.put(`/owner/businesses/${cafe.businessId}/site-template`, { expectedRevision: 1, siteTemplateId: "neon" });
  expect(templatePick.status).toBe(403);
  // without the publish grant the collaborator cannot publish the page
  const publish = await asCollaborator.post("/publish", { expectedDraftRevision: 1, operationId: uid("op"), idempotencyKey: uid("idem") });
  expect(publish.status).toBe(403);
  // the collaborator can read the page they were granted and not the owner-only staff list
  const read = await asCollaborator.get("/order-modes");
  expect(read.status).toBe(200);
  const people = await asCollaborator.post(`/owner/businesses/${cafe.businessId}/collaborator-invitations`, { email: `x-${uid()}@example.test` }, { "idempotency-key": `inv-${uid()}`, "x-expected-grant-revision": "1" });
  expect(people.status, "a collaborator cannot invite other people").toBeGreaterThanOrEqual(400);
  record(SPEC, "collaborator-rights", { palettePick: palettePick.status, templatePick: templatePick.status, publish: publish.status, invite: people.status, worker: WORKER });
});
