// Owns the button that opens the report page inside Telegram: the owner app's address and the day or range it opens on.
// Excludes the page (apps/owner/report/) and its figures (report-page.ts).
import type { Env } from "../env";
import type { TelegramButton } from "./telegram-api";
import { reportText } from "./texts";

/** The owner app's https origin, the one invitations open; null when it is not set, and then there is no button. */
export function reportOrigin(env: Pick<Env, "OWNER_INVITATION_URL_TEMPLATE">): string | null {
  try {
    const url = new URL(env.OWNER_INVITATION_URL_TEMPLATE ?? "");
    return url.protocol === "https:" ? url.origin : null;
  } catch { return null; }
}

/** One row with the button, or none without an origin. */
export const reportRow = (origin: string | null | undefined, open: { day: string } | { range: "7" | "30" }): TelegramButton[][] =>
  origin ? [[{ text: reportText.openReport, callbackData: "", webApp: `${origin}/report/?${new URLSearchParams(open)}` }]] : [];
