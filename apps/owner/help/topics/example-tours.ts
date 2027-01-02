// The short tours of the cashier phone's example orders (screens/counter/examples/): one per case, by the case's id, in the
// order the list shows them. Each part says what a button does and when to press it. The orders are made up; the markers
// stand on the cashier's real open order (screens/counter/orders/), so the parts stand as they do there. Words staff read say
// "your system", never "POS".
import type { Topic, Words } from "../types";
import { part, tour } from "./counter-tours";
import { w } from "./steps";

export const EXAMPLE_IDS = ["table", "delivery", "pickup", "gift", "discount", "late", "number", "confirmed", "making", "ready", "not-told", "got", "later", "cancelled", "failed"] as const;
export type ExampleId = (typeof EXAMPLE_IDS)[number];

const CONFIRM = w("Confirm order", "تأكيد الطلب");
const COPY_ALL = w("Copy the details", "انسخ البيانات");

const cases: Record<ExampleId, [title: Words, parts: Array<ReturnType<typeof part>>]> = {
  table: [w("Order from a table", "طلب من طاولة"), [
    part("tour.order.head", w("Table and name", "الطاولة والاسم"), w("Which table ordered, and the customer's name.", "رقم الطاولة التي طلبت، واسم العميل.")),
    part("tour.order.items", w("The items", "الأصناف"), w("What to make. The customer's choices are under each item.", "الأصناف المطلوبة. اختيارات العميل مكتوبة تحت كل صنف.")),
    part("tour.order.copy-item", w("Copy an item", "انسخ الصنف"), w("Press to copy the item's name. Then paste it in your system.", "اضغط لنسخ اسم الصنف، ثم الصقه في السيستم عندك.")),
    part("tour.order.note", w("The note", "الملاحظة"), w("The customer's note. Read it before you start.", "ملاحظة العميل. اقرأها قبل أن تبدأ.")),
    part("tour.order.confirm", CONFIRM, w("Ready to make it? Press Confirm order. It moves to Making.", "ستبدأ التحضير؟ اضغط «تأكيد الطلب»، فينتقل إلى «قيد التحضير».")),
    part("tour.order.ignore", w("Ignore", "تجاهل"), w("Only for a fake order. Press Ignore, and it leaves your list.", "للطلب الوهمي فقط. اضغط «تجاهل»، فيختفي من القائمة.")),
  ]],
  delivery: [w("Delivery order", "طلب توصيل"), [
    part("tour.order.copy-head", COPY_ALL, w("Press to copy name, phone and address. Then paste in your system.", "اضغط لنسخ الاسم والهاتف والعنوان معًا، ثم الصقها في السيستم عندك.")),
    part("tour.order.contact", w("Copy one line", "انسخ سطرًا واحدًا"), w("Need only one? Press its line to copy it, then paste.", "تحتاج سطرًا واحدًا؟ اضغط عليه لنسخه، ثم الصقه في السيستم عندك.")),
    part("tour.order.reach", w("Contact the customer", "تواصل مع العميل"), w("Address not clear? Press WhatsApp or Call to ask the customer.", "العنوان غير واضح؟ اضغط «واتساب» أو «اتصال» لسؤال العميل.")),
    part("tour.order.confirm", CONFIRM, w("Everything clear? Press Confirm order, then start making it.", "كل شيء واضح؟ اضغط «تأكيد الطلب»، ثم ابدأ التحضير.")),
  ]],
  pickup: [w("Pickup order", "طلب استلام"), [
    part("tour.order.copy-head", COPY_ALL, w("Copy the name and last 3 phone digits. Paste in your system.", "انسخ الاسم وآخر 3 أرقام من الهاتف، ثم الصقها في السيستم عندك.")),
    part("tour.order.contact", w("Name, phone and time", "الاسم والهاتف والموعد"), w("Who will come, and when. Press a line to copy it.", "من سيأتي، ومتى. اضغط على أي سطر لنسخه.")),
    part("tour.order.stamp", w("The stamp", "الختم"), w("Confirm also adds a stamp to this number. Nothing else to press.", "يضيف التأكيد أيضًا ختمًا إلى هذا الرقم. لا تضغط شيئًا آخر.")),
    part("tour.order.confirm", CONFIRM, w("Can it be ready on time? Press Confirm order.", "يمكن تجهيزه في الموعد؟ اضغط «تأكيد الطلب».")),
  ]],
  gift: [w("The customer has a gift", "العميل لديه هدية"), [
    part("tour.order.gift", w("Has a gift", "لديه هدية"), w("This customer has a gift ready. It is not used yet.", "لدى هذا العميل هدية جاهزة. لم تُستخدم بعد.")),
    part("tour.order.gift-use", w("Use", "استخدم"), w("Customer wants it now? Press Use. You see the new total first.", "يريد العميل هديته الآن؟ اضغط «استخدم»، وسترى الإجمالي الجديد أولًا.")),
    part("tour.order.gift", w("Who approves it", "من يوافق عليها"), w("Then the customer approves it, or a manager confirms it.", "بعد ذلك يوافق العميل عليها، أو يؤكدها المدير.")),
    part("tour.order.confirm", CONFIRM, w("Not now? Press Confirm order as always. The gift stays for later.", "لا يريدها الآن؟ اضغط «تأكيد الطلب» كالمعتاد، وتبقى الهدية له.")),
  ]],
  discount: [w("Order with a discount", "طلب عليه خصم"), [
    part("tour.order.discount", w("The discount", "الخصم"), w("Press copy, then paste this discount in your system.", "اضغط زر النسخ، ثم الصق مبلغ الخصم في السيستم عندك.")),
    part("tour.order.total", w("The total", "الإجمالي"), w("Compare this total with your system. They should be the same.", "قارن هذا الإجمالي بالسيستم عندك. يجب أن يكونا متساويين.")),
    part("tour.order.details", w("Details", "التفاصيل"), w("Not the same? Press Details to see the price of each item.", "غير متساويين؟ اضغط «التفاصيل» لترى سعر كل صنف.")),
  ]],
  late: [w("Late order", "طلب متأخر"), [
    part("tour.order.late", w("Late", "متأخر"), w("Late means nobody answered it for too long. Start with it.", "«متأخر» تعني أن الطلب انتظر طويلًا دون رد. ابدأ به.")),
    part("tour.order.confirm", CONFIRM, w("You can make it? Press Confirm order now. The customer is waiting.", "يمكنك تحضيره؟ اضغط «تأكيد الطلب» الآن. العميل ينتظر.")),
  ]],
  number: [w("Order with no phone number", "طلب بدون رقم هاتف"), [
    part("tour.order.number", w("The customer's number", "رقم العميل"), w("Customer wants a stamp? Ask for their WhatsApp number. Type it here.", "يريد العميل ختمًا؟ اسأله عن رقمه على واتساب، واكتبه هنا.")),
    part("tour.order.confirm", CONFIRM, w("Then press Confirm order. You can also leave the number empty.", "ثم اضغط «تأكيد الطلب». ويمكنك ترك الرقم فارغًا.")),
  ]],
  confirmed: [w("Right after you confirm", "بعد التأكيد مباشرة"), [
    part("tour.order.sending", w("Not sent yet", "لم يُرسل بعد"), w("Your confirm waits 5 seconds. Then it is sent by itself.", "ينتظر التأكيد 5 ثوانٍ، ثم يُرسل وحده.")),
    part("tour.order.undo", w("Undo", "تراجع"), w("Confirmed by mistake? Press Undo now. The order goes back to New.", "أكّدت بالخطأ؟ اضغط «تراجع» الآن، فيعود الطلب إلى «جديد».")),
  ]],
  making: [w("Order you are making", "طلب تحضّره الآن"), [
    part("tour.order.time", w("Time left", "الوقت الباقي"), w("The time left until the customer expects it.", "الوقت الباقي حتى الموعد الذي ينتظره العميل.")),
    part("tour.order.ready", w("Ready, tell the customer", "جاهز، أخبر العميل"), w("Finished? Press Ready, tell the customer. It moves to Ready.", "انتهى التحضير؟ اضغط «جاهز، أخبر العميل»، فينتقل إلى «جاهز».")),
    part("tour.order.stamped", w("The stamp", "الختم"), w("The stamp was added. Wrong customer? Press Undo stamp.", "أُضيف الختم. أُضيف لعميل آخر بالخطأ؟ اضغط «إلغاء الختم».")),
    part("tour.order.cancel", w("Cancel order", "إلغاء الطلب"), w("You cannot make it? Press Cancel order. It asks you first.", "لا يمكنك تحضيره؟ اضغط «إلغاء الطلب». سيسألك أولًا قبل الإلغاء.")),
  ]],
  ready: [w("Order that is ready", "طلب جاهز"), [
    part("tour.order.told", w("What the customer got", "ما وصل إلى العميل"), w("This line says if an alert was sent to the customer.", "يوضح هذا السطر هل أُرسل إشعار إلى العميل.")),
    part("tour.order.picked-up", w("Picked up", "تم الاستلام"), w("Customer took it? Press Picked up, and it leaves your list.", "استلمه العميل؟ اضغط «تم الاستلام»، فيختفي من القائمة.")),
  ]],
  "not-told": [w("The customer was not told", "لم يصل تنبيه للعميل"), [
    part("tour.order.told", w("No alert", "لا يوجد تنبيه"), w("The order is ready, but the customer does not know. Tell them.", "الطلب جاهز، لكن العميل لا يعرف. أخبره.")),
    part("tour.order.tell", w("WhatsApp message", "رسالة واتساب"), w("Press here. WhatsApp opens with the message, and you press send.", "اضغط هنا. يفتح واتساب والرسالة مكتوبة، ثم تضغط أنت إرسال.")),
    part("tour.order.picked-up", w("Picked up", "تم الاستلام"), w("Press Picked up only after the customer takes the order.", "اضغط «تم الاستلام» فقط بعد أن يأخذ العميل طلبه.")),
  ]],
  got: [w("The customer says they have it", "العميل يقول إنه استلمه"), [
    part("tour.order.told", w("Picked up by customer", "استلمه العميل"), w("The customer said they have it. It leaves your list by itself.", "أكّد العميل أنه استلم الطلب. سيختفي وحده من القائمة.")),
    part("tour.order.remove", w("Remove now", "إزالة الآن"), w("Do not want to wait? Press Remove now.", "لا تريد الانتظار؟ اضغط «إزالة الآن».")),
    part("tour.order.not-picked-up", w("Not picked up", "لم يستلمه"), w("Order still with you? Press Not picked up to keep it.", "الطلب ما زال عندك؟ اضغط «لم يستلمه» ليبقى في القائمة.")),
  ]],
  later: [w("Order booked for later", "طلب محجوز لوقت لاحق"), [
    part("tour.order.due", w("When it is wanted", "الموعد المطلوب"), w("The customer wants the order at this time.", "يريد العميل طلبه في هذا الموعد.")),
    part("tour.order.time", w("When to start", "موعد البدء"), w("When to start making it. This phone reminds you, so just wait.", "موعد بدء التحضير. سيذكّرك هذا الهاتف، فانتظر فقط.")),
    part("tour.order.start", w("Start making it now", "ابدأ التحضير الآن"), w("Want to start early? Press Start making it now.", "تريد البدء مبكرًا؟ اضغط «ابدأ التحضير الآن».")),
  ]],
  cancelled: [w("The customer cancelled", "ألغى العميل الطلب"), [
    part("tour.order.status", w("Cancelled", "أُلغي الطلب"), w("The customer cancelled. Do not make this order.", "ألغى العميل طلبه. لا تحضّر هذا الطلب.")),
    part("tour.order.close", w("Close", "إغلاق"), w("You read it? Press Close, and it leaves your list.", "قرأته؟ اضغط «إغلاق»، فيختفي من القائمة.")),
  ]],
  failed: [w("Your confirm did not go through", "لم يصل تأكيدك"), [
    part("tour.order.failed", w("Not saved", "لم يُحفظ"), w("You pressed Confirm, but it was not saved. The customer still waits.", "ضغطت «تأكيد الطلب»، لكنه لم يُحفظ. ما زال العميل ينتظر.")),
    part("tour.order.try-again", w("Try again", "حاول مرة أخرى"), w("Check the internet, then press Try again.", "تأكد من الإنترنت، ثم اضغط «حاول مرة أخرى».")),
  ]],
};

/** The screen an example is on while it is open (screens/counter/cashier-work.tsx), which its tour ends with. */
export const exampleScreen = (id: string) => `counter-example-${id}`;
export const exampleTours: readonly Topic[] = EXAMPLE_IDS.map((id) => tour(exampleScreen(id), cases[id][0], cases[id][1], { example: true }));
