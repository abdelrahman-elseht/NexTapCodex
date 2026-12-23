// Documents of the loyalty stamp lessons (loyalty.ts).
import type { HelpDoc, Need, Topic, Words } from "../types";
import { fromLesson } from "./from-lesson";
import { fixStamps, freeItem, groupStamps, loyaltySetup, minimumOrder, removeGuest, stampLimits, stampsOff } from "./loyalty";
import { w } from "./steps";

const PROGRAM: Need = { feature: "loyalty", store: true };
const ON: Need = { ...PROGRAM, setting: "loyalty" };
const doc = (id: string, lesson: Topic, words: Words, need: Need = PROGRAM): HelpDoc =>
  ({ id, screen: "loyalty", need, lesson: lesson.id, title: lesson.title, words, steps: fromLesson(lesson) });

export const loyaltySetupDoc: HelpDoc = {
  id: "loyalty-setup", screen: "loyalty", need: PROGRAM, related: "no-stamp", lesson: loyaltySetup.id,
  title: loyaltySetup.title,
  words: w("loyalty stamps program free item reward setup turn on start", "ولاء اختام برنامج هدية مجانية اعداد تشغيل ابدأ"),
  steps: fromLesson(loyaltySetup, {
    2: { careful: [w("When stamps are on and published, your page asks guests for their WhatsApp number at checkout.", "لما الأختام تشتغل وتنشر، صفحتك بتطلب رقم واتساب العميل وقت الطلب.")] },
    5: { tips: [
      w("To fix a guest's stamps, or to delete a guest's card when they ask, use Fix a guest's stamps and Remove a guest on this screen.", "عشان تصلّح أختام عميل أو تمسح كارته لو طلب، استخدم «تصحيح أختام عميل» و«حذف عميل» في نفس الشاشة."),
      w("A team member can change the program and fix a guest's count if you give them that in People & access. Cashier PINs and removing a guest stay yours.", "حد من فريقك يقدر يعدّل البرنامج ويصلّح الأختام لو إديته ده من «الأشخاص والصلاحيات». الأرقام السرية وحذف العميل ليك انت بس."),
    ] },
  }),
};

export const loyaltyDocs: HelpDoc[] = [
  doc("free-item", freeItem, w("free item reward gift prize change name", "هدية مجانية جايزة مشروب تغيير الهدية")),
  doc("minimum-order", minimumOrder, w("minimum order amount smallest bill stamp", "الحد الادني للطلب اقل فاتورة مبلغ ختم")),
  doc("stamp-limits", stampLimits, w("wait between stamps daily limit cap cashier double stamp abuse cheating", "المدة بين ختمين انتظار حد يومي كاشير ختمين غش")),
  doc("group-stamps", groupStamps, w("group order friends table stamp each guest", "طلب جماعي اصحاب طاولة ختم لكل واحد")),
  doc("fix-stamps", fixStamps, w("fix wrong stamps correct add remove count card guest", "تصحيح اختام غلط زود نقص عدد كارت عميل زبون"), ON),
  doc("remove-guest", removeGuest, w("remove delete guest card privacy data phone number", "حذف مسح عميل زبون بطاقة كارت بيانات رقم"), { ...PROGRAM, owner: true }),
  doc("stamps-off", stampsOff, w("turn off stop loyalty stamps cancel program", "ايقاف وقف الغاء الولاء الاختام البرنامج"), ON),
];
