// Owns what a page's HTML gets from the plan, the clock and the code, not from anything the owner typed: the menu, analytics,
// waiter and order-time facts, and the template call with its options. A publish (publication.ts) and a refresh after a deploy
// (page-refresh.ts) both go through here, so a refreshed page is the page a publish of the same content would make.
// A new fact worked out while publishing belongs here, not in publication.ts, or a refresh would leave it out.
import type { BusinessProfileViewModel } from "../profile-ui/profile-view-model";
import type { ProfileTemplate } from "../profile-templates";
import type { PublishedCatalog } from "./catalog";
import { getEntitlements, tierHasFeature } from "./entitlements";
import { compileOrderPlan } from "./order-times";
import { analyticsActionsFor } from "./profile-tracking";
import { publicProfileUrlForSlug } from "./public-page-url";
import { renderPublicationPages } from "./publication-pages";
import type { PublicationEnvironment } from "./publication";
import type { PageRow } from "./publication-reads";

export function applyPageFacts(profile: BusinessProfileViewModel, page: Pick<PageRow, "id" | "plan_tier">,
  options: { now: Date; orderHoursOn: boolean }): void {
  profile.catalogEnabled = getEntitlements(page.plan_tier).catalog;
  // The analytics pack (T3/T4): every button marked and the tap counter on the page; other tiers get neither.
  profile.analyticsPageId = page.id;
  // When guests' orders can be sent: the same plan goes into the snapshot (the order route) and the page data (the phone).
  profile.orderPlan = compileOrderPlan(profile, { now: options.now, on: options.orderHoursOn }).plan;
  profile.analyticsActions = analyticsActionsFor(page.plan_tier, profile);
  profile.analyticsEnabled = tierHasFeature(page.plan_tier, "analyticsPack");
  profile.waiterScan = tierHasFeature(page.plan_tier, "waiterScan");
}

/** The page in its own language and, with the owner's language switch on, the other one (publication-pages.ts). */
export function renderLivePages(env: Pick<PublicationEnvironment, "PUBLIC_PROFILE_ORIGIN" | "ASSETS">, template: ProfileTemplate,
  page: Pick<PageRow, "slug" | "operates" | "plan_tier">, content: {
    profile: BusinessProfileViewModel; catalog: PublishedCatalog | null; siteTemplate: string | null; manifestPrefix: string;
  }): ReturnType<typeof renderPublicationPages> {
  return renderPublicationPages({
    slug: page.slug, profile: content.profile, manifestPrefix: content.manifestPrefix,
    pageUrl: publicProfileUrlForSlug(env, page.slug), assets: env.ASSETS,
    render: (model, pageUrl) => template.renderProfile(model, {
      catalog: content.catalog,
      // Live orders to the cashier (the pager) are tier 3 and up; a tier 2 page's dine-in cart shows the waiter's order code.
      publicPageSlug: page.operates === 1 && tierHasFeature(page.plan_tier, "cashierRing") ? page.slug : null,
      // The link preview's og:url and og:image need the public origin; without it the page carries the text tags only.
      pageUrl,
      // The page's menu version, for its `/v` file (public-static-version.ts): a guest with the page open sees menu changes without a reload.
      version: true,
      siteTemplateId: content.siteTemplate, // the business's guest page template; absent is the classic page
    }),
  });
}
