// Cashiers, waiters, PINs and cashier phones (screens/loyalty.tsx; rules in the Worker's domain/counter.ts). All of it
// works as soon as it is saved: nothing here waits for a publish.
import type { Topic } from "../types";
import { go, onePhoneRings, saving, step, w, worksNow } from "./steps";

// Said word for word as the pictures and the tier test expect the screen's name (below tier 4 it has no stamps).
const toLoyalty = go("loyalty", "loyalty.screen", w("Open the cashier screen", "افتح شاشة الكاشير"), w("Open Loyalty stamps", "افتح «أختام الولاء»"));
/** The Cashiers tab. Below tier 4 the screen has no tabs and shows the cashiers already, so this step is skipped. */
const toCashiers = (appears: Parameters<typeof go>[1]) => [toLoyalty,
  step("see", "loyalty.tab-cashiers", w("Open Cashiers", "افتح «الكاشير»"), w("Tap Cashiers.", "دوس «الكاشير»."), { screen: "loyalty", appears })];
const noStaff: NonNullable<Topic["missing"]> = {
  when: "loyalty.no-staff", offer: "add-cashier",
  title: w("No cashier yet", "لسه مفيش كاشير"), body: w("Add one first.", "ضيف واحد الأول."), action: w("Add a cashier", "ضيف كاشير"),
};
const onScreen = { screen: "loyalty" } as const;

const person = (id: string, title: Topic["title"], role: Topic["title"], more: Partial<Topic> = {}): Topic => ({
  id, title,
  steps: [
    ...toCashiers("loyalty.new-name"),
    step("fill", "loyalty.new-name", w("Type the name", "اكتب الاسم"), w("Type their name.", "اكتب اسمه."), { ...onScreen, shot: { value: "Sara" } }),
    step("tap", "loyalty.new-role", w("Choose the role", "اختار الدور"), role, { ...onScreen,
      next: w("Choose it in the list, then tap Next.", "اختاره من القايمة، وبعدين دوس «التالي».") }),
    step("fill", "loyalty.new-pin", w("Type a PIN", "اكتب رقم سري"), w("Type a PIN of 4 to 6 digits.", "اكتب رقم سري من ٤ لـ ٦ أرقام."),
      { ...onScreen, shot: { value: "4821" }, careful: w("Every person needs a different PIN and name.", "كل واحد لازم رقم سري واسم مختلفين.") }),
    step("done", "loyalty.add-cashier", w("Add them", "ضيفه"), w("Tap Add.", "دوس «إضافة»."), { ...onScreen, ...saving,
      note: w("They can sign in right away", "يقدر يدخل على طول"),
      careful: w("Below the top plan there is one cashier, one manager and one cashier phone.", "تحت أعلى باقة، فيه كاشير واحد ومدير واحد وهاتف كاشير واحد.") }),
  ],
  done: worksNow(w("Added. They can sign in now", "اتضاف. يقدر يدخل دلوقتي")),
  ...more,
});

export const addCashier = person("add-cashier", w("Add a cashier or waiter", "إضافة كاشير أو ويتر"),
  w("Tap Role: Cashier or Manager.", "دوس «الدور»: كاشير أو مدير."));
export const addManager = person("add-manager", w("Add a manager", "إضافة مدير"), w("Tap Role and choose Manager.", "دوس «الدور» واختار «مدير»."));

export const changePin: Topic = {
  id: "change-pin",
  title: w("Change a PIN", "تغيير الرقم السري"),
  missing: noStaff,
  steps: [
    ...toCashiers("loyalty.cashiers"),
    step("see", "loyalty.staff", w("Tap New PIN", "دوس «رقم جديد»"), w("Tap New PIN next to their name.", "دوس «رقم جديد» جنب اسمه."),
      { ...onScreen, appears: "loyalty.pin-input" }),
    step("fill", "loyalty.pin-input", w("Type the new PIN", "اكتب الرقم الجديد"), w("Type the new PIN, 4 to 6 digits.", "اكتب الرقم الجديد، من ٤ لـ ٦ أرقام."),
      { ...onScreen, shot: { value: "7391" } }),
    step("done", "loyalty.pin-save", w("Save it", "احفظه"), w("Tap Save.", "دوس «حفظ»."), { ...onScreen, ...saving,
      note: w("The old PIN stops working", "الرقم القديم هيبطل يشتغل"),
      line: w("Tell them the new PIN yourself. The app does not send it.", "قوله الرقم الجديد بنفسك. التطبيق مش بيبعته.") }),
  ],
  done: worksNow(w("PIN changed. Tell them the new one", "الرقم اتغير. قوله الجديد")),
};

export const cashierOff: Topic = {
  id: "cashier-off",
  title: w("Turn a cashier or waiter off or on", "إيقاف كاشير أو ويتر أو تشغيله"),
  missing: noStaff,
  steps: [
    ...toCashiers("loyalty.cashiers"),
    step("done", "loyalty.staff", w("Turn off or on", "إيقاف أو تشغيل"), w("Tap Turn off or Turn on next to them.", "دوس «إيقاف» أو «تشغيل» جنب اسمه."), {
      ...onScreen, ...saving,
      risky: {
        title: w("Tap Turn off or Turn on next to them.", "دوس «إيقاف» أو «تشغيل» جنب اسمه."),
        lose: w("Turn off: they are signed out and cannot sign in.", "«إيقاف»: هيخرج من التطبيق ومش هيقدر يدخل."),
        keep: w("Nothing is deleted. Turn on brings them back.", "مفيش حاجة بتتمسح. «تشغيل» بيرجعه."),
      },
      careful: w("With the only manager off, no PIN takes a phone out of cashier mode.", "لو المدير الوحيد متوقف، مفيش رقم سري يطلّع الموبايل من وضع الكاشير."),
    }),
  ],
  done: worksNow(w("Done. It works right away", "تمام. اتنفذ على طول")),
};

export const waiterTables: Topic = {
  id: "waiter-tables",
  title: w("Set a waiter's tables", "طاولات الويتر"),
  missing: noStaff,
  steps: [
    ...toCashiers("loyalty.cashiers"),
    step("see", "loyalty.staff", w("Tap Tables", "دوس «الطاولات»"), w("Tap Tables next to the waiter.", "دوس «الطاولات» جنب الويتر."), { ...onScreen,
      appears: "loyalty.tables-input",
      careful: w("Tables shows only when your page takes table orders.", "«الطاولات» بتظهر بس لو صفحتك بتاخد طلبات على الطاولات.") }),
    step("fill", "loyalty.tables-input", w("Type the tables", "اكتب الطاولات"), w("Type their tables, like 1-5, 8.", "اكتب طاولاته، مثلًا 1-5, 8."),
      { ...onScreen, shot: { value: "1-5" }, fine: w("Leave it empty for every table.", "سيبها فاضية لكل الطاولات.") }),
    step("done", "loyalty.tables-save", w("Save them", "احفظ"), w("Tap Save.", "دوس «حفظ»."), { ...onScreen, ...saving,
      note: w("Their phone follows it right away", "موبايله هيمشي عليها على طول") }),
  ],
  done: worksNow(w("Tables saved. Their phone rings for them", "الطاولات اتحفظت. موبايله هيرن ليها")),
};

export const cashierMode: Topic = {
  id: "cashier-mode",
  title: w("Turn on cashier mode on this phone", "شغّل وضع الكاشير على هذا الهاتف"),
  missing: {
    when: "loyalty.no-manager", offer: "add-manager",
    title: w("Add a manager first", "ضيف مدير الأول"),
    body: w("Only a manager's PIN takes a phone out of cashier mode.", "رقم المدير السري بس هو اللي يطلّع الموبايل من وضع الكاشير."),
    action: w("Add a manager", "ضيف مدير"),
  },
  steps: [
    ...toCashiers("loyalty.counter-mode"),
    step("done", "loyalty.counter-mode", w("Turn on cashier mode", "شغّل وضع الكاشير"), w("Tap Turn on cashier mode on this phone.", "دوس «شغّل وضع الكاشير على هذا الهاتف»."), {
      ...onScreen, ...saving, leaves: true,
      risky: {
        title: w("Tap Turn on cashier mode on this phone.", "دوس «شغّل وضع الكاشير على هذا الهاتف»."),
        lose: w("This phone hides the menu, offers, publishing and settings.", "الموبايل ده هيخفي المنيو والعروض والنشر والإعدادات."),
        keep: w("A manager's PIN brings them back.", "رقم المدير السري بيرجّعهم."),
      },
      fine: onePhoneRings,
      line: w("The cashier screen opens right away. Or open /owner/staff once on a staff phone.", "شاشة الكاشير بتفتح على طول. أو افتح ‎/owner/staff‎ مرة على موبايل الموظف."),
      careful: w("Only a manager's PIN can take a phone out of cashier mode.", "رقم المدير السري بس هو اللي يطلّع الموبايل من وضع الكاشير."),
    }),
  ],
};

export const counterPhoneOff: Topic = {
  id: "counter-phone-off",
  title: w("Turn a counter phone off", "إيقاف موبايل الكاشير"),
  missing: {
    when: "loyalty.no-phones", offer: "",
    title: w("No phone is in cashier mode", "مفيش موبايل في وضع الكاشير"), body: w("There is nothing to turn off.", "مفيش حاجة توقفها."), action: w("Done", "تمام"),
  },
  steps: [
    ...toCashiers("loyalty.cashiers"),
    step("done", "loyalty.phones", w("Turn the phone off", "وقّف الموبايل"), w("Tap Turn off next to that phone.", "دوس «إيقاف» جنب الموبايل ده."), {
      ...onScreen, ...saving,
      note: w("That phone opens your owner app again", "الموبايل ده هيفتح تطبيق المالك تاني"),
      careful: w("If you are still signed in on that phone, whoever holds it can use your app. Sign out there.",
        "لو حسابك لسه مفتوح على الموبايل ده، اللي ماسكه يقدر يستخدم تطبيقك. اعمل تسجيل خروج منه."),
    }),
  ],
  done: worksNow(w("Cashier mode is off on that phone", "وضع الكاشير اتوقف على الموبايل ده")),
};
