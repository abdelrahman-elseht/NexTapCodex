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
  "share.qr", "share.actions",
  "pages.view", "pages.publish",
  "editor.done",
  "wifi.network", "wifi.ask",
  "schedules.new",
  "collaborators.invite",
  "requests.send",
  "loyalty.program", "loyalty.on", "loyalty.stamps", "loyalty.reward", "loyalty.minimum", "loyalty.save",
  "loyalty.cashiers", "loyalty.add-cashier", "loyalty.counter-mode",
  "pager.connect", "pager.counter", "pager.test",
] as const;

export type Anchor = (typeof ANCHORS)[number];
