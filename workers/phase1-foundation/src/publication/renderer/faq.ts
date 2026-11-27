type FaqItem = Readonly<Record<string, unknown>>;

function isRecord(value: unknown): value is FaqItem {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function text(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  })[character]!);
}

/** Render FAQ entries as native disclosures that remain usable without JavaScript. */
export function renderFaqSection(section: Readonly<Record<string, unknown>>, language: "en" | "ar"): string {
  if (section.kind !== "faq" || !isRecord(section.content) || !Array.isArray(section.content.items)) return "";

  const lang = language === "ar" ? "ar" : "en";
  return section.content.items.map((value) => {
    if (!isRecord(value) || value.enabled === false) return "";

    const question = text(value.label) || text(value.question);
    const answer = text(value.value) || text(value.answer);
    if (!question || !answer) return "";

    return `<details lang="${lang}"><summary>${escapeHtml(question)}</summary><p>${escapeHtml(answer)}</p></details>`;
  }).filter(Boolean).join("");
}
