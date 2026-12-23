// Owns the plain English and Arabic words owners see for Worker error codes; codes stay on the error for screens that branch on them.
type Words = { en: string; ar: string };

const known: Record<string, Words> = {
  offline: { en: "Couldn't reach NexTap. Check your internet connection and try again.", ar: "تعذّر الوصول إلى NexTap. تحقق من اتصالك بالإنترنت وحاول مرة أخرى." },
  revision_conflict: { en: "This changed since you opened it. Reload and try again.", ar: "تغيّر هذا منذ فتحته. أعد التحميل وحاول مرة أخرى." },
  stale_revision: { en: "Your access was just updated. Reload and try again.", ar: "تم تحديث صلاحياتك للتو. أعد التحميل وحاول مرة أخرى." },
  idempotency_conflict: { en: "This was already sent with different details. Try again.", ar: "أُرسل هذا من قبل بتفاصيل مختلفة. حاول مرة أخرى." },
  palette_already_chosen: { en: "Your colors are already set. To change them, contact NexTap.", ar: "ألوانك محددة بالفعل. لتغييرها تواصل مع NexTap." },
  palette_not_available: { en: "That palette isn't available anymore. Pick another one.", ar: "لوحة الألوان هذه لم تعد متاحة. اختر غيرها." },
  forbidden: { en: "You don't have access to this. Ask the business owner.", ar: "ليست لديك صلاحية لهذا. اسأل مالك النشاط." },
  unauthorized: { en: "You're signed out. Open your access link again.", ar: "تم تسجيل خروجك. افتح رابط الدخول مرة أخرى." },
  not_found: { en: "This couldn't be found. It may have been removed.", ar: "تعذّر العثور على هذا. ربما تم حذفه." },
  page_not_found: { en: "This page couldn't be found.", ar: "تعذّر العثور على هذه الصفحة." },
  business_not_found: { en: "This business couldn't be found.", ar: "تعذّر العثور على هذا النشاط." },
  invalid_email: { en: "Enter a valid email address.", ar: "أدخل بريدًا إلكترونيًا صحيحًا." },
  invitation_delivery_unavailable: { en: "Invitations can't be emailed yet because email sending isn't set up.", ar: "لا يمكن إرسال الدعوات بالبريد بعد لأن إرسال البريد غير مُعد." },
  delivery_unavailable: { en: "The invitation was made, but the email couldn't be sent. Try Resend later.", ar: "تم إنشاء الدعوة لكن تعذّر إرسال البريد. جرّب إعادة الإرسال لاحقًا." },
  invitation_invalid: { en: "This invitation is no longer valid.", ar: "هذه الدعوة لم تعد صالحة." },
  invalid_timezone: { en: "Choose a valid time zone, like Africa/Cairo.", ar: "اختر منطقة زمنية صحيحة، مثل Africa/Cairo." },
  invalid_weekly_hours: { en: "Check the opening hours: each day needs a start before its end, with no overlaps.", ar: "راجع مواعيد العمل: يجب أن يبدأ كل يوم قبل نهايته دون تداخل." },
  invalid_schedule_interval: { en: "Check the start and end times.", ar: "راجع وقتي البداية والنهاية." },
  schedule_overlap: { en: "This overlaps another schedule.", ar: "هذا يتداخل مع جدول آخر." },
  schedule_already_ended: { en: "Its end time has already passed. Choose a later end.", ar: "وقت انتهائه مرّ بالفعل. اختر وقت انتهاء لاحقًا." },
  slug_reserved: { en: "That page address is taken. Try another one.", ar: "عنوان الصفحة هذا مستخدم. جرّب عنوانًا آخر." },
  media_still_referenced: { en: "This photo is still used on the page. Remove it there first.", ar: "هذه الصورة ما زالت مستخدمة في الصفحة. احذفها من هناك أولًا." },
  image_count_limit_exceeded: { en: "You've reached the photo limit for your plan.", ar: "وصلت إلى حد الصور في خطتك." },
  unsupported_or_mismatched_media_type: { en: "This file type isn't supported. Use a JPEG, PNG or WebP photo.", ar: "نوع الملف غير مدعوم. استخدم صورة JPEG أو PNG أو WebP." },
  feature_not_entitled: { en: "Your plan doesn't include this. Ask NexTap to change your plan.", ar: "باقتك لا تشمل هذا. اطلب من NexTap تغيير باقتك." },
  too_soon: { en: "Please wait a moment before trying again.", ar: "انتظر قليلًا قبل المحاولة مرة أخرى." },
  pin_locked: { en: "Too many wrong PINs. Wait a few minutes and try again.", ar: "محاولات PIN خاطئة كثيرة. انتظر بضع دقائق وحاول مرة أخرى." },
  pager_not_configured: { en: "Order alerts aren't set up for this page yet.", ar: "تنبيهات الطلبات غير مُعدة لهذه الصفحة بعد." },
  invalid_catalog_options: { en: "Check the product choices: each needs a name.", ar: "راجع خيارات المنتج: كل خيار يحتاج اسمًا." },
  invalid_offer: { en: "Check the offer: pick products and a discount.", ar: "راجع العرض: اختر المنتجات والخصم." },
};

const generic: Words = { en: "Something went wrong. Try again.", ar: "حدث خطأ. حاول مرة أخرى." };

function currentLocale(): "en" | "ar" {
  return typeof document !== "undefined" && document.documentElement.lang === "ar" ? "ar" : "en";
}

/** Words for a Worker error code. A message that is already a sentence is kept; a bare code becomes plain words. */
export function ownerErrorText(code: string, message: string, locale: "en" | "ar" = currentLocale()): string {
  const words = known[code] ?? (message && known[message]);
  if (words) return words[locale];
  // "invalid_profile_view", "The request failed (500)." and similar never reach the owner as they are.
  const looksTechnical = /^[a-z0-9_.:-]+$/.test(message) || /\(\d{3}\)/.test(message) || !message;
  return looksTechnical ? generic[locale] : message;
}

/** Whether a code has its own words (otherwise callers pick a fitting general sentence). */
export function hasOwnerErrorText(code: string): boolean {
  return Object.hasOwn(known, code);
}
