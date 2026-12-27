// The owner's line at the bottom of the page, in either language: the page's own language on the page itself, the other
// beside it in `i18n`. Pure. Used by the voice screen's writing and the "words" screen's "Bottom" tab.
import type { ProfileModel } from "@/apps/owner/screens/live-editor/profile-model";
import type { Locale } from "../../onboarding/types";

export const footerLineIn = (page: ProfileModel, code: Locale) => (code === page.language ? page.footerText ?? "" : String((page.i18n as Record<string, { footerText?: string }> | undefined)?.[code]?.footerText ?? ""));

export function withFooterLine(page: ProfileModel, code: Locale, text: string): ProfileModel {
  const words = text.trim();
  if (code === page.language) {
    const next = { ...page };
    if (words) next.footerText = words; else delete next.footerText;
    return next;
  }
  const i18n = { ...(page.i18n as Record<string, Record<string, unknown>> | undefined) };
  const own = { ...i18n[code] };
  if (words) own.footerText = words; else delete own.footerText;
  if (Object.keys(own).length) i18n[code] = own; else delete i18n[code];
  return { ...page, i18n };
}
