// Owns reading which social platform a link belongs to, for the tap counter, the footer glyphs and the page's list of
// numbers and links. Excludes the counting itself (profile-tracking.ts).
export const socialPlatforms = ["instagram", "facebook", "tiktok", "x", "youtube", "linkedin", "snapchat", "telegram", "website", "other"] as const;

export function socialPlatform(link: { href?: string; icon?: string }): typeof socialPlatforms[number] {
  const source = `${link.href ?? ""} ${link.icon ?? ""}`.toLowerCase();
  if (/\b(?:x\.com|twitter\.com)\b/.test(source)) return "x";
  if (/\b(?:t\.me|telegram)\b/.test(source)) return "telegram";
  for (const platform of socialPlatforms.slice(0, 3).concat(socialPlatforms.slice(4, 7))) if (source.includes(platform)) return platform;
  try {
    const host = new URL(link.href ?? "").hostname.toLowerCase().replace(/^www\./, "");
    if (host && !["instagram.com", "facebook.com", "tiktok.com", "youtube.com", "linkedin.com", "snapchat.com", "t.me"].some((domain) => host === domain || host.endsWith(`.${domain}`))) return "website";
  } catch { /* An invalid or relative link is classified as other. */ }
  return "other";
}
