// Owns where each part the owner's pictures cut, fill or press sits in the guest page, and the script that opens a drawn
// page on its menu. Every selector here is checked against the guest page's own drawing and scripts
// (tests/unit/owner-page-parts.test.ts), so a redesign of the page cannot break a picture in silence. Excludes the cuts
// (picture-html.ts and each screen) and the renamable words (../look/word-places.ts).

export const PAGE_PARTS = {
  bar: ".site-head",
  place: ".site-head .site-place",
  hero: ".site-hero",
  heroLogo: ".site-hero-logo",
  heroName: ".site-hero-name",
  heroRating: ".site-hero-rating",
  news: ".update",
  newsTape: ".update .tape",
  buttonsBlock: ".home-do",
  buttons: "section.quick",
  services: "section:has(.flip)",
  reviews: "section:has(article.review)",
  branches: "section:has(.carousel > .photo-card)",
  gallery: "section:has(.gallery-card)",
  about: "section:has(.about-hl)",
  hours: "section:has(.hours-row)",
  faq: "#faq-band",
  footer: "#footer-host",
  footerTemplate: "#footer-tpl",
  menuTab: '.tab[data-index="1"]',
  cartTab: '.tab[data-index="2"]',
  chipsBar: ".chips-bar",
  chips: "#chips",
  chip: "button.chip",
  chipIn: ".chip-in",
  chipPhoto: ".chip-photo",
  chipText: ".chip-text",
  chipList: ".chip-list",
  itemCard: ".pc[data-i]",
  itemSheet: "#item-sheet",
  itemChoice: ".sel-row",
  itemMore: ".sheet-more",
  itemNote: ".sheet-note",
  itemFewer: "#qty-minus",
  itemMoreOf: "#qty-plus",
  bill: ".cart-summary",
  billRow: ".cart-sum-row",
  billTotal: ".bill-stub",
} as const;

/** Goes into a drawn page and presses the menu's tab until the page is on it with a card there. The cards alone do not say
 *  so: the page also builds them ahead, while it still shows Home. */
export const OPEN_MENU = `<script>(function(){var cover=document.getElementById("preloader");if(cover)cover.remove();document.documentElement.removeAttribute("data-loading");var tries=0,timer=setInterval(function(){var tab=document.querySelector('${PAGE_PARTS.menuTab}');var there=document.querySelector("${PAGE_PARTS.itemCard}");var on=tab&&tab.hasAttribute("aria-current");if(tab&&!on)tab.click();if((on&&there)||++tries>40)clearInterval(timer)},200)})()</script>`;
