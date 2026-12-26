// Cashiers, waiters, PINs and cashier phones (screens/loyalty.tsx; rules in the Worker's domain/counter.ts). All of it
// works as soon as it is saved: nothing here waits for a publish.
import type { Topic } from "../types";
import { go, onePhoneRings, saving, step, w, worksNow } from "./steps";

// Said word for word as the pictures and the tier test expect the screen's name (below tier 4 it has no stamps).
const toLoyalty = go("loyalty", "loyalty.screen", w("Open the cashier screen", "افتح شاشة الكاشير"), w("Open Loyalty stamps", "افتح «أختام الولاء»"));
/** The Staff tab. Below tier 4 the screen has no tabs and shows the staff already, so this step is skipped. */
const toStaff = (appears: Parameters<typeof go>[1]) => [toLoyalty,
  step("see", "loyalty.tab-staff", w("Open Staff", "افتح «الموظفين»"), w("Tap Staff.", "اضغط «الموظفين»."), { screen: "loyalty", appears })];
const noStaff: NonNullable<Topic["missing"]> = {
  when: "loyalty.no-staff", offer: "add-cashier",
  title: w("No cashier yet", "لسه مفيش كاشير"), body: w("Add one first.", "ضيف واحد الأول."), action: w("Add a cashier", "ضيف كاشير"),
};
const onScreen = { screen: "loyalty" } as const;

const person = (id: string, title: Topic["title"], role: Topic["title"], more: Partial<Topic> = {}): Topic => ({
  id, title,
  steps: [
    ...toStaff("loyalty.add-open"),
    step("see", "loyalty.add-open", w("Tap Add a cashier", "اضغط «إضافة كاشير»"), w("Tap Add a cashier.", "اضغط «إضافة كاشير»."), { ...onScreen, appears: "loyalty.new-name" }),
    step("fill", "loyalty.new-name", w("Type the name", "اكتب الاسم"), w("Type their name.", "اكتب اسمه."), { ...onScreen, shot: { value: "Sara" } }),
    step("tap", "loyalty.new-role", w("Choose the job", "اختر الوظيفة"), role, { ...onScreen,
      next: w("Choose it, then tap Next.", "اخترها، ثم اضغط «التالي».") }),
    step("fill", "loyalty.new-pin", w("Type a PIN", "اكتب رقم سري"), w("Type a PIN of 4 to 6 digits.", "اكتب رقم سري من ٤ لـ ٦ أرقام."),
      { ...onScreen, shot: { value: "4821" }, careful: w("Every person needs a different PIN and name.", "كل واحد لازم رقم سري واسم مختلفين.") }),
    step("done", "loyalty.add-cashier", w("Add them", "ضيفه"), w("Tap the Add button under the form.", "اضغط زر «إضافة» أسفل الخانات."), { ...onScreen, ...saving,
      note: w("They can sign in right away", "يقدر يدخل على طول"),
      careful: w("Below the top plan there is one cashier, one manager and one cashier phone.", "تحت أعلى باقة، فيه كاشير واحد ومدير واحد وهاتف كاشير واحد.") }),
  ],
  done: worksNow(w("Added. They can sign in now", "اتضاف. يقدر يدخل دلوقتي")),
  ...more,
});

export const addCashier = person("add-cashier", w("Add a cashier or waiter", "إضافة كاشير أو ويتر"),
  w("Under Job, tap Cashier or Manager.", "تحت «الوظيفة» اضغط «كاشير» أو «مدير»."));
export const addManager = person("add-manager", w("Add a manager", "إضافة مدير"), w("Under Job, tap Manager.", "تحت «الوظيفة» اضغط «مدير»."));

export const changePin: Topic = {
  id: "change-pin",
  title: w("Change a PIN", "تغيير الرقم السري"),
  missing: noStaff,
  steps: [
    ...toStaff("loyalty.cashiers"),
    step("see", "loyalty.staff", w("Tap their name", "اضغط على الاسم"), w("Tap the person's name.", "اضغط على اسم الشخص."),
      { ...onScreen, appears: "loyalty.pin-open" }),
    step("see", "loyalty.pin-open", w("Tap Give a new PIN", "اضغط «رقم سري جديد»"), w("Tap Give a new PIN.", "اضغط «رقم سري جديد»."),
      { ...onScreen, appears: "loyalty.pin-input" }),
    step("done", "loyalty.pin-input", w("Type the new PIN", "اكتب الرقم الجديد"), w("Type the new PIN, 4 to 6 digits, then tap Save PIN.", "اكتب الرقم الجديد، من ٤ إلى ٦ أرقام، ثم اضغط «حفظ الرقم»."), { ...onScreen, ...saving,
      note: w("The old PIN stops working", "الرقم القديم لن يعمل بعد الآن"),
      line: w("Tell them the new PIN yourself. The app does not send it.", "أخبره بالرقم الجديد بنفسك. التطبيق لا يرسله.") }),
  ],
  done: worksNow(w("PIN changed. Tell them the new one", "تم تغيير الرقم. أخبره بالجديد")),
};

export const cashierOff: Topic = {
  id: "cashier-off",
  title: w("Turn a cashier or waiter off or on", "إيقاف كاشير أو ويتر أو تشغيله"),
  missing: noStaff,
  steps: [
    ...toStaff("loyalty.cashiers"),
    step("see", "loyalty.staff", w("Tap their name", "اضغط على الاسم"), w("Tap the person's name.", "اضغط على اسم الشخص."),
      { ...onScreen, appears: "loyalty.turn-off" }),
    step("done", "loyalty.turn-off", w("Turn off or on", "إيقاف أو تشغيل"), w("Tap Turn off or Turn on under their PIN.", "اضغط «إيقاف» أو «تشغيل» أسفل الرقم السري."), {
      ...onScreen, ...saving,
      risky: {
        title: w("Tap Turn off or Turn on under their PIN.", "اضغط «إيقاف» أو «تشغيل» أسفل الرقم السري."),
        lose: w("Turn off: they are signed out and cannot sign in.", "«إيقاف»: سيخرج من التطبيق ولن يستطيع الدخول."),
        keep: w("Nothing is deleted. Turn on brings them back.", "لا يُحذف شيء. «تشغيل» يعيده."),
      },
      careful: w("With the only manager off, no PIN takes a phone out of cashier mode.", "إذا توقف المدير الوحيد، لن يخرج أي رقم سري الهاتف من وضع الكاشير."),
    }),
  ],
  done: worksNow(w("Done. It works right away", "تم. يعمل فورًا")),
};

export const waiterTables: Topic = {
  id: "waiter-tables",
  title: w("Set a waiter's tables", "طاولات الويتر"),
  missing: noStaff,
  steps: [
    ...toStaff("loyalty.cashiers"),
    step("see", "loyalty.staff", w("Tap their name", "اضغط على الاسم"), w("Tap the waiter's name.", "اضغط على اسم الويتر."), { ...onScreen,
      appears: "loyalty.tables-input",
      careful: w("Tables shows only when your page takes table orders.", "«الطاولات» تظهر فقط إذا كانت صفحتك تستقبل طلبات الطاولات.") }),
    step("done", "loyalty.tables-input", w("Type the tables", "اكتب الطاولات"), w("Type their tables, like 1-5, 8, then press Enter on the keyboard.", "اكتب طاولاته، مثلًا 1-5, 8، ثم اضغط Enter في لوحة المفاتيح."), {
      ...onScreen, ...saving, shot: { value: "1-5" }, fine: w("Leave it empty for every table.", "اتركها فارغة لكل الطاولات."),
      note: w("Their phone follows it right away", "هاتفه يتبعها فورًا") }),
  ],
  done: worksNow(w("Tables saved. Their phone rings for them", "تم حفظ الطاولات. سيرن هاتفه لها")),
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
    ...toStaff("loyalty.counter-mode"),
    step("see", "loyalty.counter-mode", w("Open this phone", "افتح «هذا الهاتف»"), w("Tap Make this phone a cashier phone.", "اضغط «اجعل هذا الهاتف هاتف كاشير»."), { ...onScreen, appears: "loyalty.counter-on" }),
    step("done", "loyalty.counter-on", w("Turn on cashier mode", "شغّل وضع الكاشير"), w("Tap Turn on cashier mode on this phone.", "دوس «شغّل وضع الكاشير على هذا الهاتف»."), {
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
    ...toStaff("loyalty.cashiers"),
    step("see", "loyalty.phone-off", w("Choose the phone", "اختار الموبايل"), w("Tap Turn off next to that phone.", "دوس «إيقاف» جنب الموبايل ده."),
      { ...onScreen, appears: "loyalty.phone-off-confirm", note: w("Nothing is turned off yet", "لسه مفيش حاجة اتوقفت") }),
    step("done", "loyalty.phone-off-confirm", w("Turn the phone off", "وقّف الموبايل"), w("Tap Turn off.", "دوس «إيقاف»."), {
      ...onScreen, ...saving,
      note: w("That phone opens your owner app again", "الموبايل ده هيفتح تطبيق المالك تاني"),
      careful: w("If you are still signed in on that phone, whoever holds it can use your app. Sign out there.",
        "لو حسابك لسه مفتوح على الموبايل ده، اللي ماسكه يقدر يستخدم تطبيقك. اعمل تسجيل خروج منه."),
    }),
  ],
  done: worksNow(w("Cashier mode is off on that phone", "وضع الكاشير اتوقف على الموبايل ده")),
};
