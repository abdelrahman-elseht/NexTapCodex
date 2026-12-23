import { DomainError } from "./errors";

export type PageLanguageCode = "en" | "ar";

/**
 * A page's language, in the order the published page reads it (publication.ts loadProfile: the profile's `language`, else the page row's).
 * The row's language is set once when the page is made and never changed, while the setup wizard writes the profile in the language the
 * owner picks; a check that read only the row refused a menu written in the wizard's language (browser test 851aa6d, an Arabic add-on group
 * on a page made as English: 400 invalid_catalog_options). `stored` is the row's, kept so a menu saved in it before still saves.
 */
export async function pageLanguages(db: D1Database, businessId: string, pageId: string): Promise<{ language: PageLanguageCode; stored: PageLanguageCode }> {
  const row = await db.prepare(`SELECT p.language AS stored, json_extract(s.content_json, '$.language') AS content
    FROM business_pages p LEFT JOIN page_sections s ON s.page_id = p.id AND s.section_kind = 'profile-view' AND json_valid(s.content_json)
    WHERE p.id = ? AND p.business_id = ? AND p.deleted_at IS NULL`).bind(pageId, businessId).first<{ stored: string | null; content: unknown }>();
  if (!row) throw new DomainError("page_not_found", 404);
  const stored: PageLanguageCode = row.stored === "ar" ? "ar" : "en";
  const language: PageLanguageCode = row.content === "ar" || row.content === "en" ? row.content : stored;
  return { language, stored };
}

/** Runs the check in the page's language; when the row's language differs and the check fails, a draft wholly in the row's language still passes. */
export function checkInPageLanguage(check: (language: PageLanguageCode) => void, languages: { language: PageLanguageCode; stored: PageLanguageCode }): void {
  try { check(languages.language); } catch (error) {
    if (languages.stored === languages.language) throw error;
    try { check(languages.stored); } catch { throw error; }
  }
}
