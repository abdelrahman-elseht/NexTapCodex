// Fixed UI copy of the bound site page in Arabic, keyed by the English prototype text. One dictionary feeds the server markup
// (the bands, the top, the footer, and the static overlay markup) and the browser scripts (site data field "copy").
// English pages use the prototype text unchanged. Owns the dictionary and the lookup only. Excludes the business's own text
// (view model and catalog values), and the scripts that read the dictionary (public/profile-assets/site/catalog-data.js).

export type SiteCopyLanguage = "en" | "ar";

/** English prototype text to Arabic. "{name}" placeholders are filled by the caller. */
export const SITE_COPY_AR: Readonly<Record<string, string>> = {
  "Pickup date & time": "وقت الاستلام",
  "Find your next favorite.": "اعثر على مفضلتك القادمة.",
  "Search coffee, pastries, and more": "ابحث عن القهوة والمعجنات والمزيد",
  "Search": "بحث",
  "Filters": "التصفية",
  "Offers worth a pause": "عروض تستحق التوقف",
  "Browse categories": "تصفح الفئات",
  "Uncategorised": "غير مصنفة",
  "Categories": "الفئات",
  "Close": "إغلاق",
  "Milk": "الحليب",
  "Temperature": "الحرارة",
  "Decrease quantity": "تقليل الكمية",
  "Increase quantity": "زيادة الكمية",
  "Choose up to {max}": "اختر حتى {max}",
  "Required": "مطلوب",
  "Optional": "اختياري",
  "Sold out": "نفد",
  "Includes": "يشمل",
  "Add to cart": "أضف إلى السلة",
  "Edit": "تعديل",
  "Remove": "إزالة",
  "Save": "حفظ",
  "Max 9 per item": "الحد الأقصى ٩ لكل صنف",
  "No items in {category} yet.": "لا توجد عناصر في {category} حتى الآن.",
  "Vodafone Cash": "فودافون كاش",
  "Enter the amount in EGP, then check the number before you send.": "أدخل المبلغ بالجنيه المصري، ثم تحقق من الرقم قبل الإرسال.",
  "Amount (EGP)": "المبلغ (جنيه)",
  "Full code": "الكود كاملًا",
  "Open dialer": "فتح لوحة الاتصال",
  "Copy full code": "نسخ الكود كاملًا",
  "NexTap never asks for a PIN or OTP and does not confirm payments.": "لا تطلب NexTap رمز PIN أو OTP ولا تؤكد المدفوعات.",
  "Wi-Fi access": "الوصول إلى الواي فاي",
  "Fill in your details to get the Wi-Fi.": "أدخل بياناتك للحصول على الواي فاي.",
  "Get Wi-Fi": "احصل على الواي فاي",
  "Connect to Wi-Fi": "الاتصال بالواي فاي",
  "Scan the code, or copy the details below.": "امسح الرمز، أو انسخ التفاصيل أدناه.",
  "Network name": "اسم الشبكة",
  "Password": "كلمة المرور",
  "Copy name": "نسخ الاسم",
  "Copy password": "نسخ كلمة المرور",
  "Wi-Fi QR code": "رمز QR للواي فاي",
  "Wi-Fi network QR code": "رمز QR لشبكة الواي فاي",
  "Review your items": "راجع طلبك",
  "Cart": "السلة",
  "Special instructions": "تعليمات خاصة",
  "(optional)": "(اختياري)",
  "Order summary": "ملخص الطلب",
  "Main": "التنقل الرئيسي",
  "Home": "الرئيسية",
  "Catalog": "القائمة",
  "Profile": "الملف الشخصي",
  "{name} profile": "الملف الشخصي لـ{name}",
  "Share profile": "مشاركة الملف",
  "Save contact": "حفظ جهة الاتصال",
  "Get directions": "الحصول على الاتجاهات",
  "Powered by": "مدعوم من",
  "Add to contacts": "إضافة إلى جهات الاتصال",
  "Today's update": "تحديث اليوم",
  "Add {name} to contacts": "إضافة {name} إلى جهات الاتصال",
  "CALL": "اتصل",
  "WHATSAPP": "واتساب",
  "DIRECTIONS": "الاتجاهات",
  "REVIEWS": "التقييمات",
  "WI-FI": "واي فاي",
  "Call": "اتصال",
  "WhatsApp": "واتساب",
  "Directions": "الاتجاهات",
  "Reviews": "التقييمات",
  "Wi-Fi": "واي فاي",
  "Services": "الخدمات",
  "Show details: {name}": "عرض التفاصيل: {name}",
  "Book now": "احجز الآن",
  "From {price}": "من {price}",
  "Top picks": "اختيارات مميزة",
  "Gallery": "معرض الصور",
  "Social links": "روابط التواصل",
  "Opening hours": "ساعات العمل",
  "Locations": "الفروع",
  "FAQs": "الأسئلة الشائعة",
  "Payment options": "طرق الدفع",
  "SEE MORE": "عرض المزيد",
  "SEE LESS": "عرض أقل",
  "All": "الكل",
  "{count} AVAILABLE": "{count} متاح",
  "GET OFFER": "احصل على العرض",
  "Recommended in {category}": "موصى به في {category}",
  "this category": "هذه الفئة",
  "Nothing matches your search.": "لا توجد نتائج تطابق بحثك.",
  "Add {name}": "أضف {name}",
  "Added {qty} to cart": "تمت إضافة {qty} إلى السلة",
  "Copied": "تم النسخ",
  "Your name": "اسمك",
  "We could not submit the form. Your entries are still here; please try again.": "تعذر إرسال النموذج. بياناتك ما زالت هنا، فحاول مرة أخرى.",
  "Your cart is empty": "سلتك فارغة",
  "Add something from the menu and it will show up here.": "أضف شيئًا من القائمة وسيظهر هنا.",
  "Browse the menu": "تصفح القائمة",
  "How would you like to receive your order?": "كيف تود استلام طلبك؟",
  "Add a note for your order...": "أضف ملاحظة لطلبك...",
  "Order Summary": "ملخص الطلب",
  "Taxes": "الضرائب",
  "Service fees": "رسوم الخدمة",
  "Delivery fees": "رسوم التوصيل",
  "Subtotal": "المجموع الفرعي",
  "Total": "الإجمالي",
  "Confirm": "تأكيد",
  "Confirm on whatsapp": "تأكيد عبر واتساب",
  "Order receipt": "إيصال الطلب",
  "Order type": "نوع الطلب",
  "Details": "التفاصيل",
  "Pending": "قيد الانتظار",
  "Confirmed": "مؤكد",
  "Done": "تم",
  "Show this to your waiter": "أرِ هذا الإيصال للنادل",
  "Table": "الطاولة",
  "Table number": "رقم الطاولة",
  "Enter your table number": "أدخل رقم الطاولة",
  "Sent": "تم الإرسال",
  "Not sent": "لم يُرسل",
  "Request sent. Staff will be with you soon.": "تم إرسال الطلب. سيأتيك أحد الموظفين قريبًا.",
  "Please wait a moment and try again": "يرجى الانتظار قليلًا ثم المحاولة مرة أخرى",
  "This receipt lists everything you ordered. Show it to the waiter or any staff member so they know what to bring.": "يتضمن هذا الإيصال كل ما طلبته. أرِه للنادل أو لأي موظف ليعرفوا ما يجب إحضاره.",
  "Thank you, your order is confirmed": "شكرًا، تم تأكيد طلبك",
  "What happens next": "ماذا يحدث بعد ذلك؟",
  "You are taken to WhatsApp with your order ready.": "سيفتح واتساب ومعه طلبك جاهزًا.",
  "Press Send in the chat.": "اضغط إرسال في المحادثة.",
  "The shop confirms the order in the chat.": "يؤكد النشاط التجاري الطلب في المحادثة.",
  "Opening WhatsApp in": "فتح واتساب خلال",
  "seconds. Press Cancel if you are still not sure.": "ثانية. اضغط إلغاء إذا كنت غير متأكد.",
  "Automatic redirect cancelled. Press Open WhatsApp when you are ready.": "أُلغي التحويل التلقائي. اضغط فتح واتساب عندما تكون جاهزًا.",
  "Thank you, your order is pending until the shop confirms it.": "شكرًا، طلبك قيد الانتظار حتى يؤكده النشاط التجاري.",
  "Cancel": "إلغاء",
  "Open WhatsApp": "فتح واتساب",
  "Your browser blocked the new tab. Press Open WhatsApp to continue.": "منع المتصفح فتح التبويب الجديد. اضغط فتح واتساب للمتابعة.",
  "Review changed items or contact the business directly.": "راجع العناصر التي تغيرت، أو تواصل مع النشاط التجاري مباشرة.",
  "This business has no WhatsApp number yet.": "لا يملك هذا النشاط التجاري رقم واتساب بعد.",
};

/** Fills "{name}" placeholders; a value that is missing leaves its placeholder empty. */
function fill(text: string, values: Record<string, string | number> = {}): string {
  return text.replace(/\{(\w+)\}/g, (_, name: string) => String(values[name] ?? ""));
}

/** The copy lookup for a page language: English returns the prototype text, Arabic the dictionary entry (English when missing). */
export function siteCopy(language: string): (key: string, values?: Record<string, string | number>) => string {
  return (key, values) => fill(language === "ar" ? (SITE_COPY_AR[key] ?? key) : key, values);
}

/**
 * Replaces the English text of static markup with its Arabic entry. A match must be a whole text node or a whole
 * attribute value ("&gt;Text&lt;" or "Text" in quotes), so a longer sentence is never changed in part.
 */
export function localizeStaticMarkup(markup: string, language: SiteCopyLanguage): string {
  if (language !== "ar") return markup;
  let result = markup;
  for (const [english, arabic] of Object.entries(SITE_COPY_AR)) {
    result = result.split(`>${english}<`).join(`>${arabic}<`).split(`"${english}"`).join(`"${arabic}"`);
  }
  return result;
}
