import { describe, expect, it } from "vitest";
import type { ProfileModel } from "@/apps/owner/screens/live-editor/profile-model";
import { aboutOneSided, applyVoice, canPutBack, lineOneSided, putBack, voiceInBoth } from "@/apps/owner/screens/setup/screens/voice-apply";
import { sampleOf, VOICE_WORDS, VOICES } from "@/apps/owner/screens/setup/screens/voice-lines";
import { cardText, isFull, listedVoices, NO_CHOICE, tickedOf, toggled, type VoiceChoice } from "@/apps/owner/screens/setup/screens/voice-pick";
import { footerLineIn, withFooterLine } from "@/apps/owner/screens/setup/screens/bottom-line";
import { noteIn, withSaved } from "@/apps/owner/screens/setup/screens/words-bottom";
import { buttonRows, cartRows, titleIds } from "@/apps/owner/screens/setup/screens/words-data";
import type { BrandSuggestion } from "@/apps/owner/screens/onboarding/types";
import type { SetupPlan } from "@/apps/owner/screens/setup/flow";
import { isPlainLabel, PAGE_LABELS, type LabelId } from "@/workers/phase1-foundation/src/domain/profile-labels";
import { MAX_FOOTER_TEXT } from "@/workers/phase1-foundation/src/domain/profile-contacts";

const page = (patch: Record<string, unknown> = {}) => ({ language: "en", languageSwitch: true, businessName: "Nile Cup", location: "Maadi", about: { body: "" }, labels: {}, ...patch }) as unknown as ProfileModel;
const context = (model: ProfileModel, suggestion: BrandSuggestion | null = null) => ({ model, suggestion, presetId: "cafe" });
const choice = (patch: Partial<VoiceChoice> = {}): VoiceChoice => ({ ...NO_CHOICE, ...patch });
type Written = ProfileModel & { about: { body: string; i18n: { ar: { body: string } } }; labels: Record<string, unknown> & { i18n: { ar: Record<string, string> } };
  visitorMessages: Record<string, unknown> & { i18n: { ar: Record<string, string> } }; i18n: { ar: { footerText: string } } };
const apply = (model: ProfileModel, ticked: Parameters<typeof applyVoice>[1], picked = choice(), suggestion: BrandSuggestion | null = null) => {
  const result = applyVoice(model, ticked, picked, context(model, suggestion));
  return { ...result, model: result.model as Written };
};

describe("new setup: voice", () => {
  it("ticks the closest voice by itself and keeps the two ticked when a third is pressed", () => {
    expect(tickedOf(choice(), null)).toEqual(["friendly"]);
    expect(tickedOf(choice(), { tone: "traditional" } as BrandSuggestion)).toEqual(["traditional"]);
    expect(toggled(["friendly", "premium"], "playful")).toEqual(["friendly", "premium"]);
    expect([isFull(["friendly", "premium"], "playful"), isFull(["friendly", "premium"], "premium")]).toEqual([true, false]);
    expect(toggled(["friendly"], "friendly")).toEqual([]);
    expect(listedVoices(choice(), { tone: "formal" } as BrandSuggestion)).toEqual(["formal", "friendly", "premium", "traditional"]);
  });

  it("has ready words for every voice that the page can hold", () => {
    for (const voice of VOICES) for (const language of ["en", "ar"] as const) {
      const words = VOICE_WORDS[voice][language];
      for (const [id, text] of Object.entries(words.labels)) {
        expect(text.length, `${voice} ${language} ${id}`).toBeLessThanOrEqual(PAGE_LABELS[id as LabelId].max);
        expect(isPlainLabel(text), `${voice} ${language} ${id}`).toBe(true);
      }
      expect(words.footer("Maadi").length).toBeLessThanOrEqual(MAX_FOOTER_TEXT);
      expect(sampleOf(voice, language, { name: "Nile Cup", area: "Maadi" }, "cafe")).toMatch(/Nile Cup|Maadi/);
    }
  });

  it("writes the About, the titles, the messages and the bottom line in both languages with no request", () => {
    const { model, writing } = apply(page(), ["friendly", "premium"]);
    expect(model.about.body).toBe(cardText("friendly", "en", choice(), context(page())));
    expect(model.about.i18n.ar.body).toBe(cardText("friendly", "ar", choice(), context(page())));
    expect(model.visitorMessages.i18n.ar.bookNow).toBe(VOICE_WORDS.friendly.ar.messages.bookNow);
    expect(model.footerText).toBe(VOICE_WORDS.premium.en.footer("Maadi"));
    expect(model.i18n.ar.footerText).toBe(VOICE_WORDS.premium.ar.footer("Maadi"));
    expect(writing).toEqual({ tone: "friendly", mix: "premium" });
  });

  it("replaces on a later pick only what a voice wrote, never the owner's own words", () => {
    const first = apply(page(), ["friendly"]);
    const typed = { ...first.model, footerText: "Since 1998", about: { ...first.model.about, body: "My own story." } } as ProfileModel;
    const second = apply(typed, ["premium"], choice({ applied: first.applied }));
    expect([second.model.footerText, footerLineIn(second.model, "ar")]).toEqual(["Since 1998", ""]);
    expect(second.model.about.body).toBe("My own story.");
    expect(second.model.about.i18n?.ar).toBeUndefined();
  });

  it("puts the owner's own lines on the page as typed, leaves the other language empty and hands them to the card wording", () => {
    const own = choice({ own: { en: "Come on in,  the coffee is on" } });
    const { model, writing } = apply(page(), ["own", "playful"], own);
    expect(model.about.body).toBe("Come on in,  the coffee is on");
    expect(model.about.i18n?.ar).toBeUndefined();
    expect(writing).toMatchObject({ tone: "playful", like: "Come on in,  the coffee is on" });
    // added beside the voice that was ticked by itself, the owner's lines still are the About
    expect(apply(page(), ["friendly", "own"], own).model.about.body).toBe("Come on in,  the coffee is on");
  });

  it("never mixes an About the owner has in one language with a voice's text in the other", () => {
    const held = page({ about: { body: "My own story." } });
    expect(aboutOneSided(held, ["friendly"], choice(), context(held))).toBe("en");
    const kept = apply(held, ["friendly"]);
    expect([kept.model.about.body, kept.model.about.i18n?.ar]).toEqual(["My own story.", undefined]);
    // a voice's Arabic from before the owner rewrote the English goes too
    const first = apply(page(), ["friendly"]);
    const rewritten = { ...first.model, about: { ...first.model.about, body: "My own story." } } as ProfileModel;
    expect(apply(rewritten, ["premium"], choice({ applied: first.applied })).model.about.i18n?.ar).toBeUndefined();
    // one press: the voice's words in both
    const both = voiceInBoth("about", held, ["friendly"], choice(), context(held));
    const written = both.model as Written;
    expect([written.about.body, written.about.i18n.ar.body]).toEqual([cardText("friendly", "en", choice(), context(held)), cardText("friendly", "ar", choice(), context(held))]);
    // Undo brings the owner's own back, and is not offered over words typed since
    const pressed = choice({ applied: both.applied, before: both.before });
    expect(canPutBack("about", both.model, pressed, context(both.model))).toBe(true);
    expect(putBack("about", both.model, pressed).about).toEqual(held.about);
    const typed = { ...both.model, about: { ...both.model.about, body: "Typed since." } } as ProfileModel;
    expect(canPutBack("about", typed, pressed, context(typed))).toBe(false);
    // the choice never touches an About the owner has in both languages
    const two = page({ about: { body: "Mine.", i18n: { ar: { body: "بتاعتي." } } } });
    expect(aboutOneSided(two, ["friendly"], choice(), context(two))).toBeNull();
    expect(voiceInBoth("about", two, ["friendly"], choice(), context(two)).model.about.body).toBe("Mine.");
  });

  it("treats a bottom line the owner has in one language the same way", () => {
    const held = page({ footerText: "Since 1998" });
    expect(lineOneSided(held, ["friendly"], choice(), context(held))).toBe("en");
    const kept = apply(held, ["friendly"]).model;
    expect([kept.footerText, footerLineIn(kept, "ar")]).toEqual(["Since 1998", ""]);
    const pressed = voiceInBoth("line", held, ["friendly"], choice(), context(held));
    expect([pressed.model.footerText, footerLineIn(pressed.model, "ar")]).toEqual([VOICE_WORDS.friendly.en.footer("Maadi"), VOICE_WORDS.friendly.ar.footer("Maadi")]);
    const back = putBack("line", pressed.model, choice({ before: pressed.before }));
    expect([back.footerText, footerLineIn(back, "ar")]).toEqual(["Since 1998", ""]);
    // a line in both languages is the owner's to keep
    const two = withFooterLine(held, "ar", "من ١٩٩٨");
    expect(lineOneSided(two, ["friendly"], choice(), context(two))).toBeNull();
    expect(voiceInBoth("line", two, ["friendly"], choice(), context(two)).model.footerText).toBe("Since 1998");
  });
});

describe("new setup: words", () => {
  const plan = (patch: Partial<SetupPlan>) => ({ catalog: false, cart: false, offers: false, loyalty: false, ringing: false, staffExtras: false, waiterScan: false, ...patch }) as SetupPlan;

  it("lists only the words the plan's page shows", () => {
    expect(buttonRows(plan({})).map((row) => row.where)).toEqual(["big", "cards", "small", "small"]);
    expect(buttonRows(plan({ catalog: true, cart: true, offers: true })).at(-1)?.ids).toEqual(["addToCart"]);
    expect(cartRows(plan({ catalog: true }))).toEqual([]);
    expect(titleIds()).not.toContain("menuTitle");
  });

  it("keeps the bottom line and the saved note in the page's language and the other one", () => {
    const both = withFooterLine(withFooterLine(page(), "en", "See you "), "ar", "نراكم");
    expect([footerLineIn(both, "en"), footerLineIn(both, "ar")]).toEqual(["See you", "نراكم"]);
    expect(footerLineIn(withFooterLine(both, "ar", " "), "ar")).toBe("");
    const noted = withSaved(withSaved(page(), { hours: true, note: { code: "en", text: "Ask for Sam" } }), { note: { code: "ar", text: "اسأل عن سام" } });
    expect(noted.savedContact).toEqual({ hours: true, description: false, note: "Ask for Sam", i18n: { ar: { note: "اسأل عن سام" } } });
    expect(noteIn(noted, "ar")).toBe("اسأل عن سام");
  });
});
