// The only names lessons use to find controls (`data-help="<anchor>"`). Screens keep a marker on the control that does the
// same job; the guard test (tests/unit/help-topics.test.ts) fails when a topic names a marker no source carries.
export const SCREEN_ANCHORS = [
  "nav.overview", "nav.share", "nav.help", "nav.pages", "nav.catalog", "nav.schedules", "nav.media", "nav.analytics",
  "nav.leads", "nav.wifi", "nav.requests", "nav.collaborators", "nav.usage", "nav.order-history", "nav.loyalty",
  "nav.pager-devices",
] as const;

export const ANCHORS = [
  /** The button that opens the side menu (apps/shared/app-shell.tsx); on wide screens the menu is already open. */
  "nav.menu",
  ...SCREEN_ANCHORS,
  "catalog.list",
  /** Each product; also carries `data-help-item=<product id>`. */
  "catalog.product",
  "catalog.product.open",
  "catalog.product.price",
  /** `data-help-state` = idle | saving | saved | failed. */
  "catalog.product.save",
  /** `data-help-state` = idle | publishing | published | sent | failed. */
  "catalog.publish",
  "catalog.empty",
  "catalog.product.sold-out",
  // Markers below are used by the Help pictures (scripts/help-shots.mjs).
  "share.qr", "share.actions", "share.share", "share.copy", "share.print", "share.png", "share.svg",
  "pages.view", "pages.view.edit", "pages.view.customer", "pages.publish",
  /** `editor.done` answers a lesson with saving | saved | failed, also after its window closed (editors/done-result.tsx). */
  "editor.done", "editor.close", "editor.add",
  /** The fields of the open editor window (each editor's own box). */
  "editor.fields",
  /** The Pages preview's box, the two buttons above it for words no part owns, and the special dates of the hours window. */
  "pages.preview", "pages.labels", "pages.messages", "hours.special",
  /** The one time choice of the page's style (plan-template.tsx): `template.chosen` says it was made on this visit,
   *  `template.set` that it was made before. */
  "template.choices", "template.use", "template.chosen", "template.set",
  /** The photo library screen. */
  "media.screen",
  "offers.add", "offers.card", "offers.products",
  "hours.same", "hours.days",
  "catalog.add-product", "catalog.category", "catalog.category.add", "catalog.categories.save",
  "wifi.network", "wifi.ask",
  "schedules.new", "schedules.save", "schedules.publish",
  "collaborators.invite",
  "requests.send",
  "loyalty.program", "loyalty.on", "loyalty.stamps", "loyalty.reward", "loyalty.minimum", "loyalty.save",
  "loyalty.cashiers", "loyalty.cashier", "loyalty.add-cashier", "loyalty.counter-mode",
  "pager.connect", "pager.counter", "pager.test",
] as const;

/** Markers on the rows of a list; each also carries `data-help-item=<id>`, so a step can wait for a new one. */
export const ITEM_ANCHORS = ["catalog.product", "catalog.category", "loyalty.cashier", "offers.card"] as const;

/** The Pages preview's tabs, in the bottom navigation's order. */
export const PREVIEW_PANELS = ["home", "catalog", "cart"] as const;
export type PreviewPanel = (typeof PREVIEW_PANELS)[number];

/** The parts of the Pages preview, by the section names the editor bridge uses, with the tab each is on. They are not
 *  `data-help` markers: tour/preview.ts finds them in the preview's own markup. */
export const PAGE_SECTIONS = {
  "profile-hero": "home", "add-contact": "home", "contact-actions": "home", update: "home", services: "home", "top-picks": "home",
  reviews: "home", about: "home", gallery: "home", "social-links": "home", "opening-hours": "home", branches: "home", faq: "home",
  "payment-options": "home", "profile-footer": "home", wifi: "home",
  "catalog-products": "catalog", "catalog-categories": "catalog", "catalog-offers": "catalog",
  "order-modes": "cart", "order-charges": "cart", "visitor-messages": "cart",
} as const satisfies Record<string, PreviewPanel>;

export type PageSection = keyof typeof PAGE_SECTIONS;
/** The "+ Add" cards an owner can reach in the preview. The others are at the far end of rows that are swiped, where a
 *  mouse drag opens a card instead: a lesson taps the section, then `editor.add` in its window. */
export type AddCard = "social-links" | "faq" | "payment-options" | "catalog-categories";
/** `page.<section>`: the part and its Edit pill. `toolbar`: the buttons of the part tapped last. `tab`: the preview's
 *  bottom navigation. */
export type PageAnchor = `page.${PageSection}` | `page.${AddCard}.add` | "page.toolbar" | `page.toolbar.${"up" | "down" | "hide"}` | `page.tab.${PreviewPanel}`;

/** `field.<id>`: the editor window's field with that id (controls.tsx). `photo.<slot>`: a photo picker (photo-picker.tsx). */
export type Anchor = (typeof ANCHORS)[number] | PageAnchor | `field.${string}` | `photo.${string}`;
