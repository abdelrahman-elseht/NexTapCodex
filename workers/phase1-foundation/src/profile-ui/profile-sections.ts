// Validates the movable section identifiers accepted in profile drafts.
import { DomainError } from "../domain/errors";

export const movableProfileSectionIds = ["add-contact", "update", "contact-actions", "services", "top-picks", "reviews", "about", "gallery", "social-links", "opening-hours", "branches", "faq", "payment-options", "wifi"] as const;

export function validateProfileSectionLists(value: { sectionOrder?: unknown; hiddenSections?: unknown }): void {
  for (const key of ["sectionOrder", "hiddenSections"] as const) {
    const list = value[key];
    if (list === undefined) continue;
    if (!Array.isArray(list) || list.length > 20 || new Set(list).size !== list.length || list.some((id) => typeof id !== "string" || !(movableProfileSectionIds as readonly string[]).includes(id))) {
      throw new DomainError(key === "sectionOrder" ? "invalid_section_order" : "invalid_hidden_sections", 422);
    }
  }
}
