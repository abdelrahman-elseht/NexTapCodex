// Owns the limits of a photo sent to the AI models during onboarding (menu and brand reading): the types the decision
// model reads, the byte cap that keeps one request inside the Worker's memory, and the longest side that keeps Liquid d1
// under its 10,000-patch limit (49x49 patches of 32 px at most; bot/image-size.ts). The route checks them
// (routes/owner-onboarding.ts) and the owner's browser makes its reading copy to fit them (browser-media/ai-reading-copy.ts).
// The menu read has a second, larger copy for the vision model (GLM), which reads small print and old-style digits: capped by pixels (not by the long side, so a tall
// phone screenshot keeps its width) and by a byte cap of its own; d1 never sees it. The menu route accepts it as `readDataBase64` next to the d1 copy.
// The staff check page's inline script (routes/staff-ai-check.ts) repeats the pixel limit as plain text; keep them equal.
export const AI_IMAGE_MAX_BYTES = 600_000;
export const AI_IMAGE_MAX_SIDE = 1568;
export const AI_IMAGE_TYPES: readonly string[] = ["image/jpeg", "image/png"];
/** The menu read copy for the vision model: at most this many pixels (a 1125x2436 phone screenshot, 2.74 MP, goes native) and these bytes (about 1.07 MB as base64, 20 photos fit a request). */
export const AI_MENU_READ_MAX_PIXELS = 3_000_000;
export const AI_MENU_READ_MAX_BYTES = 800_000;
/** The browser stops sending read copies once their total passes this, so a 20-photo request stays inside the Worker's memory; later photos are read from the d1 copy. */
export const AI_MENU_READ_TOTAL_BYTES = 12_000_000;
