// Which lessons, page tours and documents a team member can follow. The owner (`access` null) gets all of them. A lesson
// needs every screen it walks through, by the menus' own rule (destinations.ts), and whatever else the Worker asks for on
// its way (routes/), so none is offered that would stop half way. Pure.
import { mayUse, type Access } from "../destinations";
import { topics } from "./topics";
import type { HelpDoc, Topic } from "./types";

const PUBLISH = ["page:publish"], PHOTOS = ["media:upload"], OWNER = ["owner"], STAMP_PROGRAM = ["loyalty:manage"];
/** Offers are read and saved as planned changes, under either switch. */
const OFFERS = "catalog:offers_edit|schedule:manage";
/** Offers opened from Your page also read the items. */
const PAGE_OFFERS = ["catalog:products_edit", OFFERS];

/** What a lesson needs beyond its screens. "a|b": either one. "owner": the business owner alone. */
export const LESSON_GRANTS: Readonly<Record<string, readonly string[]>> = {
  wifi: ["leads:read"], "wifi-details": ["leads:read"], signups: ["leads:export"], "signup-delete": ["leads:delete"],
  "sold-out": PUBLISH, "publish-products": PUBLISH, "page-publish": PUBLISH,
  "product-photo": PHOTOS, "page-gallery": PHOTOS, "page-logo": PHOTOS, "page-cover": PHOTOS,
  "product-offer": [OFFERS], "make-offer": PAGE_OFFERS, "change-offer": PAGE_OFFERS, "end-offer": PAGE_OFFERS,
  "plan-offer": ["catalog:products_edit"],
  "loyalty-setup": STAMP_PROGRAM, "free-item": STAMP_PROGRAM, "fix-stamps": STAMP_PROGRAM, "group-stamps": STAMP_PROGRAM,
  "minimum-order": STAMP_PROGRAM, "stamp-limits": STAMP_PROGRAM, "stamps-off": STAMP_PROGRAM,
  "add-cashier": OWNER, "add-manager": OWNER, "cashier-mode": OWNER, "cashier-off": OWNER, "change-pin": OWNER,
  "counter-phone-off": OWNER, "waiter-tables": OWNER, "remove-guest": OWNER, "page-style": OWNER,
};

/** Lessons on the cashier phone go by the cashier's own rights (counter.ts), not these. */
export function mayFollow(topic: Topic, access: Access): boolean {
  if (access === null || topic.counter) return true;
  return topic.steps.every((step) => [step.screen, step.opens].every((screen) => !screen || mayUse(screen, access)))
    && (LESSON_GRANTS[topic.id] ?? []).every((grant) => grant.split("|").some((one) => access.has(one)));
}

/** A document with a lesson goes by the lesson. One without goes by the screen it is listed under on Help home; `orders`
 *  there is the order screens, and `stats` is about Page presses. */
export function mayRead(doc: HelpDoc, access: Access): boolean {
  if (access === null) return true;
  const lesson = doc.lesson ? topics[doc.lesson] : undefined;
  if (lesson && !lesson.counter) return mayFollow(lesson, access);
  const screen = doc.id === "stats" ? "analytics" : doc.screen === "orders" ? "pager-devices" : doc.screen;
  return mayUse(screen, access);
}
