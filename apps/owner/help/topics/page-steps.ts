// The steps every guest page lesson shares: go to Pages, tap a part, save, close, publish. Button names are quoted as the
// app shows them in each language.
import type { Anchor, PageSection } from "../anchors";
import type { Step, Topic, Words } from "../types";

const WAIT = { en: "Wait a moment.", ar: "استنى لحظة." };
const UNSEEN = { en: "Guests do not see it yet", ar: "العملاء لسه مش شايفينه" };
const MENU = { anchor: "nav.menu", say: { en: "Tap the menu button.", ar: "دوس على زرار القايمة." } } as const;

export const openPages: Step = {
  kind: "see", anchor: "nav.pages", appears: "pages.publish", opens: "pages", via: MENU,
  title: { en: "Go to Pages", ar: "روح للصفحات" }, short: { en: "Go to Pages", ar: "روح للصفحات" },
  say: { en: "Tap Pages.", ar: "دوس «الصفحات»." },
};

export const openMedia: Step = {
  kind: "see", anchor: "nav.media", appears: "media.screen", opens: "media", via: MENU,
  title: { en: "Go to Media", ar: "روح للوسائط" }, short: { en: "Go to Media", ar: "روح للوسائط" },
  say: { en: "Tap Media.", ar: "دوس «الوسائط»." },
};

/** A tap on a part of the preview, which opens its editor window. */
export const openPart = (section: PageSection, appears: Anchor, name: Words, say: Words): Step => ({
  kind: "see", anchor: `page.${section}`, appears, screen: "pages", title: name, short: name, say,
});

export const look = (anchor: Anchor, title: Words, say: Words, more: Partial<Step> = {}): Step => ({
  kind: "read", anchor, screen: "pages", title, short: title, say, ...more,
});

export const save: Step = {
  kind: "done", anchor: "editor.done", screen: "pages",
  title: { en: "Save it: only you see it", ar: "احفظه: انت بس اللي شايفه" }, short: { en: "Save it", ar: "احفظ" },
  say: { en: "Tap Done.", ar: "دوس «تم»." },
  note: { en: "Only you will see it", ar: "انت بس اللي هتشوفه" },
  line: { en: "It is saved for you only. Guests do not see it yet.", ar: "بيتحفظ ليك انت بس. العملاء لسه مش شايفينه." },
  busy: { say: WAIT, note: UNSEEN, short: { en: "Saving…", ar: "بيتحفظ…" } },
  failed: { en: "Not saved. Read why, then try again.", ar: "متحفظش. اقرا السبب وحاول تاني." },
};

export const closeWindow: Step = {
  kind: "see", anchor: "editor.close", gone: true, screen: "pages",
  title: { en: "Close the window", ar: "اقفل الشباك" }, short: { en: "Close it", ar: "اقفل" },
  say: { en: "Close this window.", ar: "اقفل الشباك ده." },
};

export const publish: Step = {
  kind: "done", anchor: "pages.publish", screen: "pages",
  title: { en: "Publish: guests see it", ar: "انشر: العملاء يشوفوه" }, short: { en: "Publish", ar: "انشر" },
  say: { en: "Publish now? Tap Publish.", ar: "تنشر دلوقتي؟ دوس «نشر»." },
  note: { en: "Only you see it so far", ar: "لسه انت بس اللي شايفه" },
  fine: { en: "This sends all your saved changes.", ar: "ده هينشر كل تعديلاتك المحفوظة." },
  line: { en: "Now guests see your changes.", ar: "دلوقتي العملاء بيشوفوا تعديلاتك." },
  careful: { en: "This sends all your saved page changes, not only this one.", ar: "ده بينشر كل تعديلات الصفحة المحفوظة، مش التعديل ده بس." },
  busy: { say: WAIT, note: UNSEEN, short: { en: "Publishing…", ar: "بيتنشر…" } },
  failed: { en: "Not published. Read why, then try again.", ar: "متنشرش. اقرا السبب وحاول تاني." },
  later: { en: "When you’re ready, tap Publish.", ar: "لما تخلص، دوس «نشر»." },
};

const ending = (en: string, ar: string) => ({ title: { en, ar }, plain: { en, ar } });
export const endings: NonNullable<Topic["done"]> = {
  published: ending("Guests see it now", "العملاء شايفينه دلوقتي"),
  sent: ending("Guests will see it in a moment", "العملاء هيشوفوه بعد لحظة"),
  saved: ending("Saved. Only you see it", "اتحفظ. انت بس اللي شايفه"),
};
