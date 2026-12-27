// Cashiers, waiters, PINs and cashier phones (screens/loyalty.tsx; rules in the Worker's domain/counter.ts). All of it
// works as soon as it is saved: nothing here waits for a publish.
import type { Topic } from "../types";
import { go, onePhoneRings, saving, step, w, worksNow } from "./steps";

// Said word for word as the pictures and the tier test expect the screen's name (below tier 4 it has no stamps).
const toLoyalty = go("loyalty", "loyalty.screen", w("Open the cashier screen", "افتح شاشة الكاشير"), w("Open Loyalty stamps", "افتح «أختام الولاء»"));
/** The Staff tab. Below tier 4 the screen has no tabs and shows the staff already, so this step is skipped. */
const toStaff = (appears: Parameters<typeof go>[1]) => [toLoyalty,
  step("see", "loyalty.tab-staff", w("Open Staff", "افتح «الموظفين»"), w("Tap Staff.", "اضغط «الموظفين»."), { screen: "loyalty", appears,
    via: { anchor: "loyalty.back", say: w("Tap the arrow to go back.", "اضغط السهم للرجوع.") } })];
const noStaff: NonNullable<Topic["missing"]> = {
  when: "loyalty.no-staff", offer: "add-cashier",
  title: w("No cashier yet", "لا يوجد كاشير بعد"), body: w("Add one first.", "أضف كاشيرًا أولًا."), action: w("Add a cashier", "إضافة كاشير"),
};
const onScreen = { screen: "loyalty" } as const;
/** A row of the staff list. The whole list is lit, so a turned-off person (under their own line) can be opened too. */
const openPerson = (say: Topic["title"], appears: Parameters<typeof go>[1], more: Parameters<typeof step>[4] = {}) =>
  step("see", "loyalty.staff", w("Tap the name", "اضغط على الاسم"), say, { ...onScreen, light: "loyalty.cashiers", appears, ...more });

const person = (id: string, title: Topic["title"], role: Topic["title"]): Topic => ({
  id, title,
  steps: [
    ...toStaff("loyalty.add-open"),
    step("see", "loyalty.add-open", w("Tap Add a cashier", "اضغط «إضافة كاشير»"), w("Tap Add a cashier.", "اضغط «إضافة كاشير»."), { ...onScreen, appears: "loyalty.new-name" }),
    step("fill", "loyalty.new-name", w("Type the name", "اكتب الاسم"), w("Type the person's name.", "اكتب اسم الشخص."), { ...onScreen, shot: { value: "Sara" } }),
    step("tap", "loyalty.new-role", w("Choose the job", "اختر الوظيفة"), role, { ...onScreen,
      next: w("Then tap Next.", "ثم اضغط «التالي».") }),
    step("fill", "loyalty.new-pin", w("Type a PIN", "اكتب رقمًا سريًا"), w("Type a PIN of 4 to 6 digits.", "اكتب رقمًا سريًا من ٤ إلى ٦ أرقام."),
      { ...onScreen, shot: { value: "4821" }, careful: w("Every person needs a different PIN and name.", "لكل شخص اسم ورقم سري مختلفان.") }),
    step("done", "loyalty.add-cashier", w("Add the person", "أضف الشخص"), w("Tap the Add button at the bottom.", "اضغط زر «إضافة» بالأسفل."), { ...onScreen, ...saving,
      note: w("They can sign in right away", "يمكنه تسجيل الدخول فورًا"),
      careful: w("Below the top plan there is one cashier, one manager and one cashier phone.", "في ما دون أعلى باقة: كاشير واحد ومدير واحد وهاتف كاشير واحد.") }),
  ],
  done: worksNow(w("Added. They can sign in now", "تمت الإضافة. يمكنه تسجيل الدخول الآن")),
});

export const addCashier = person("add-cashier", w("Add a cashier or waiter", "إضافة كاشير أو نادل"),
  w("Under Job, tap Cashier or Manager.", "تحت «الوظيفة» اضغط «كاشير» أو «مدير»."));
export const addManager = person("add-manager", w("Add a manager", "إضافة مدير"), w("Under Job, tap Manager.", "تحت «الوظيفة» اضغط «مدير»."));

export const changePin: Topic = {
  id: "change-pin",
  title: w("Change a PIN", "تغيير الرقم السري"),
  missing: noStaff,
  steps: [
    ...toStaff("loyalty.cashiers"),
    openPerson(w("Tap the person's name.", "اضغط على اسم الشخص."), "loyalty.pin-open"),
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
  title: w("Turn a cashier or waiter off or on", "إيقاف كاشير أو نادل أو تشغيله"),
  missing: noStaff,
  steps: [
    ...toStaff("loyalty.cashiers"),
    openPerson(w("Tap the person's name.", "اضغط على اسم الشخص."), "loyalty.turn-off",
      { fine: w("Already off? Look under Turned off.", "متوقف بالفعل؟ ابحث تحت «المتوقفون».") }),
    step("done", "loyalty.turn-off", w("Turn off or on", "إيقاف أو تشغيل"), w("Tap the Turn off or Turn on button.", "اضغط زر «إيقاف» أو «تشغيل»."), {
      ...onScreen, ...saving,
      risky: {
        title: w("Tap the Turn off or Turn on button.", "اضغط زر «إيقاف» أو «تشغيل»."),
        lose: w("Turn off: they are signed out and cannot sign in.", "«إيقاف»: سيخرج من التطبيق ولن يستطيع الدخول."),
        keep: w("Nothing is deleted. Turn on brings them back.", "لا يُحذف شيء. «تشغيل» يعيده."),
      },
      careful: w("With the only manager off, no PIN takes a phone out of cashier mode.", "إذا توقف المدير الوحيد، لن يُخرج أي رقم سري الهاتف من وضع الكاشير."),
    }),
  ],
  done: worksNow(w("Done. It works right away", "تم. يعمل فورًا")),
};

export const waiterTables: Topic = {
  id: "waiter-tables",
  title: w("Set a waiter's tables", "طاولات النادل"),
  missing: [noStaff, { when: "loyalty.no-tables", offer: "", title: w("Your page takes no table orders", "صفحتك لا تستقبل طلبات الطاولات"),
    body: w("Waiter tables are used only for table orders.", "طاولات النادل تُستخدم لطلبات الطاولات فقط."), action: w("Done", "تم") }],
  steps: [
    ...toStaff("loyalty.cashiers"),
    openPerson(w("Tap the waiter's name.", "اضغط على اسم النادل."), "loyalty.tables-input"),
    step("done", "loyalty.tables-input", w("Type the tables", "اكتب الطاولات"), w("Type the tables, like 1-5, 8, then tap outside.", "اكتب الطاولات، مثلًا 1-5, 8، ثم اضغط خارج الخانة."), {
      ...onScreen, ...saving, shot: { value: "1-5" }, fine: w("Leave it empty for every table.", "اتركها فارغة لكل الطاولات."),
      note: w("Their phone follows it right away", "يتبعها هاتفه فورًا") }),
  ],
  done: worksNow(w("Tables saved. Their phone rings for them", "تم حفظ الطاولات. يرن هاتفه لها")),
};

export const cashierMode: Topic = {
  id: "cashier-mode",
  title: w("Turn on cashier mode on this phone", "تشغيل وضع الكاشير على هذا الهاتف"),
  missing: {
    when: "loyalty.no-manager", offer: "add-manager",
    title: w("Add a manager first", "أضف مديرًا أولًا"),
    body: w("Only a manager's PIN takes a phone out of cashier mode.", "الرقم السري للمدير وحده يُخرج الهاتف من وضع الكاشير."),
    action: w("Add a manager", "إضافة مدير"),
  },
  steps: [
    ...toStaff("loyalty.counter-mode"),
    step("see", "loyalty.counter-mode", w("Choose this phone", "اختر هذا الهاتف"), w("Tap Make this phone a cashier phone.", "اضغط «اجعل هذا الهاتف هاتف كاشير»."), { ...onScreen, appears: "loyalty.counter-on" }),
    step("done", "loyalty.counter-on", w("Turn on cashier mode", "شغّل وضع الكاشير"), w("Tap Turn on cashier mode on this phone.", "اضغط «شغّل وضع الكاشير على هذا الهاتف»."), {
      ...onScreen, ...saving, leaves: true,
      risky: {
        title: w("Tap Turn on cashier mode on this phone.", "اضغط «شغّل وضع الكاشير على هذا الهاتف»."),
        lose: w("This phone hides the menu, offers, publishing and settings.", "سيخفي هذا الهاتف القائمة والعروض والنشر والإعدادات."),
        keep: w("A manager's PIN brings them back.", "الرقم السري للمدير يعيدها."),
      },
      fine: onePhoneRings,
      line: w("The cashier screen opens right away. Or open /owner/staff once on a staff phone.", "تفتح شاشة الكاشير فورًا. أو افتح ‎/owner/staff‎ مرة واحدة على هاتف الموظف."),
      careful: w("Only a manager's PIN can take a phone out of cashier mode.", "الرقم السري للمدير وحده يُخرج الهاتف من وضع الكاشير."),
    }),
  ],
};

export const counterPhoneOff: Topic = {
  id: "counter-phone-off",
  title: w("Turn off a cashier phone", "إيقاف هاتف الكاشير"),
  missing: {
    when: "loyalty.no-phones", offer: "",
    title: w("No phone is in cashier mode", "لا يوجد هاتف في وضع الكاشير"), body: w("There is nothing to turn off.", "لا يوجد ما يمكن إيقافه."), action: w("Done", "تم"),
  },
  steps: [
    ...toStaff("loyalty.cashiers"),
    step("see", "loyalty.phone-off", w("Choose the phone", "اختر الهاتف"), w("Tap Turn off next to that phone.", "اضغط «إيقاف» بجانب الهاتف."),
      { ...onScreen, appears: "loyalty.phone-off-confirm", note: w("Nothing is turned off yet", "لم يتوقف شيء بعد") }),
    step("done", "loyalty.phone-off-confirm", w("Turn the phone off", "أوقف الهاتف"), w("Tap Turn off.", "اضغط «إيقاف»."), {
      ...onScreen, ...saving,
      note: w("That phone opens your owner app again", "يعود ذلك الهاتف إلى تطبيق المالك"),
      careful: w("If you are still signed in on that phone, whoever holds it can use your app. Sign out there.",
        "إذا كان حسابك ما زال مفتوحًا على ذلك الهاتف، يستطيع من يمسكه استخدام تطبيقك. سجّل الخروج منه."),
    }),
  ],
  done: worksNow(w("Cashier mode is off on that phone", "توقف وضع الكاشير على ذلك الهاتف")),
};
