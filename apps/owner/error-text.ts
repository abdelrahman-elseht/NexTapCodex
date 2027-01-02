// Owns the plain English and Arabic words owners see for Worker error codes; codes stay on the error for screens that branch on them.
import { CATALOG_PRODUCT_LIMIT } from "@/workers/phase1-foundation/src/domain/catalog-limits";
import { getEntitlements } from "@/workers/phase1-foundation/src/domain/entitlements";

type Words = { en: string; ar: string };
// Only tier 2 is ever refused for a menu limit of its plan (tier 1 has no menu), so its numbers are the ones to say.
const t2 = getEntitlements("T2");
const moreOnTier3 = { en: "Tier 3 has more: ask NexTap to change your plan.", ar: "الباقة 3 تسمح بأكثر: اطلب من NexTap تغيير باقتك." };
const each = (codes: string, en: string, ar: string): Record<string, Words> => Object.fromEntries(codes.split(" ").map((code) => [code, { en, ar }]));

const known: Record<string, Words> = {
  offline: { en: "Couldn't reach NexTap. Check your internet connection and try again.", ar: "تعذّر الوصول إلى NexTap. تحقق من اتصالك بالإنترنت وحاول مرة أخرى." },
  revision_conflict: { en: "This changed since you opened it. Reload and try again.", ar: "تغيّر هذا منذ فتحته. أعد التحميل وحاول مرة أخرى." },
  stale_revision: { en: "Your access was just updated. Reload and try again.", ar: "تم تحديث صلاحياتك للتو. أعد التحميل وحاول مرة أخرى." },
  idempotency_conflict: { en: "This was already sent with different details. Try again.", ar: "أُرسل هذا من قبل بتفاصيل مختلفة. حاول مرة أخرى." },
  palette_already_chosen: { en: "Your colors are already set. To change them, contact NexTap.", ar: "ألوانك محددة بالفعل. لتغييرها تواصل مع NexTap." },
  palette_not_available: { en: "That palette isn't available anymore. Pick another one.", ar: "لوحة الألوان هذه لم تعد متاحة. اختر غيرها." },
  access_off: { en: "The owner turned off your access.", ar: "أوقف صاحب النشاط صلاحيتك." },
  access_off_save: { en: "Not saved.", ar: "لم يتم الحفظ." },
  forbidden: { en: "You don't have access to this. Ask the business owner.", ar: "ليست لديك صلاحية لهذا. اسأل مالك النشاط." },
  unauthorized: { en: "You were signed out. Try again.", ar: "تم تسجيل خروجك. حاول مرة أخرى." },
  not_found: { en: "This couldn't be found. It may have been removed.", ar: "تعذّر العثور على هذا. ربما تم حذفه." },
  page_not_found: { en: "This page couldn't be found.", ar: "تعذّر العثور على هذه الصفحة." },
  business_not_found: { en: "This business couldn't be found.", ar: "تعذّر العثور على هذا النشاط." },
  invalid_email: { en: "Enter a valid email address.", ar: "أدخل بريدًا إلكترونيًا صحيحًا." },
  invitation_delivery_unavailable: { en: "Invitations can't be emailed yet because email sending isn't set up.", ar: "لا يمكن إرسال الدعوات بالبريد بعد لأن إرسال البريد غير مُعد." },
  delivery_unavailable: { en: "The invitation was made, but the email couldn't be sent. Try Send again later.", ar: "تم إنشاء الدعوة لكن تعذّر إرسال البريد. جرّب إعادة الإرسال لاحقًا." },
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
  needs_publish_later: { en: "An offer that starts later needs “Publish changes”. Ask the business owner.", ar: "العرض الذي يبدأ لاحقًا يحتاج صلاحية «نشر التغييرات». اسأل مالك النشاط." },
  needs_publish_end: { en: "Changing when it ends needs “Publish changes”, because customers would get the new time. Ask the business owner.", ar: "تغيير موعد الانتهاء يحتاج صلاحية «نشر التغييرات»، لأن العملاء سيحصلون على الموعد الجديد. اسأل مالك النشاط." },
  needs_publish_dates_waiting: { en: "This offer has a date change that was saved and not published, so changing it needs “Publish changes”. Ask the business owner.", ar: "في هذا العرض تغيير في الموعد حُفظ ولم يُنشر، لذلك تغييره يحتاج صلاحية «نشر التغييرات». اسأل مالك النشاط." },
  needs_publish_cancel: { en: "Customers already see this, so ending it needs “Publish changes”. Ask the business owner.", ar: "العملاء يرون هذا الآن، لذلك إنهاؤه يحتاج صلاحية «نشر التغييرات». اسأل مالك النشاط." },
  needs_publish_now: { en: "Putting it on the page now needs “Publish changes”. Ask the business owner.", ar: "وضعه على الصفحة الآن يحتاج صلاحية «نشر التغييرات». اسأل مالك النشاط." },
  needs_publish_sold_out: { en: "Changing “Sold out” needs “Publish changes”, because customers see it at once. Ask the business owner.", ar: "تغيير «نفد اليوم» يحتاج صلاحية «نشر التغييرات»، لأن العملاء يرونه فورًا. اسأل مالك النشاط." },
  feature_not_entitled: { en: "Your plan doesn't include this. Ask NexTap to change your plan.", ar: "باقتك لا تشمل هذا. اطلب من NexTap تغيير باقتك." },
  too_soon: { en: "Please wait a moment before trying again.", ar: "انتظر قليلًا قبل المحاولة مرة أخرى." },
  pin_locked: { en: "Too many wrong PINs. Wait a few minutes and try again.", ar: "محاولات PIN خاطئة كثيرة. انتظر بضع دقائق وحاول مرة أخرى." },
  pager_not_configured: { en: "Order alerts aren't set up for this page yet.", ar: "تنبيهات الطلبات غير مُعدة لهذه الصفحة بعد." },
  invalid_catalog_options: { en: "Check the product choices: each needs a name.", ar: "راجع خيارات المنتج: كل خيار يحتاج اسمًا." },
  invalid_offer: { en: "Check the offer: pick products and a discount.", ar: "راجع العرض: اختر المنتجات والخصم." },
  invalid_offer_choices: { en: "This offer would ask guests for more than 8 required choices, and 8 is the most one offer can ask. Take some items out, or make a choice optional.", ar: "سيطلب هذا العرض من العميل أكثر من 8 اختيارات إلزامية، وأقصى ما يطلبه العرض الواحد 8. أزل بعض الأصناف أو اجعل أحد الاختيارات اختياريًا." },
  invalid_offer_products: { en: "Check the offer: pick products and a discount.", ar: "راجع العرض: اختر المنتجات والخصم." },
  catalog_product_limit: { en: `A menu can have up to ${CATALOG_PRODUCT_LIMIT} products. Remove one before adding another.`, ar: `يمكن أن تحتوي القائمة على ${CATALOG_PRODUCT_LIMIT} منتج كحد أقصى. احذف منتجًا قبل إضافة آخر.` },
  plan_item_limit: { en: `Your plan's menu holds up to ${t2.maxItems} items. ${moreOnTier3.en}`, ar: `تتسع قائمة باقتك لـ${t2.maxItems} صنفًا على الأكثر. ${moreOnTier3.ar}` },
  plan_choice_limit: { en: `Your plan allows up to ${t2.maxItemChoices} groups of choices on one item. ${moreOnTier3.en}`, ar: `باقتك تسمح بـ${t2.maxItemChoices} مجموعات اختيارات على الأكثر للصنف الواحد. ${moreOnTier3.ar}` },
  plan_answer_limit: { en: `Your plan allows up to ${t2.maxChoiceAnswers} choices in one group. ${moreOnTier3.en}`, ar: `باقتك تسمح بـ${t2.maxChoiceAnswers} اختيارًا على الأكثر في المجموعة الواحدة. ${moreOnTier3.ar}` },
  catalog_snapshot_too_large: { en: "The menu is too large. Remove some items or shorten their texts.", ar: "القائمة أكبر من اللازم. احذف بعض العناصر أو اختصر نصوصها." },
  linked_catalog_is_read_only: { en: "This branch shows the main page's menu. Edit it on the main page.", ar: "هذا الفرع يعرض قائمة الصفحة الرئيسية. عدّلها من الصفحة الرئيسية." },
  ...each("category_not_found product_not_found catalog_product_not_found option_not_found catalog_option_group_not_found", "That item is no longer there. Reload and try again.", "هذا العنصر لم يعد موجودًا. أعد التحميل وحاول مرة أخرى."),
  item_has_no_price: { en: "Give this item a price first.", ar: "ضع سعرًا لهذا العنصر أولًا." },
  option_price_below_item_price: { en: "A choice can't cost less than the item itself.", ar: "لا يمكن أن يقل سعر الاختيار عن سعر العنصر." },
  ...each("invalid_price invalid_catalog_price", "Enter a valid price.", "أدخل سعرًا صحيحًا."),
  invalid_catalog_description: { en: "The description must be 2000 characters or fewer.", ar: "يجب ألا يزيد الوصف على 2000 حرف." },
  invalid_menu_times: { en: "Check the menu times: each needs a name in your page’s language, and hours with different From and To.", ar: "راجع أوقات القائمة: كل وقت يحتاج إلى اسم بلغة صفحتك، ووقت بداية مختلف عن وقت النهاية." },
  menu_time_in_use: { en: "Something is served only at the time you deleted. Reload, then delete it again.", ar: "هناك ما يُقدَّم في الوقت الذي حذفته فقط. أعد التحميل ثم احذفه مرة أخرى." },
  invalid_catalog_category: { en: "Check the categories. A category may have been removed.", ar: "راجع الفئات. ربما تمت إزالة إحدى الفئات." },
  invalid_catalog_media: { en: "A product photo couldn't be used. Choose the photo again.", ar: "تعذر استخدام صورة منتج. اختر الصورة مرة أخرى." },
  ...each("invalid_catalog_product invalid_catalog_details invalid_catalog_localized_text invalid_item_changes", "Check the product details. Each product needs a name in the page language.", "راجع بيانات المنتج. كل منتج يحتاج اسمًا بلغة الصفحة."),
  invalid_catalog_status_labels: { en: "Check the status labels.", ar: "راجع تسميات الحالة." },
  ...each("publication_failed publication_artifact_integrity_failed catalog_artifact_write_failed catalog_artifact_integrity_failed published_catalog_snapshot_missing", "The page couldn't be published. Try publishing again.", "تعذر نشر الصفحة. حاول النشر مرة أخرى."),
  ...each("publication_catalog_media_missing publication_media_reference_missing publication_media_source_invalid publication_media_source_missing media_reference_invalid", "A photo on this page is missing. Choose it again, save, then publish.", "إحدى صور الصفحة مفقودة. اخترها مرة أخرى واحفظ ثم انشر."),
  page_not_published: { en: "Publish your page first.", ar: "انشر صفحتك أولًا." },
  invalid_slug: { en: "Use lowercase letters, numbers and hyphens in the page address.", ar: "استخدم أحرفًا لاتينية صغيرة وأرقامًا وواصلات في عنوان الصفحة." },
  slug_request_conflict: { en: "Your address request was already answered. Reload to see it.", ar: "تم الرد على طلب العنوان. أعد التحميل لرؤيته." },
  ...each("image_dimensions_exceed_policy", "This photo is too large. Use a smaller one.", "أبعاد الصورة كبيرة جدًا. استخدم صورة أصغر."),
  ...each("unsupported_image_type invalid_image invalid_jpeg_image invalid_webp_image invalid_avif_image media_dimensions_mismatch media_metadata_invalid invalid_media_size", "This file can't be used. Choose a JPEG, PNG or WebP photo.", "لا يمكن استخدام هذا الملف. اختر صورة JPEG أو PNG أو WebP."),
  media_photo_required: { en: "Choose a photo first.", ar: "اختر صورة أولًا." },
  media_not_found: { en: "This photo is no longer there. Reload and try again.", ar: "هذه الصورة لم تعد موجودة. أعد التحميل وحاول مرة أخرى." },
  invalid_wifi_network: { en: "Enter the Wi-Fi network name.", ar: "أدخل اسم شبكة الواي فاي." },
  invalid_wifi_password: { en: "Check the Wi-Fi password.", ar: "راجع كلمة سر الواي فاي." },
  ...each("invalid_wifi_fields invalid_wifi_qr", "Check the Wi-Fi details and try again.", "راجع بيانات الواي فاي وحاول مرة أخرى."),
  invalid_lead_date_range: { en: "Pick up to seven days, out of the last 7 days.", ar: "اختر سبعة أيام على الأكثر، من آخر 7 أيام." },
  ...each("catalog_not_entitled cart_not_entitled wifi_leads_not_entitled order_modes_unavailable", "Your plan doesn't include this. Ask NexTap to change your plan.", "باقتك لا تشمل هذا. اطلب من NexTap تغيير باقتك."),
  keep_over_plan_limit: { en: "That is more than your plan keeps. Choose fewer.", ar: "هذا أكثر مما تسمح به باقتك. اختر عددًا أقل." },
  staff_within_plan: { en: "Your team already fits your plan. There is nothing to choose.", ar: "فريقك ضمن حدود باقتك بالفعل. لا يوجد ما تختاره." },
  too_many_cashiers: { en: "You've reached the number of cashiers your plan allows.", ar: "وصلت إلى عدد الكاشير الذي تسمح به باقتك." },
  ...each("too_many_counter_phones too_many_pager_phones one_phone_below_tier_4", "Too many phones are already set up. Remove one and try again.", "عدد الهواتف المُعدّة كبير. احذف هاتفًا ثم أعد المحاولة."),
  one_per_role_below_tier_4: { en: "Your plan allows one person in each role.", ar: "تسمح باقتك بشخص واحد لكل دور." },
  cashier_name_taken: { en: "A cashier already has this name. Use another.", ar: "يوجد كاشير بهذا الاسم. استخدم اسمًا آخر." },
  cashier_pin_taken: { en: "Choose a different PIN.", ar: "اختر رمز PIN مختلفًا." },
  ...each("cashier_not_found staff_not_found", "This person is no longer on your team. Reload to see the list.", "هذا الشخص لم يعد ضمن فريقك. أعد التحميل لرؤية القائمة."),
  manager_pin_required: { en: "Enter the manager PIN to continue.", ar: "أدخل رمز PIN الخاص بالمدير للمتابعة." },
  wrong_pin: { en: "That PIN isn't right. Try again.", ar: "رمز PIN غير صحيح. حاول مرة أخرى." },
  invalid_display_name: { en: "Use a name of up to 60 letters, without numbers or symbols.", ar: "استخدم اسمًا من 60 حرفًا على الأكثر دون أرقام أو رموز." },
  invalid_phone: { en: "Enter a valid phone number.", ar: "أدخل رقم هاتف صحيحًا." },
  ...each("counter_locked counter_required cashier_sign_in_required", "This phone is set up for the counter. Sign in as a cashier.", "هذا الهاتف مُعد للكاشير. سجّل الدخول كموظف كاشير."),
  telegram_not_configured: { en: "Telegram isn't set up yet.", ar: "تيليجرام غير مُعد بعد." },
  telegram_link_target_no_page_access: { en: "This person can't see that page. Allow it in People & access first.", ar: "هذا الشخص لا يرى هذه الصفحة. اسمح له من «الأشخاص والصلاحيات» أولًا." },
  telegram_link_target_not_found: { en: "That person or page is no longer there. Reload and try again.", ar: "هذا الشخص أو الصفحة لم يعد موجودًا. أعد التحميل وحاول مرة أخرى." },
  push_endpoint_not_allowed: { en: "This browser can't receive order alerts. Try another browser.", ar: "هذا المتصفح لا يستقبل تنبيهات الطلبات. جرّب متصفحًا آخر." },
  order_flagged: { en: "Some items need checking. Review the order.", ar: "بعض العناصر تحتاج إلى مراجعة. راجع الطلب." },
  prices_changed: { en: "Prices changed. Review the order and try again.", ar: "تغيّرت الأسعار. راجع الطلب وحاول مرة أخرى." },
  order_limit: { en: "Too many orders are open right now. Finish some and try again.", ar: "عدد الطلبات المفتوحة كبير الآن. أنهِ بعضها وحاول مرة أخرى." },
  too_many_items: { en: "This order has too many items. Split it in two.", ar: "في هذا الطلب عناصر كثيرة. قسّمه إلى طلبين." },
  table_out_of_range: { en: "There is no table with that number.", ar: "لا توجد طاولة بهذا الرقم." },
  invalid_order_code: { en: "That order code isn't valid. Scan it again.", ar: "رمز الطلب غير صالح. امسحه مرة أخرى." },
  order_stops_changed: { en: "Someone else just changed this. Reload and try again.", ar: "غيّر شخص آخر هذا للتو. أعد التحميل وحاول مرة أخرى." },
  ...each("invalid_order_modes invalid_order_times invalid_order_deals invalid_order_remote", "Check the order settings and try again.", "راجع إعدادات الطلبات وحاول مرة أخرى."),
  card_not_found: { en: "This card couldn't be found.", ar: "تعذّر العثور على هذه البطاقة." },
  ...each("card_code_invalid card_unavailable", "This card can't be read or used. Check it and try again.", "تعذر قراءة هذه البطاقة أو استخدامها. راجعها وحاول مرة أخرى."),
  card_changed: { en: "This card just changed. Look it up again.", ar: "تغيّرت هذه البطاقة للتو. ابحث عنها مرة أخرى." },
  ...each("already_stamped stamp_too_old", "This order can't be stamped again.", "لا يمكن ختم هذا الطلب مرة أخرى."),
  already_redeemed: { en: "This reward was already used.", ar: "استُخدمت هذه المكافأة من قبل." },
  ...each("cashier_daily_cap", "You've reached today's stamping limit. Ask the manager.", "وصلت إلى حد الأختام اليومي. اسأل المدير."),
  ...each("loyalty_off loyalty_not_configured", "The loyalty card isn't switched on for this business.", "بطاقة الولاء غير مفعّلة لهذا النشاط."),
  below_minimum: { en: "The order is below the minimum for a stamp.", ar: "قيمة الطلب أقل من الحد الأدنى للختم." },
  minimum_confirm_required: { en: "Confirm the order reached the minimum, then stamp it.", ar: "أكّد أن الطلب بلغ الحد الأدنى ثم اختمه." },
  invalid_stamps: { en: "Check the number of stamps.", ar: "راجع عدد الأختام." },
  schedule_not_found: { en: "This schedule is no longer there. Reload to see the list.", ar: "هذا الجدول لم يعد موجودًا. أعد التحميل لرؤية القائمة." },
  ...each("invalid_schedule_time invalid_all_day_schedule schedule_dates_required", "Check the start and end of the schedule.", "راجع بداية الجدول ونهايته."),
  invalid_local_schedule_time: { en: "That time doesn't exist because the clocks move that day. Choose another time.", ar: "هذا الوقت غير موجود لأن الساعة تتغير في ذلك اليوم. اختر وقتًا آخر." },
  timezone_offset_required: { en: "That time happens twice because the clocks move that day. Choose which one.", ar: "هذا الوقت يتكرر لأن الساعة تتغير في ذلك اليوم. حدد أيهما تقصد." },
  announcement_text_required: { en: "Write the announcement text.", ar: "اكتب نص الإعلان." },
  announcement_too_long: { en: "The announcement is too long. Shorten it.", ar: "نص الإعلان طويل. اختصره." },
  invalid_vodafone_cash_number: { en: "Enter a valid Vodafone Cash number.", ar: "أدخل رقم فودافون كاش صحيحًا." },
  template_already_chosen: { en: "Your page design is already set. To change it, contact NexTap.", ar: "تصميم صفحتك محدد بالفعل. لتغييره تواصل مع NexTap." },
  ...each("invalid_site_template unknown_template", "That design isn't available. Pick another one.", "هذا التصميم غير متاح. اختر غيره."),
  palette_contrast_failed: { en: "Some text would be hard to read in these colors. Pick others.", ar: "بعض النصوص ستكون صعبة القراءة بهذه الألوان. اختر غيرها." },
  ai_not_configured: { en: "The assistant isn't set up yet.", ar: "المساعد غير مُعد بعد." },
  photos_needed: { en: "Add your photos again, then continue.", ar: "أضف صورك مرة أخرى ثم تابع." },
  nothing_to_read: { en: "Add a photo or some text first.", ar: "أضف صورة أو نصًا أولًا." },
  invalid_request: { en: "Some of the details are not valid. Check them and try again.", ar: "بعض البيانات غير صحيحة. راجعها ثم حاول مرة أخرى." },
  rate_limited: { en: "Too many tries. Wait a moment and try again.", ar: "محاولات كثيرة. انتظر قليلًا ثم حاول مرة أخرى." },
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
