// Owns the limits of a photo sent to the AI models during onboarding (menu and brand reading): the types the decision
// model reads, the byte cap that keeps one request inside the Worker's memory, and the longest side that keeps Liquid d1
// under its 10,000-patch limit (49x49 patches of 32 px at most; bot/image-size.ts). The route checks them
// (routes/owner-onboarding.ts) and the owner's browser makes its reading copy to fit them (browser-media/ai-reading-copy.ts).
// The staff check page's inline script (routes/staff-ai-check.ts) repeats the pixel limit as plain text; keep them equal.
export const AI_IMAGE_MAX_BYTES = 600_000;
export const AI_IMAGE_MAX_SIDE = 1568;
export const AI_IMAGE_TYPES: readonly string[] = ["image/jpeg", "image/png"];
