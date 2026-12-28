// The steps and endings the lessons share: go to a screen, save, close, publish, and how a job ends. Button names are
// quoted exactly as the app shows them in each language. A lesson file holds its own words and little else.
import type { Anchor, PageSection } from "../anchors";
import type { Ending, Lack, Step, StepKind, Topic, Words } from "../types";

export const w = (en: string, ar: string): Words => ({ en, ar });

/** One step; its name in the list is also the short one in the bar. */
export const step = (kind: StepKind, anchor: Anchor, name: Words, say: Words, more: Partial<Step> = {}): Step =>
  ({ kind, anchor, title: name, short: name, say, ...more });

// Going to a screen.

const MENU = { anchor: "nav.menu" as const, say: w("Tap More.", "اضغط «المزيد».") };

/** Opens a screen from the menu: the side menu, or on a phone the bottom bar, with More first for a screen that is not on
 *  the bar. Done when `appears` is there. */
export const go = (screen: string, appears: Anchor, name: Words, say: Words, more: Partial<Step> = {}): Step =>
  step("see", `nav.${screen}` as Anchor, name, say, { appears, opens: screen, via: MENU, ...more });

export const goProducts = (appears: Anchor = "catalog.list") =>
  go("catalog", appears, w("Go to Products", "افتح «المنتجات»"), w("Tap Products.", "اضغط «المنتجات»."));
export const goPages = (more: Partial<Step> = {}) =>
  go("pages", "pages.screen", w("Go to Your page", "افتح «صفحتك»"), w("Tap Your page.", "اضغط «صفحتك»."), more);
export const goMedia = () => go("media", "media.screen", w("Go to Media", "افتح «الوسائط»"), w("Tap Media.", "اضغط «الوسائط»."));
export const goPlanned = () =>
  go("schedules", "schedules.new", w("Planned changes", "تغييرات مجدولة"), w("Tap Planned changes.", "اضغط «تغييرات مجدولة»."));
/** A screen named only as the side menu names it. */
export const goTo = (screen: string, appears: Anchor, menu: Words) => go(screen, appears,
  w(`Go to ${menu.en}`, `افتح «${menu.ar}»`), w(`Tap ${menu.en}.`, `اضغط «${menu.ar}».`), { short: w("Open it", "افتحها") });

// Looking and changing.

export const openProduct = step("see", "catalog.list", w("Open the item", "افتح الصنف"), w("Tap the item you want.", "اضغط على الصنف المطلوب."),
  { appears: "catalog.product.words", screen: "catalog", shot: { ring: "catalog.product.open" } });

/** A tap on a part's row on Pages, which opens its window. */
export const openPart = (section: Exclude<PageSection, "top-picks" | "catalog-categories" | "visitor-messages" | "gallery" | "order-charges">, appears: Anchor, name: Words, say: Words): Step =>
  step("see", `part.${section}`, name, say, { appears, screen: "pages" });

/** Something on Pages to look at or fill in freely, then Next. */
export const look = (anchor: Anchor, name: Words, say: Words, more: Partial<Step> = {}): Step =>
  step("read", anchor, name, say, { screen: "pages", ...more });

/** A tap whose result the app cannot report, or several taps: then the owner's own Next. */
export const change = (anchor: Anchor, name: Words, say: Words, next: Words, more: Partial<Step> = {}): Step =>
  step("tap", anchor, name, say, { screen: "catalog", next, ...more });

export const closeWindow = step("see", "editor.close", w("Close the window", "أغلق النافذة"), w("Close this window.", "أغلق هذه النافذة."),
  { gone: true, screen: "pages", short: w("Close it", "أغلق") });

// Saving and publishing: what a `done` step says while the app works, and when it could not.

const WAIT = w("Wait a moment.", "انتظر لحظة.");
const UNSEEN = w("Guests do not see it yet", "العملاء لا يرونه بعد");
const SAVING = w("Saving…", "جارٍ الحفظ…");
const NOT_SAVED = w("Not saved. Read why, then try again.", "لم يُحفظ. اقرأ السبب ثم حاول مرة أخرى.");

/** What a `done` step says while the app works: a note on what is happening, and the short name in the bar. */
export const busy = (note: Words, short: Words) => ({ say: WAIT, note, short });

/** For a job that works as soon as it is saved. */
export const saving = { busy: { say: WAIT, note: w("Saving now", "يُحفظ الآن"), short: SAVING }, failed: NOT_SAVED };
/** For a change only the owner sees until Publish. */
export const savingDraft = { busy: { say: WAIT, note: UNSEEN, short: SAVING, unseen: true as const }, failed: NOT_SAVED };
export const publishing = {
  busy: { say: WAIT, note: UNSEEN, short: w("Publishing…", "جارٍ النشر…"), unseen: true as const },
  failed: w("Read what the screen says, then try again.", "اقرأ الرسالة التي على الشاشة ثم حاول مرة أخرى."),
};

// A note saying someone does not see it yet goes with `unseen`, which crosses out its eye.
export const onlyYou = { note: w("Only you will see it", "أنت فقط من سيراه"), unseen: true as const };
const notSent = { note: w("Only you see it so far", "أنت فقط من يراه حتى الآن"), unseen: true as const };
const KEPT = w("It is saved for you only. Guests do not see it yet.", "يُحفظ لك فقط. العملاء لا يرونه بعد.");

/** A `done` step that saves something only the owner sees until Publish. */
export const done = (anchor: Anchor, screen: string, name: Words, say: Words, more: Partial<Step> = {}): Step =>
  step("done", anchor, name, say, { screen, ...savingDraft, ...more });

export const saveProduct = done("catalog.product.save", "catalog", w("Save it", "احفظ"),
  w("Tap Save changes.", "اضغط «حفظ التغييرات»."), { ...onlyYou, holds: true,
    line: w("It is saved for you only. Customers do not see it yet.", "يُحفظ لك أنت فقط. لا يراه العملاء بعد.") });

/** `saveProduct` where nothing may have been changed: no Save button then, so `control` is lit with what to do. */
export const saveAfter = (control: Anchor, say = w("Change something first. Save then shows.", "غيّر شيئًا أولًا ليظهر زر الحفظ.")): Step =>
  ({ ...saveProduct, via: { anchor: control, say } });

/** The Done button of a window on Pages. */
export const saveWindow = done("editor.done", "pages", w("Save it", "احفظ"), w("Tap Done.", "اضغط «تم»."), { ...onlyYou, line: KEPT });

/** Fill in a whole screen, then its one button (Done, Save or Add): the screen is lit, and the save answers. */
export const fillAndSave = (area: Anchor, name: Words, say: Words, more: Partial<Step> = {}): Step =>
  done("editor.done", "pages", name, say, { light: area, room: true, shot: { ring: "editor.done" }, ...onlyYou, line: KEPT, ...more });

/** The opening hours window's button names how many days it saves. */
export const saveHours = done("editor.done", "pages", w("Save it", "احفظ"), w("Tap the Save button.", "اضغط زر الحفظ."), { ...onlyYou, line: KEPT });

/** Your page shows no Publish: what this lesson did left nothing new, so there is nothing more to do. */
export const nothingToPublish: Lack = {
  when: "pages.live", offer: "",
  title: w("Nothing new to publish", "لا يوجد جديد للنشر"),
  body: w("Your page already shows your latest changes. Publish comes back after your next change.", "صفحتك تعرض آخر تعديلاتك. يعود زر «نشر» بعد أي تعديل جديد."),
  action: w("Done", "تم"),
};

/** The step that reaches guests from Pages; the owner may answer "Not yet". A helper who may not publish has no button:
 *  the step ends as saved where the screen says who has to publish it. */
export const publishPage = (more: Partial<Step> = {}): Step => done("pages.publish", "pages", w("Publish", "انشر"),
  w("Publish now? Tap Publish.", "هل تنشر الآن؟ اضغط «نشر»."), {
    ...publishing,
    ...notSent,
    or: "pages.ask-publisher",
    // The button is there only while something waits.
    lack: nothingToPublish,
    // The first publish that starts order times asks before it goes (screens/live-editor/order-times-notice.tsx).
    ask: { anchor: "pages.publish-times", say: w("Read this, then tap Publish.", "اقرأ الرسالة، ثم اضغط «نشر».") },
    fine: w("This sends all your saved changes.", "ينشر هذا كل تعديلاتك المحفوظة."),
    line: w("Now guests see your changes.", "الآن يرى العملاء تعديلاتك."),
    careful: w("This sends all your saved page changes, not only this one.", "ينشر هذا كل تعديلات الصفحة المحفوظة، وليس هذا التعديل فقط."),
    later: w("When you’re ready, tap Publish on Your page.", "عندما تنتهي، اضغط «نشر» في «صفحتك»."),
    ...more,
  });

/** The step that reaches guests from Products; the owner may answer "Not yet". */
export const publishProducts = (more: Partial<Step> = {}): Step => done("catalog.publish", "catalog", w("Publish", "انشر"),
  w("Publish now? Tap Publish changes.", "للنشر الآن، اضغط «نشر التغييرات»."), {
    ...publishing,
    ...notSent,
    or: "catalog.ask-publisher",
    fine: w("This sends all your saved product changes.", "سيُنشر كل ما حفظته من تعديلات المنتجات."),
    line: w("Now customers see it.", "الآن يراه العملاء."),
    careful: w("This sends all your saved product changes, not only this one.", "يُنشر كل ما حفظته من تعديلات المنتجات، وليس هذا التعديل فقط."),
    later: w("When you’re ready, tap Publish changes on Products.", "عندما تكون جاهزًا، اضغط «نشر التغييرات» في «المنتجات»."),
    ...more,
  });

// A line two files share: the cashier mode lesson and its document.

/** One phone rings below the top plan (domain/pager-push.ts phonesForTier). Worded to be true on every plan: a topic's
 *  `need` cannot say "without the feature". */
export const onePhoneRings = w("Below the top plan only one phone rings for orders. With alerts on, the cashier phone takes it over from yours.",
  "في الباقات الأقل من الأعلى، يرن هاتف واحد فقط للطلبات. وإذا كانت تنبيهات هاتف الكاشير مفعّلة، تنتقل الرنة إليه من هاتفك.");

// Planned changes: save the draft, then publish the schedule.

export const saveSchedule = done("schedules.form", "schedules", w("Save the draft", "احفظ المسودة"), w("Tap Save draft, at the bottom.", "اضغط «حفظ المسودة» بالأسفل."), {
  shot: { ring: "schedules.save" },
  // Only the buttons are lit: with the whole form lit, the bubble sat on them.
  light: "schedules.actions",
  ...onlyYou,
  line: w("A draft changes nothing for customers.", "المسودة لا تغيّر شيئًا عند العملاء."),
  fine: w("Greyed out? Something above is missing.", "إذا كان الزر باهتًا، فهناك خانة ناقصة أعلاه."),
});

export const publishSchedule = (more: Partial<Step>): Step => done("schedules.publish", "schedules",
  w("Publish the schedule", "انشر الجدول"), w("Publish now? Tap Publish schedule.", "للنشر الآن، اضغط «نشر الجدول»."), {
    ...publishing,
    ...notSent,
    careful: w("Customers see it only if your page is already online.", "لا يراه العملاء إلا إذا كانت صفحتك منشورة."),
    later: w("To publish it later, tap Edit on it, then Publish schedule.", "لنشره لاحقًا، اضغط «تحرير» عليه، ثم «نشر الجدول»."),
    ...more,
  });

// The Done sheet.

export const ending = (text: Words): Ending => ({ title: text, plain: text });

/** The ending of a job that works as soon as it is saved. */
export const worksNow = (title: Words) => ({ published: ending(title), sent: ending(title), saved: ending(title) });

/** The ending of a job that reaches guests by Publish. */
export const published: NonNullable<Topic["done"]> = {
  published: ending(w("Guests see it now", "يراه العملاء الآن")),
  sent: ending(w("Guests will see it in a few minutes", "سيراه العملاء خلال دقائق")),
  saved: ending(w("Saved. Only you see it", "تم الحفظ. أنت فقط من يراه")),
};

/** For a change to something guests may already see, where "they see it now" would not say what. */
export const changed: NonNullable<Topic["done"]> = {
  ...published,
  published: ending(w("Published. Guests see your change", "تم النشر. يرى العملاء تعديلك")),
  sent: ending(w("Guests will see your change in a few minutes", "سيرى العملاء تعديلك خلال دقائق")),
};

/** How a planned change ends. Weekly hours and anything starting now show at once; a page not online yet ends with the
 *  host's own words. */
export const scheduled: NonNullable<Topic["done"]> = { ...published, sent: ending(w("Planned. It starts by itself", "تمت الجدولة. سيبدأ وحده")) };

// Nothing to work on: say so and offer the lesson that makes it.

export const noProducts: Lack = {
  when: "catalog.empty", offer: "add-product",
  title: w("You have no products yet", "لا توجد منتجات بعد"),
  body: w("Add one first, then come back to this.", "أضف منتجًا أولًا، ثم أكمل."),
  action: w("Add a product first", "أضف منتجًا أولًا"),
};

export const noCategory = (body: Words): Lack => ({
  when: "catalog.category.none", offer: "add-category",
  title: w("You have no category yet", "لا توجد فئات بعد"), body,
  action: w("Add a category first", "أضف فئة أولًا"),
});
