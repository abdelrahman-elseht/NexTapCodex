// Owns publish-time profile completeness and accepted rating formats; draft edits stay partial.
import { DomainError } from "./errors";
import { isWifiQrSvg } from "../profile-ui/profile-wifi-qr";

export function validateProfileRatings(value: unknown): void {
  if (!value || typeof value !== "object" || Array.isArray(value)) return;
  const profile = value as { rating?: unknown; testimonials?: unknown };
  const ratings = [profile.rating, ...(Array.isArray(profile.testimonials)
    ? profile.testimonials.map((entry) => entry && typeof entry === "object" ? (entry as { rating?: unknown }).rating : undefined)
    : [])].filter((rating) => rating !== undefined && rating !== null && rating !== "");
  if (ratings.some((rating) => typeof rating !== "string" || !/^\d(?:\.\d)?$/.test(rating) || Number(rating) > 5)) {
    throw new DomainError("invalid_profile_rating", 422);
  }
}

export const MAX_SOCIAL_HANDLE_LENGTH = 60;

export function validateProfileSocialHandles(value: unknown): void {
  if (!value || typeof value !== "object" || Array.isArray(value)) return;
  const links = (value as { socialLinks?: unknown }).socialLinks;
  if (!Array.isArray(links)) return;
  const invalid = links.some((entry) => {
    const handle = entry && typeof entry === "object" ? (entry as { handle?: unknown }).handle : undefined;
    return handle !== undefined && handle !== null && (typeof handle !== "string" || handle.length > MAX_SOCIAL_HANDLE_LENGTH);
  });
  if (invalid) throw new DomainError("invalid_profile_social_handle", 422);
}

export const MAX_TESTIMONIAL_NOTE_LENGTH = 60;

// Site page text fields: all optional, so drafts saved before they existed stay valid.
// A top pick name may hold one line break ("Northside\nFlat White"); more than one is rejected.
export function validateProfileContentFields(value: unknown): void {
  if (!value || typeof value !== "object" || Array.isArray(value)) return;
  const profile = value as { testimonials?: unknown; topPicks?: unknown; wifi?: { qrSvg?: unknown } };
  const qrSvg = profile.wifi?.qrSvg;
  if (qrSvg != null && !isWifiQrSvg(qrSvg)) throw new DomainError("invalid_wifi_qr_svg", 422);
  const testimonials = Array.isArray(profile.testimonials) ? profile.testimonials : [];
  const noteInvalid = testimonials.some((entry) => {
    const note = entry && typeof entry === "object" ? (entry as { note?: unknown }).note : undefined;
    return note !== undefined && note !== null && (typeof note !== "string" || note.length > MAX_TESTIMONIAL_NOTE_LENGTH);
  });
  if (noteInvalid) throw new DomainError("invalid_profile_review_note", 422);
  const picks = Array.isArray(profile.topPicks) ? profile.topPicks : [];
  const pickNameInvalid = picks.some((entry) => {
    const name = entry && typeof entry === "object" ? (entry as { name?: unknown }).name : undefined;
    return typeof name === "string" && name.split("\n").length > 2;
  });
  if (pickNameInvalid) throw new DomainError("invalid_profile_top_pick_name", 422);
}

export function validatePublishableProfile(value: unknown): void {
  const profile = value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
  const missing: string[] = [];
  if (typeof profile.businessName !== "string" || !profile.businessName.trim()) missing.push("profile-hero");
  const contact = profile.contact && typeof profile.contact === "object" && !Array.isArray(profile.contact)
    ? profile.contact as Record<string, unknown> : {};
  if (!nonempty(contact.phone) && !nonempty(contact.whatsapp)) missing.push("contact-actions");
  if (missing.length) throw new DomainError("profile_view_invalid", 422, "profile_view_invalid", { missing });
}

function nonempty(value: unknown): boolean {
  return typeof value === "string" && value.trim().length > 0;
}
