type TestimonialSection = Readonly<Record<string, unknown>>;

const escapeHtml = (value: string): string => value.replace(/[&<>"']/g, character => ({
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
})[character]!);

function text(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Render only the manually authored testimonial fields from a validated section. */
export function renderTestimonialsSection(section: TestimonialSection, language: string): string {
  if (section.kind !== "testimonials" || !record(section.content) || !Array.isArray(section.content.items)) return "";

  const lang = language === "ar" ? "ar" : "en";
  return section.content.items.map(item => {
    if (!record(item) || item.enabled === false) return "";

    const quote = text(item.quote);
    if (!quote) return "";

    const author = text(item.authorName);
    const context = text(item.context);
    const attribution = [
      author ? `<cite>${escapeHtml(author)}</cite>` : "",
      context ? `<span class="testimonial-context">${escapeHtml(context)}</span>` : "",
    ].filter(Boolean).join(" ");

    return `<figure class="testimonial"><blockquote lang="${lang}"><p>${escapeHtml(quote)}</p></blockquote>${attribution ? `<figcaption>${attribution}</figcaption>` : ""}</figure>`;
  }).filter(Boolean).join("");
}
