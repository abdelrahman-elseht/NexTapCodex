// Owns publish-time profile completeness and accepted rating formats; draft edits stay partial.
import { DomainError } from "./errors";
import { validateProfileGallery } from "./profile-gallery";
import { parseOrderRemote } from "./order-later";
import { parseOrderTimes } from "./order-times";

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
export function validateProfileContentFields(value: unknown): void {
  if (!value || typeof value !== "object" || Array.isArray(value)) return;
  const profile = value as { testimonials?: unknown };
  const testimonials = Array.isArray(profile.testimonials) ? profile.testimonials : [];
  const noteInvalid = testimonials.some((entry) => {
    const note = entry && typeof entry === "object" ? (entry as { note?: unknown }).note : undefined;
    return note !== undefined && note !== null && (typeof note !== "string" || note.length > MAX_TESTIMONIAL_NOTE_LENGTH);
  });
  if (noteInvalid) throw new DomainError("invalid_profile_review_note", 422);
  validateProfileGallery(value);
  validateProfileBranchLinks(value);
  parseOrderTimes((value as { orderTimes?: unknown }).orderTimes);
  parseOrderRemote((value as { orderRemote?: unknown }).orderRemote);
}

/** A branch card opens its map link or another link the owner chose; that other link must be a full https address. */
export function validateProfileBranchLinks(value: unknown): void {
  if (!value || typeof value !== "object" || Array.isArray(value)) return;
  const branches = (value as { branches?: unknown }).branches;
  if (!Array.isArray(branches)) return;
  const invalid = branches.some((entry) => {
    if (!entry || typeof entry !== "object") return false;
    const { tapTo, linkHref } = entry as { tapTo?: unknown; linkHref?: unknown };
    if (tapTo !== undefined && tapTo !== "maps" && tapTo !== "link") return true;
    if (linkHref === undefined || linkHref === "") return tapTo === "link";
    return typeof linkHref !== "string" || !isHttpsUrl(linkHref);
  });
  if (invalid) throw new DomainError("invalid_profile_branch_link", 422);
}

function isHttpsUrl(value: string): boolean {
  if (value.length > 2048 || /[\\\s]/.test(value)) return false;
  try {
    const url = new URL(value);
    return url.protocol === "https:" && Boolean(url.hostname);
  } catch {
    return false;
  }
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
