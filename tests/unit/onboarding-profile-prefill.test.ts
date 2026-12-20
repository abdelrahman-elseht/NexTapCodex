import { describe, expect, it } from "vitest";
import { prefillProfile } from "../../workers/phase1-foundation/src/onboarding/profile-prefill";
import { unconfiguredVisionModel, type RawProfileFields, type VisionTextModel } from "../../workers/phase1-foundation/src/onboarding/models";
import { ImageTooLargeError, ModelUnavailableError, type ClosedAnswer, type DecisionInput, type DecisionModel } from "../../workers/phase1-foundation/src/bot/models";
// Covers the wizard's profile prefill (onboarding/profile-prefill.ts) with scripted models: the guard before anything is read, GLM only reading, d1 checking each read value
// against its own source at the 0.85 gate, phone and WhatsApp always unsure, nothing invented, conflicts, logo and cover candidates.

const answer = (questionId: string, ...ranked: Array<[string, number]>): ClosedAnswer => ({ questionId, ranked: ranked.map(([optionId, confidence]) => ({ optionId, confidence })) });
const bytes = (name: string) => new TextEncoder().encode(name).buffer as ArrayBuffer;
const image = (name: string) => ({ mimeType: "image/jpeg", bytes: bytes(name) });
const contentOf = (input: DecisionInput) => input.image ? new TextDecoder().decode(input.image.bytes) : input.text ?? "";

interface Script {
  guard?: Record<string, ClosedAnswer>; kind?: Record<string, ClosedAnswer>;
  /** per content: d1's answer to "is this a real photograph?" for a cover candidate (default: a photograph at 0.9) */
  cover?: Record<string, ClosedAnswer>;
  /** per content: the answers to the fit and read questions, by question id; anything not listed is "yes" at 0.97 */
  checks?: Record<string, Record<string, ClosedAnswer>>;
  read?: Record<string, RawProfileFields>;
  tooLarge?: string[];
  /** What the writer suggests as the Arabic version of a Latin name (by name); unlisted names make it unavailable like the stand-in. */
  arabic?: Record<string, string | null>;
}
function models(script: Script) {
  const calls: Array<{ content: string; ids: string[] }> = []; const reads: string[] = []; const arabicAsked: string[] = [];
  const decision: DecisionModel = { classify: async (input) => {
    const content = contentOf(input);
    if (script.tooLarge?.includes(content)) throw new ImageTooLargeError(20000, 10000);
    calls.push({ content, ids: input.questions.map((question) => question.id) });
    return input.questions.map((question) => {
      if (question.id === "guard") return script.guard?.[content] ?? answer("guard", ["clean", 0.98]);
      if (question.id === "kind") return script.kind?.[content] ?? answer("kind", ["social", 0.9]);
      if (question.id === "cover") return script.cover?.[content] ?? answer("cover", ["photo", 0.9]);
      return script.checks?.[content]?.[question.id] ?? answer(question.id, ["yes", 0.97]);
    });
  } };
  const vision: VisionTextModel = { ...unconfiguredVisionModel, readProfileFields: async (source) => {
    const content = "image" in source ? new TextDecoder().decode(source.image.bytes) : source.text; reads.push(content);
    return script.read?.[content] ?? {};
  }, suggestArabicName: async (name) => { arabicAsked.push(name); const written = script.arabic?.[name]; if (written === undefined) throw new ModelUnavailableError("text"); return written; } };
  return { decision, vision, calls, reads, arabicAsked };
}
const run = (fake: ReturnType<typeof models>, images: string[], texts: string[] = []) =>
  prefillProfile(fake, { images: images.map(image), texts, batch: false });

describe("profile prefill", () => {
  it("reads each image, checks every value against its image, and gates ok at 0.85", async () => {
    const fake = models({
      kind: { logo: answer("kind", ["logo", 0.9]), shop: answer("kind", ["place", 0.8], ["food", 0.1]), insta: answer("kind", ["social", 0.9]) },
      read: { insta: { nameEn: "Nile Cafe", nameAr: "كافيه النيل", area: "Zamalek", phone: "+20 100 123 4567", address: "12 Nile St" }, logo: { nameEn: "Nile Cafe" } },
      checks: { insta: {
        "area:read": answer("area:read", ["yes", 0.6], ["partly", 0.3]), // below the gate: unsure
        "address:fit": answer("address:fit", ["no", 0.95]), // d1 is sure it is not the address: not offered
        "phone:fit": answer("phone:fit", ["yes", 0.99]), "phone:read": answer("phone:read", ["yes", 0.99]),
      } } });
    const result = await run(fake, ["logo", "shop", "insta"]);
    expect(result.refused).toBe(false);
    if (result.refused) return;
    expect(result.fields).toEqual({
      nameEn: { value: "Nile Cafe", status: "ok", source: { imageIndex: 0 } }, // the logo and the screenshot agree; the better-checked one wins
      nameAr: { value: "كافيه النيل", status: "ok", source: { imageIndex: 2 } },
      area: { value: "Zamalek", status: "unsure", source: { imageIndex: 2 } },
      phone: { value: "+201001234567", status: "unsure", source: { imageIndex: 2 } }, // always unsure
    });
    expect(result.logoCandidate).toEqual({ imageIndex: 0 });
    expect(result.coverCandidate).toEqual({ imageIndex: 1 });
    expect(fake.reads.sort()).toEqual(["insta", "logo", "shop"]);
  });

  it("asks the guard of every input first and reads nothing when one is refused", async () => {
    const fake = models({ guard: { bad: answer("guard", ["instructions", 0.95]) } });
    const result = await run(fake, ["fine"], ["bad"]);
    expect(result).toEqual({ refused: true, reason: "instructions" });
    expect(fake.reads).toEqual([]);
    expect(fake.calls.every((call) => !call.ids.some((id) => id.includes(":")))).toBe(true);
  });

  it("still uses an input the guard is only unsure about", async () => {
    const fake = models({ guard: { shaky: answer("guard", ["clean", 0.6], ["unrelated", 0.3]) }, read: { shaky: { nameEn: "Nile Cafe" } } });
    const result = await run(fake, ["shaky"]);
    expect(result).toMatchObject({ refused: false, fields: { nameEn: { status: "ok" } } });
  });

  it("leaves out what nothing read and what d1 is sure is wrong, and never offers a value that is not in the owner's text", async () => {
    const fake = models({ read: { photo: {}, "Call us on 0100 123 4567, Nile Cafe": { nameEn: "Nile Cafe", phone: "01001234567", address: "5 Invented Street", area: "Zamalek" } } });
    const result = await run(fake, ["photo"], ["Call us on 0100 123 4567, Nile Cafe"]);
    if (result.refused) throw new Error("refused");
    expect(result.fields).toEqual({ nameEn: { value: "Nile Cafe", status: "ok", source: null }, phone: { value: "01001234567", status: "unsure", source: null } });
    expect(fake.calls.filter((call) => call.content.startsWith("Call us")).flatMap((call) => call.ids)).toEqual(["guard", "nameEn:fit", "phone:fit"]);
  });

  it("makes a sure value unsure when another input disagrees with it, and keeps the better-checked one", async () => {
    const fake = models({ read: { a: { nameEn: "Nile Cafe" }, b: { nameEn: "Nile Coffee House" } },
      checks: { b: { "nameEn:fit": answer("nameEn:fit", ["yes", 0.9]), "nameEn:read": answer("nameEn:read", ["yes", 0.88]) } } });
    const result = await run(fake, ["a", "b"]);
    if (result.refused) throw new Error("refused");
    expect(result.fields.nameEn).toEqual({ value: "Nile Cafe", status: "unsure", source: { imageIndex: 0 } });
  });

  it("writes the Arabic name from a Latin-only name as an unsure suggestion, and never when the screenshot printed an Arabic name or the writer has nothing", async () => {
    const read = { insta: { nameEn: "Griffin" }, both: { nameEn: "Griffin", nameAr: "جريفين كافيه" } };
    const written = await run(models({ read, arabic: { Griffin: "جريفين" } }), ["insta"]);
    if (written.refused) throw new Error("refused");
    expect(written.fields.nameAr).toEqual({ value: "جريفين", status: "unsure", source: { imageIndex: 0 } });
    expect(written.fields.nameEn?.status).toBe("ok");
    const printed = models({ read, arabic: { Griffin: "جريفين" } });
    const kept = await run(printed, ["both"]);
    if (kept.refused) throw new Error("refused");
    expect(kept.fields.nameAr).toEqual({ value: "جريفين كافيه", status: "ok", source: { imageIndex: 0 } });
    expect(printed.arabicAsked).toEqual([]);
    // no usable Arabic, or the writer is unavailable: the field stays empty and the Latin text is never copied into it
    for (const arabic of [{ Griffin: null }, {}]) {
      const none = await run(models({ read, arabic }), ["insta"]);
      if (none.refused) throw new Error("refused");
      expect(none.fields.nameAr).toBeUndefined();
    }
  });

  const coverOf = async (fake: ReturnType<typeof models>, ids: string[]) => {
    const result = await run(fake, ids);
    if (result.refused) throw new Error("refused");
    return result.coverCandidate;
  };

  it("never takes a poster, text graphic or screenshot as the cover, even when d1 calls it a photo of the place: the next plain photograph wins, else there is no cover", async () => {
    const kind = { poster: answer("kind", ["place", 0.9]), shop: answer("kind", ["place", 0.8]), dish: answer("kind", ["food", 0.9]) };
    const cover = { poster: answer("cover", ["graphic", 0.9]), dish: answer("cover", ["screenshot", 0.8], ["photo", 0.1]) };
    expect(await coverOf(models({ kind, cover }), ["poster", "shop"])).toEqual({ imageIndex: 1 });
    expect(await coverOf(models({ kind, cover }), ["poster", "dish"])).toBeNull();
    // d1 unsure whether it is a photograph: not a cover either
    expect(await coverOf(models({ kind, cover: { shop: answer("cover", ["photo", 0.45], ["graphic", 0.4]) } }), ["shop"])).toBeNull();
    // a place photograph still beats a food one
    expect(await coverOf(models({ kind }), ["dish", "shop"])).toEqual({ imageIndex: 1 });
  });

  it("skips a photo that is too big or confidently unrelated, and does not read a food photo, which can still be the cover", async () => {
    const fake = models({ tooLarge: ["huge"], kind: { junk: answer("kind", ["other", 0.9]), plate: answer("kind", ["food", 0.8]) } });
    const result = await run(fake, ["huge", "junk", "plate"]);
    if (result.refused) throw new Error("refused");
    expect(result.skipped).toEqual([{ imageIndex: 0, reason: "unreadable_photo" }, { imageIndex: 1, reason: "unrelated_photo" }]);
    expect(fake.reads).toEqual([]);
    expect(result.coverCandidate).toEqual({ imageIndex: 2 });
    expect(result.logoCandidate).toBeNull();
  });

  it("does not name a logo or cover when d1 is not sure what a photo is", async () => {
    const result = await run(models({ kind: { vague: answer("kind", ["logo", 0.4], ["place", 0.35]) } }), ["vague"]);
    expect(result).toMatchObject({ refused: false, logoCandidate: null, coverCandidate: null });
  });

  it("lets a model outage through for the route to answer 503", async () => {
    const down: DecisionModel = { classify: async () => { throw new ModelUnavailableError("decision"); } };
    await expect(prefillProfile({ decision: down, vision: unconfiguredVisionModel }, { images: [image("x")], texts: [], batch: false })).rejects.toBeInstanceOf(ModelUnavailableError);
  });
});
