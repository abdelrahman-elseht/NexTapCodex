// Owns the words for what the Worker refused on the Loyalty screen, in the owner's language (routes/owner-loyalty.ts).
import { OwnerAccessError, OwnerConflictError } from "../../api";
import { asError } from "../../ui";

/** The part of the screen an answer belongs to: a refused form names that form, never another's rule. */
export type Spot = "top" | "program" | "cashiers" | "phones" | "guest";

/** Said wherever a cashier phone needs a manager that is not there yet: the same words everywhere. */
export const managerFirst = (ar: boolean): string => codes.manager_pin_required![ar ? 1 : 0];
export const addManagerLabel = (ar: boolean): string => (ar ? "إضافة مدير" : "Add a manager");

const codes: Record<string, [string, string]> = {
  cashier_name_taken: ["Another cashier has this name.", "يوجد كاشير آخر بهذا الاسم."],
  cashier_pin_taken: ["Another cashier uses this PIN. Pick a different one.", "كاشير آخر يستخدم هذا الرقم السري. اختر رقمًا آخر."],
  manager_pin_required: ["Add a manager first: only a manager's PIN can take a phone out of cashier mode.", "أضف مديرًا أولًا: رقم المدير السري فقط يُخرج الهاتف من وضع الكاشير."],
  too_many_cashiers: ["You can have up to 50 cashiers.", "الحد الأقصى ٥٠ كاشير."],
  too_many_counter_phones: ["Up to 20 phones can be in cashier mode.", "الحد الأقصى ٢٠ هاتفًا في وضع الكاشير."],
  one_per_role_below_tier_4: ["Your plan has one cashier and one manager. Turn one off to add another; more staff come with tier 4.",
    "باقتك فيها كاشير واحد ومدير واحد. أوقف أحدهما لإضافة غيره؛ عدد أكبر من الموظفين متوفر في الباقة ٤."],
  one_phone_below_tier_4: ["Your plan has one cashier phone. Turn the other one off below to use this phone; more phones come with tier 4.",
    "باقتك فيها هاتف كاشير واحد. أوقف الهاتف الآخر بالأسفل لاستخدام هذا الهاتف؛ هواتف أكثر متوفرة في الباقة ٤."],
  feature_not_entitled: ["Waiter tables come with tier 4.", "طاولات النُدُل متوفرة في الباقة ٤."],
  loyalty_not_configured: ["Loyalty stamps are not set up on the server yet.", "أختام الولاء غير مُعدّة على الخادم بعد."],
  loyalty_off: ["Stamps are off.", "الأختام متوقفة."],
  invalid_phone: ["Check the phone number.", "راجع رقم الهاتف."],
  same_number: ["This is the number the card is already on.", "البطاقة على هذا الرقم بالفعل."],
  card_not_found: ["No card for this number.", "لا توجد بطاقة لهذا الرقم."],
  card_changed: ["This card changed just now. Check it, then press again.", "تغيّرت هذه البطاقة للتو. راجعها ثم اضغط مرة أخرى."],
  card_used: ["This card was used just now. Check it, then try again.", "استُخدمت هذه البطاقة للتو. راجعها ثم حاول مرة أخرى."],
  gift_held: ["A waiting order is using this card's gift. Confirm or ignore that order, then try again.", "طلب ينتظر الرد يستخدم هدية هذه البطاقة. أكّد الطلب أو تجاهله، ثم حاول مرة أخرى."],
  invalid_gift: ["This gift can't be saved. Pick its items again: one may have left your menu.", "تعذّر حفظ هذه الهدية. اختر أصنافها من جديد، فقد يكون أحدها حُذف من قائمتك."],
  card_moved: ["This card already moved.", "هذه البطاقة نُقلت بالفعل."],
  invalid_stamps: ["Choose a stamp count within the allowed range.", "اختر عدد أختام ضمن النطاق المسموح."],
  owner_only: ["You don't have access to change this. Ask the business owner.", "ليست لديك صلاحية لهذا التغيير. اطلبها من مالك النشاط."],
};
const invalidBy: Record<Spot, [string, string]> = {
  top: ["Check the values and try again.", "راجع القيم وحاول مرة أخرى."],
  program: ["Check the program values and try again.", "راجع قيم البرنامج وحاول مرة أخرى."],
  cashiers: ["Check the name and PIN: the PIN is 4 to 6 digits.", "راجع الاسم والرقم السري: من ٤ إلى ٦ أرقام."],
  phones: ["Check the phone name.", "راجع اسم الهاتف."],
  guest: ["Check the phone number.", "راجع رقم الهاتف."],
};

export const errorCode = (error: unknown): string => error instanceof OwnerConflictError || error instanceof OwnerAccessError ? error.code : (error as { code?: string } | null)?.code ?? "";

export function say(error: unknown, ar: boolean, at: Spot): string {
  const code = errorCode(error);
  const pair = code === "invalid_request" ? invalidBy[at] : codes[code];
  return pair ? pair[ar ? 1 : 0] : asError(error).message;
}
