type SectionRecord = Readonly<Record<string, unknown>>;
type ImageRenderer = (mediaId: unknown, altText: unknown) => string;
type HrefValidator = (href: unknown) => string;

const escapeHtml = (value: unknown): string => String(value ?? "").replace(/[&<>"']/g, (character) => ({
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
})[character]!);

const text = (value: unknown): string => typeof value === "string" ? value.trim() : "";
const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** Render catalog and schedule sections as a static, scrollable card rail. */
export function renderCardsSection(
  section: SectionRecord,
  language: "en" | "ar",
  renderImage: ImageRenderer,
  safeHref: HrefValidator,
): string {
  if (section.enabled === false || !["services", "featured_items", "announcements", "offers"].includes(String(section.kind))) return "";

  const content = isRecord(section.content) ? section.content : {};
  const cards = sectionCards(content);
  const renderedCards = cards.map((card) => renderCard(card, language, renderImage, safeHref)).filter(Boolean);
  if (!renderedCards.length) return "";

  const kind = String(section.kind);
  const heading = text(section.title);
  return renderCardRail(kind, heading, language, renderedCards);
}

function renderCardRail(kind: string, heading: string, language: "en" | "ar", cards: string[]): string {
  const title = heading || railLabel(kind, language);
  const headingHtml = heading ? "<h2>" + escapeHtml(heading) + "</h2>" : "";
  return "<section class=\"profile-card-section\">" + headingHtml
    + "<ul class=\"profile-card-rail\" aria-label=\"" + escapeHtml(title)
    + "\" tabindex=\"0\" style=\"display:flex;gap:1rem;overflow-x:auto;overscroll-behavior-inline:contain;scroll-snap-type:inline mandatory;padding:0.25rem 0.25rem 1rem;list-style:none\">"
    + "<li class=\"profile-card-rail__spacer\" aria-hidden=\"true\" style=\"flex:0 0 0.25rem\"></li>"
    + cards.join("")
    + "<li class=\"profile-card-rail__spacer\" aria-hidden=\"true\" style=\"flex:0 0 0.25rem\"></li></ul></section>";
}

function railLabel(kind: string, language: "en" | "ar"): string {
  const labels: Record<string, [string, string]> = {
    services: ["Services", "الخدمات"],
    featured_items: ["Featured items", "العناصر المميزة"],
    announcements: ["Announcements", "الإعلانات"],
    offers: ["Offers", "العروض"],
  };
  const [english, arabic] = labels[kind] ?? labels.services;
  return language === "ar" ? arabic : english;
}

function sectionCards(content: Record<string, unknown>): Record<string, unknown>[] {
  const cards = Array.isArray(content.cards) ? content.cards : [];
  const source = cards.length ? cards : content.items;
  return Array.isArray(source) ? source.filter(isRecord) : [];
}

function renderCard(
  card: Record<string, unknown>,
  language: "en" | "ar",
  renderImage: ImageRenderer,
  safeHref: HrefValidator,
): string {
  if (card.enabled === false) return "";

  const title = text(card.title) || text(card.label);
  const description = text(card.description) || text(card.subtitle);
  const image = renderCardImage(card, title, description, renderImage);
  const content = renderCardContent(title, description);
  const action = renderCardAction(card, title, language, safeHref);
  const body = image + content + action;
  if (!body) return "";
  return "<li class=\"profile-card-rail__item\" style=\"flex:0 0 min(86%,22rem);scroll-snap-align:start\"><article>"
    + body + "</article></li>";
}

function renderCardImage(
  card: Record<string, unknown>,
  title: string,
  description: string,
  renderImage: ImageRenderer,
): string {
  const mediaId = card.imageMediaId;
  if (typeof mediaId !== "string" || !mediaId) return "";
  const alt = title || description ? "" : text(card.alt);
  return renderImage(mediaId, alt);
}

function renderCardContent(title: string, description: string): string {
  const heading = title ? "<h3>" + escapeHtml(title) + "</h3>" : "";
  const summary = description ? "<p>" + escapeHtml(description) + "</p>" : "";
  return heading + summary;
}

function renderCardAction(
  card: Record<string, unknown>,
  title: string,
  language: "en" | "ar",
  safeHref: HrefValidator,
): string {
  const cta = isRecord(card.cta) ? card.cta : {};
  const href = safeHref(cta.href);
  if (!href) return "";
  const label = text(cta.label) || title || (language === "ar" ? "عرض التفاصيل" : "View details");
  return "<p><a href=\"" + escapeHtml(href) + "\">" + escapeHtml(label) + "</a></p>";
}
