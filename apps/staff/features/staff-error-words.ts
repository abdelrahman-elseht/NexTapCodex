/**
 * Owns the plain English and Arabic words staff see for every code the Worker (or the staff API adapter) can send:
 * what happened and what to do next. An unknown code gets a general sentence, with the code and request id kept
 * aside for support. tests/ui/staff/staff-error-words.test.tsx fails when a Worker code has no words here.
 */
import { ApiRequestError, type ApiError } from "@/apps/shared";
import { CATALOG_PRODUCT_LIMIT } from "@/workers/phase1-foundation/src/domain/catalog-limits";
import { getEntitlements } from "@/workers/phase1-foundation/src/domain/entitlements";

type Locale = "en" | "ar";
const t2 = getEntitlements("T2");
type Words = readonly [en: string, ar: string];
/** `summary` and `support` are set only when `message` carries a support reference in brackets. */
export type StaffFailure = ApiError & { summary?: string; support?: string };

const each = (codes: string, en: string, ar: string): Record<string, Words> => Object.fromEntries(codes.split(" ").map((code) => [code, [en, ar] as const]));

const signIn: Words = ["Cloudflare Access sign-in is required. Sign in, then retry.", "يلزم تسجيل الدخول عبر Cloudflare Access. سجّل الدخول ثم أعد المحاولة."];
const noAccess: Words = ["Your staff account does not have access to this business or operation. Ask a NexTap administrator for access.", "حسابك في فريق NexTap لا يملك صلاحية لهذا النشاط أو هذه العملية. اطلب من مسؤول NexTap مراجعة صلاحيتك."];
const gone: Words = ["This business or page is no longer available in your current staff scope.", "هذا النشاط أو هذه الصفحة لم تعد متاحة ضمن نطاقك الحالي."];
const statusWords: Record<number, Words> = { 401: signIn, 403: noAccess, 404: gone };
const general: Words = ["Something went wrong. Try again, and if it keeps happening send NexTap the code shown.", "حدث خطأ. أعد المحاولة، وإن تكرر فأرسل إلى NexTap الرمز الظاهر."];

const words: Record<string, Words> = {
  // Sign-in, access and the request itself
  unauthorized: signIn, forbidden: noAccess, not_found: gone,
  network_error: ["The request could not reach the staff service. Check your connection and retry.", "تعذر الوصول إلى خدمة الفريق. تحقق من الاتصال ثم أعد المحاولة."],
  internal_error: ["NexTap couldn't finish this. Try again in a moment, and if it keeps happening send NexTap the reference shown.", "تعذر على NexTap إتمام ذلك. أعد المحاولة بعد قليل، وإن تكرر فأرسل إلى NexTap المرجع الظاهر."],
  ...each("request_failed invalid_response", "The staff service sent an answer that could not be read. Retry, and tell NexTap support if it continues.", "أرسلت خدمة الفريق ردًا تعذرت قراءته. أعد المحاولة، وأبلغ دعم NexTap إن استمر ذلك."),
  cross_site_request: ["This request was blocked for safety. Reload the page and try again.", "تم حظر هذا الطلب للأمان. أعد تحميل الصفحة ثم حاول مرة أخرى."],
  local_owner_demo_unavailable: ["This sign-in works only on a local demo. Sign in the usual way.", "طريقة الدخول هذه تعمل في العرض المحلي فقط. سجّل الدخول بالطريقة المعتادة."],
  ...each("invalid_request invalid_input invalid_scope invalid_actor invalid_revision invalid_work_limit invalid_action_time", "Some of the details are not valid. Check them and try again.", "بعض البيانات غير صحيحة. راجعها ثم أعد المحاولة."),
  rate_limited: ["Too many requests in a short time. Wait a moment and try again.", "طلبات كثيرة في وقت قصير. انتظر قليلاً ثم أعد المحاولة."],
  staff_unavailable: ["The staff service is not available right now. Try again in a moment.", "خدمة الفريق غير متاحة الآن. أعد المحاولة بعد قليل."],
  ...each("revision_or_idempotency_key_required authorization_revision_required idempotency_key_required revision_required", "The page was not loaded fully. Refresh and try again.", "لم تُحمّل الصفحة بالكامل. حدّثها ثم أعد المحاولة."),
  idempotency_conflict: ["This was already sent with different details. Refresh and try again.", "أُرسل هذا من قبل بتفاصيل مختلفة. حدّث الصفحة ثم أعد المحاولة."],
  ...each("revision_conflict schedule_revision_conflict stale_revision rename_conflict business_state_conflict page_state_conflict branch_timezone_conflict stale_schedule_generation publication_activation_conflict order_stops_changed section_not_found_or_conflict section_create_conflict", "This changed since it was loaded. Refresh, check the latest version and try again.", "تغيّر هذا منذ تحميله. حدّث الصفحة وراجع أحدث نسخة ثم أعد المحاولة."),
  ...each("audit_write_failed analytics_write_failed", "The change couldn't be recorded, so it wasn't saved. Try again.", "تعذر تسجيل التغيير، فلم يُحفظ. أعد المحاولة."),
  // Staff access
  self_access_change_forbidden: ["You cannot remove your own administrator access. Ask another administrator.", "لا يمكنك إزالة صلاحية المسؤول عن حسابك. اطلب من مسؤول آخر."],
  last_administrator: ["At least one active administrator must remain. Make another person an administrator first.", "يجب الإبقاء على مسؤول نشط واحد على الأقل. عيّن مسؤولاً آخر أولاً."],
  staff_access_update_failed: ["Staff access could not be saved. Refresh the list and try again.", "تعذر حفظ صلاحية الموظف. حدّث القائمة ثم أعد المحاولة."],
  // Businesses, pages and addresses
  business_not_found: ["This business couldn't be found. Refresh the business list.", "تعذّر العثور على هذا النشاط. حدّث قائمة الأنشطة."],
  page_not_found: ["This page no longer exists or is outside your staff scope. Refresh and choose again.", "هذه الصفحة لم تعد موجودة أو خارج نطاقك. حدّث ثم اختر مرة أخرى."],
  ...each("page_scope_not_found branch_not_found parent_page_not_found section_not_found", "This part of the business is no longer there. Refresh and choose again.", "هذا الجزء من النشاط لم يعد موجودًا. حدّث ثم اختر مرة أخرى."),
  preview_not_found: ["There is no preview for this page yet. Save the page, then open the preview again.", "لا توجد معاينة لهذه الصفحة بعد. احفظ الصفحة ثم افتح المعاينة مرة أخرى."],
  page_not_published: ["This page isn't published yet. Publish it first.", "هذه الصفحة لم تُنشر بعد. انشرها أولاً."],
  page_refresh_open: ["A refresh is already open. Finish it or stop it first.", "يوجد تحديث مفتوح بالفعل. أنهِه أو أوقفه أولاً."],
  page_refresh_not_found: ["This refresh is no longer there. Reload the screen.", "هذا التحديث لم يعد موجودًا. أعد تحميل الشاشة."],
  page_refresh_state_conflict: ["The refresh moved on since this was loaded. Check again.", "تغيّرت حالة التحديث منذ تحميلها. حدّث الحالة."],
  contact_not_found: ["This page has no contact card to download.", "لا توجد بطاقة اتصال لتنزيلها لهذه الصفحة."],
  ...each("business_create_failed page_create_failed page_id_allocation_failed", "It couldn't be created. Try again.", "تعذر الإنشاء. أعد المحاولة."),
  main_page_exists: ["This business already has a main page. Refresh to see it.", "لهذا النشاط صفحة رئيسية بالفعل. حدّث لرؤيتها."],
  initial_profile_required: ["Enter the business name before creating the page.", "أدخل اسم النشاط قبل إنشاء الصفحة."],
  ...each("invalid_business invalid_business_name", "Check the business name and try again.", "راجع اسم النشاط ثم أعد المحاولة."),
  invalid_page: ["Check the page details and try again.", "راجع بيانات الصفحة ثم أعد المحاولة."],
  invalid_section: ["Check the section and try again.", "راجع القسم ثم أعد المحاولة."],
  invalid_slug: ["That page address isn't valid. Use lowercase letters, numbers and hyphens.", "عنوان الصفحة غير صالح. استخدم أحرفًا لاتينية صغيرة وأرقامًا وواصلات."],
  slug_reserved: ["That page address is taken or reserved. Choose another one.", "عنوان الصفحة مستخدم أو محجوز. اختر عنوانًا آخر."],
  slug_capability_required: ["Your role can't change page addresses. Ask a NexTap administrator.", "دورك لا يسمح بتغيير عناوين الصفحات. اطلب ذلك من مسؤول NexTap."],
  slug_request_conflict: ["This address request was already decided or changed. Refresh the list.", "تم البت في طلب العنوان أو تغيّر. حدّث القائمة."],
  slug_request_not_found: ["This address request is no longer there. Refresh the list.", "طلب العنوان لم يعد موجودًا. حدّث القائمة."],
  slug_request_failed: ["The address request couldn't be saved. Try again.", "تعذر حفظ طلب العنوان. أعد المحاولة."],
  invalid_slug_decision_reason: ["Enter a reason of up to 500 characters.", "أدخل سببًا لا يزيد على 500 حرف."],
  invalid_reason: ["Enter a reason for this change.", "أدخل سببًا لهذا التغيير."],
  invalid_timezone: ["Choose a valid time zone, like Africa/Cairo.", "اختر منطقة زمنية صحيحة، مثل Africa/Cairo."],
  availability_update_failed: ["The page's visibility couldn't be changed. Refresh and try again.", "تعذر تغيير ظهور الصفحة. حدّث ثم أعد المحاولة."],
  invalid_availability_reason: ["Enter a reason for the change.", "أدخل سببًا للتغيير."],
  page_archive_state_missing: ["This page can't be restored automatically. Ask a NexTap developer to check it.", "لا يمكن استعادة هذه الصفحة تلقائيًا. اطلب من مطوّر NexTap فحصها."],
  main_page_archive_requires_business_archive: ["To archive the main page, archive the whole business.", "لأرشفة الصفحة الرئيسية، أرشف النشاط كله."],
  // Plan, design, brand and colours
  invalid_plan_tier: ["Choose a tier from 1 to 3.", "اختر باقة من 1 إلى 3."],
  ...each("plan_tier_update_failed plan_tier_audit_failed", "The plan couldn't be changed. Refresh and try again.", "تعذر تغيير الخطة. حدّث ثم أعد المحاولة."),
  ...each("feature_not_entitled catalog_not_entitled cart_not_entitled", "The business's plan doesn't include this. Change the plan first.", "خطة النشاط لا تشمل هذا. غيّر الخطة أولاً."),
  entitlement_update_failed: ["Leads access couldn't be changed. Try again.", "تعذر تغيير صلاحية العملاء المحتملين. أعد المحاولة."],
  unknown_template: ["That page design isn't available. Choose another one.", "تصميم الصفحة هذا غير متاح. اختر غيره."],
  invalid_site_template: ["That page design isn't available. Choose another one.", "تصميم الصفحة هذا غير متاح. اختر غيره."],
  template_already_chosen: ["The page design is already set. Refresh to see it.", "تصميم الصفحة محدد بالفعل. حدّث لرؤيته."],
  ...each("site_template_write_failed site_template_audit_failed", "The page design couldn't be saved. Try again.", "تعذر حفظ تصميم الصفحة. أعد المحاولة."),
  invalid_business_type_preset: ["Choose a business type from the list.", "اختر نوع النشاط من القائمة."],
  ...each("page_preset_assignment_failed page_preset_audit_failed", "The page template couldn't be applied. Try again.", "تعذر تطبيق قالب الصفحة. أعد المحاولة."),
  ...each("brand_settings_init_failed brand_settings_write_failed brand_audit_write_failed", "The brand settings couldn't be saved. Try again.", "تعذر حفظ إعدادات العلامة. أعد المحاولة."),
  ...each("invalid_brand_asset brand_asset_not_found", "Choose a logo or cover photo that belongs to this business.", "اختر شعارًا أو صورة غلاف تخص هذا النشاط."),
  invalid_brand_palette: ["Choose a colour palette from the list.", "اختر لوحة ألوان من القائمة."],
  palette_not_found: ["This colour palette is no longer there. Refresh the list.", "لوحة الألوان لم تعد موجودة. حدّث القائمة."],
  palette_not_available: ["That palette isn't available anymore. Choose another one.", "لوحة الألوان هذه لم تعد متاحة. اختر غيرها."],
  palette_already_chosen: ["The colours are already set. Refresh to see them.", "الألوان محددة بالفعل. حدّث لرؤيتها."],
  ...each("palette_write_failed palette_assignment_failed palette_audit_failed", "The colours couldn't be saved. Try again.", "تعذر حفظ الألوان. أعد المحاولة."),
  palette_contrast_failed: ["Some text would be hard to read in these colours. Use the colours the palette creator suggests.", "بعض النصوص ستكون صعبة القراءة بهذه الألوان. استخدم الألوان التي يقترحها منشئ اللوحة."],
  invalid_palette_color: ["Enter each colour as #RRGGBB.", "أدخل كل لون بالصيغة #RRGGBB."],
  invalid_palette_name: ["Enter a name for the palette.", "أدخل اسمًا للوحة الألوان."],
  default_palette_cannot_be_archived: ["The default palette can't be archived.", "لا يمكن أرشفة لوحة الألوان الافتراضية."],
  default_palette_missing: ["The default palette is missing. Ask a NexTap developer to check the setup.", "لوحة الألوان الافتراضية مفقودة. اطلب من مطوّر NexTap فحص الإعداد."],
  invalid_qr_style: ["Choose a QR style from the options shown.", "اختر شكل رمز QR من الخيارات الظاهرة."],
  // Catalog and publishing
  catalog_product_limit: [`A catalog can have up to ${CATALOG_PRODUCT_LIMIT} products.`, `يمكن أن يحتوي الكتالوج على ${CATALOG_PRODUCT_LIMIT} منتج كحد أقصى.`],
  plan_item_limit: [`This business's plan holds up to ${t2.maxItems} menu items. Tier 3 allows more.`, `خطة هذا النشاط تتسع لـ${t2.maxItems} صنفًا على الأكثر. الباقة 3 تسمح بأكثر.`],
  plan_choice_limit: [`This business's plan allows up to ${t2.maxItemChoices} groups of choices on one item. Tier 3 allows more.`, `خطة هذا النشاط تسمح بـ${t2.maxItemChoices} مجموعات اختيارات على الأكثر للصنف الواحد. الباقة 3 تسمح بأكثر.`],
  plan_answer_limit: [`This business's plan allows up to ${t2.maxChoiceAnswers} choices in one group. Tier 3 allows more.`, `خطة هذا النشاط تسمح بـ${t2.maxChoiceAnswers} اختيارًا على الأكثر في المجموعة الواحدة. الباقة 3 تسمح بأكثر.`],
  catalog_snapshot_too_large: ["The catalog is too large. Remove some items or shorten their texts.", "الكتالوج أكبر من اللازم. احذف بعض العناصر أو اختصر نصوصها."],
  ...each("catalog_id_taken catalog_option_group_conflict catalog_custom_field_conflict", "That catalog code is already in use. Refresh and try again.", "رمز الكتالوج هذا مستخدم. حدّث ثم أعد المحاولة."),
  ...each("catalog_product_not_found catalog_option_group_not_found catalog_source_missing catalog_source_not_found", "That catalog item is no longer there. Refresh and choose again.", "عنصر الكتالوج لم يعد موجودًا. حدّث ثم اختر مرة أخرى."),
  linked_catalog_is_read_only: ["This branch shows the main page's catalog. Edit it on the main page.", "هذا الفرع يعرض كتالوج الصفحة الرئيسية. عدّله من الصفحة الرئيسية."],
  branch_catalog_requires_branch: ["Only a branch page can use another page's catalog. Choose a branch.", "صفحة الفرع فقط يمكنها استخدام كتالوج صفحة أخرى. اختر فرعًا."],
  catalog_link_chain_not_allowed: ["That page already uses another page's catalog. Choose the main page instead.", "هذه الصفحة تستخدم كتالوج صفحة أخرى. اختر الصفحة الرئيسية بدلًا منها."],
  ...each("invalid_catalog_product invalid_catalog_record invalid_catalog_source invalid_catalog_snapshot invalid_catalog_details", "Check the product details and try again.", "راجع بيانات المنتج ثم أعد المحاولة."),
  invalid_catalog_price: ["Enter a valid price.", "أدخل سعرًا صحيحًا."],
  invalid_catalog_description: ["The description must be 2000 characters or fewer.", "يجب ألا يزيد الوصف على 2000 حرف."],
  invalid_catalog_category: ["Check the categories. A category may have been removed.", "راجع الفئات. ربما تمت إزالة إحدى الفئات."],
  invalid_catalog_media: ["A product photo couldn't be used. Choose the photo again.", "تعذر استخدام صورة منتج. اختر الصورة مرة أخرى."],
  invalid_catalog_status_labels: ["Check the status labels.", "راجع تسميات الحالة."],
  invalid_catalog_localized_text: ["Enter the name in the page language.", "أدخل الاسم بلغة الصفحة."],
  invalid_menu_times: ["Check the menu times. Each one needs a name in the page language and its hours.", "راجع أوقات القائمة. كل وقت يحتاج إلى اسم بلغة الصفحة وساعاته."],
  menu_time_in_use: ["Some sections or items are served only at a menu time that was removed. Give them another time or make them all day, then save again.", "هناك أقسام أو أصناف تُقدَّم فقط في وقت محذوف من أوقات القائمة. حدّد لها وقتًا آخر أو اجعلها طوال اليوم، ثم احفظ مرة أخرى."],
  ...each("invalid_catalog_options invalid_catalog_option_group invalid_catalog_custom_field invalid_catalog_custom_fields", "Check the product choices. Each one needs a name in the page language.", "راجع خيارات المنتج. كل خيار يحتاج اسمًا بلغة الصفحة."),
  ...each("invalid_catalog_rollback_target catalog_rollback_artifact_missing catalog_rollback_artifact_invalid", "That earlier version can't be restored. Choose another version.", "لا يمكن استعادة هذه النسخة السابقة. اختر نسخة أخرى."),
  ...each("catalog_artifact_write_failed catalog_artifact_integrity_failed catalog_snapshot_scope_mismatch", "The catalog file couldn't be saved. Publish again, and tell a NexTap developer if it repeats.", "تعذر حفظ ملف الكتالوج. أعد النشر، وأبلغ مطوّر NexTap إن تكرر ذلك."),
  ...each("catalog_reference_artifact_invalid catalog_reference_integrity_failed catalog_reference_reconcile_update_failed", "The catalog link couldn't be repaired yet. Publish the page again.", "تعذر إصلاح ربط الكتالوج بعد. انشر الصفحة مرة أخرى."),
  catalog_reference_write_raced: ["The catalog changed while it was being repaired. It will be tried again.", "تغيّر الكتالوج أثناء إصلاحه. ستُعاد المحاولة."],
  storage_failure: ["The file store didn't answer. It will be tried again.", "لم يستجب مخزن الملفات. ستُعاد المحاولة."],
  published_catalog_snapshot_missing: ["The published catalog file is missing. Publish the page again.", "ملف الكتالوج المنشور مفقود. انشر الصفحة مرة أخرى."],
  publication_failed: ["The page couldn't be published. Check the page and publish again.", "تعذر نشر الصفحة. راجعها ثم انشرها مرة أخرى."],
  invalid_publication_request: ["The publish request wasn't complete. Refresh the page and publish again.", "طلب النشر غير مكتمل. حدّث الصفحة ثم انشر مرة أخرى."],
  publication_artifact_integrity_failed: ["The published file didn't pass its check. Publish again, and tell a NexTap developer if it repeats.", "لم يجتز الملف المنشور الفحص. انشر مرة أخرى، وأبلغ مطوّر NexTap إن تكرر ذلك."],
  ...each("publication_catalog_media_missing publication_media_reference_missing publication_media_source_invalid publication_media_source_missing", "A photo used on this page is missing. Choose it again, save, then publish.", "إحدى صور الصفحة مفقودة. اخترها مرة أخرى واحفظ ثم انشر."),
  ...each("invalid_profile_view profile_view_invalid profile_view_missing", "The page's saved details are incomplete. Save the page again, then publish.", "بيانات الصفحة المحفوظة غير مكتملة. احفظ الصفحة مرة أخرى ثم انشر."),
  ...each("invalid_profile_action invalid_profile_branch_link invalid_profile_contacts invalid_profile_cta invalid_profile_currency invalid_profile_gallery invalid_profile_labels invalid_profile_rating invalid_profile_review_note invalid_profile_social_handle invalid_profile_translation invalid_visitor_messages", "Something on the page isn't filled in correctly. Check its buttons, links and texts, then save.", "في الصفحة بيانات غير صحيحة. راجع الأزرار والروابط والنصوص ثم احفظ."),
  // Orders and payment
  invalid_order_modes: ["Check the order types and try again.", "راجع أنواع الطلبات ثم أعد المحاولة."],
  order_modes_unavailable: ["Order types aren't available for this page. Check its plan.", "أنواع الطلبات غير متاحة لهذه الصفحة. راجع خطتها."],
  invalid_order_remote: ["Check the delivery and pickup settings and try again.", "راجع إعدادات التوصيل والاستلام ثم أعد المحاولة."],
  invalid_order_times: ["Check the order times and try again.", "راجع مواعيد الطلبات ثم أعد المحاولة."],
  invalid_order_deals: ["Check the order deals and try again.", "راجع عروض الطلبات ثم أعد المحاولة."],
  invalid_vodafone_cash_number: ["Enter a valid Vodafone Cash number.", "أدخل رقم فودافون كاش صحيحًا."],
  vodafone_cash_option_missing: ["This page has no Vodafone Cash payment choice yet. Add it to the page first.", "لا يوجد خيار الدفع بفودافون كاش في هذه الصفحة بعد. أضفه للصفحة أولاً."],
  // Schedules
  schedule_not_found: ["This schedule is no longer there. Refresh the list.", "هذا الجدول لم يعد موجودًا. حدّث القائمة."],
  schedule_overlap: ["This overlaps another schedule. Choose different times.", "هذا يتداخل مع جدول آخر. اختر أوقاتًا مختلفة."],
  schedule_already_ended: ["Its end time has already passed. Choose a later end.", "وقت انتهائه مرّ بالفعل. اختر وقت انتهاء لاحقًا."],
  ...each("invalid_schedule_interval invalid_schedule_time invalid_all_day_schedule", "Check the start and end of the schedule.", "راجع بداية الجدول ونهايته."),
  schedule_dates_required: ["Choose a start and an end date.", "اختر تاريخ البداية والنهاية."],
  invalid_schedule_kind: ["Choose a schedule type from the list.", "اختر نوع الجدول من القائمة."],
  invalid_availability_override: ["Choose whether the business is open or closed for these times.", "حدد هل النشاط مفتوح أم مغلق في هذه الأوقات."],
  invalid_local_schedule_time: ["That time doesn't exist because the clocks move that day. Choose another time.", "هذا الوقت غير موجود لأن الساعة تتغير في ذلك اليوم. اختر وقتًا آخر."],
  timezone_offset_required: ["That time happens twice because the clocks move that day. Choose which one.", "هذا الوقت يتكرر لأن الساعة تتغير في ذلك اليوم. حدد أيهما تقصد."],
  invalid_weekly_hours: ["Check the opening hours: each day needs a start before its end, with no overlaps.", "راجع مواعيد العمل: يجب أن يبدأ كل يوم قبل نهايته دون تداخل."],
  ...each("invalid_offer invalid_offer_products", "Check the offer: choose products and a discount.", "راجع العرض: اختر المنتجات والخصم."),
  ...each("invalid_offer_choices", "This offer would ask guests for more than 8 required choices. Take some items out, or make a choice optional.", "سيطلب هذا العرض من العميل أكثر من 8 اختيارات إلزامية. أزل بعض الأصناف أو اجعل أحد الاختيارات اختياريًا."),
  announcement_text_required: ["Write the announcement text.", "اكتب نص الإعلان."],
  announcement_too_long: ["The announcement is too long. Shorten it.", "نص الإعلان طويل. اختصره."],
  ...each("invalid_analytics_range invalid_utc_day invalid_lead_date_range", "Choose a valid date range: the start must not be after the end.", "اختر فترة صحيحة: يجب ألا تكون البداية بعد النهاية."),
  // Cards
  card_not_found: ["This card was not found for this business. Refresh the list.", "لم يتم العثور على هذه البطاقة لهذا النشاط. حدّث القائمة."],
  card_assignment_ineligible: ["This card can't be assigned to that page. Choose another card or page.", "لا يمكن ربط هذه البطاقة بهذه الصفحة. اختر بطاقة أو صفحة أخرى."],
  card_state_ineligible: ["A retired card can't be changed. Choose another card.", "لا يمكن تغيير بطاقة مستبعدة. اختر بطاقة أخرى."],
  card_state_conflict: ["The card is already in that state. Refresh the list.", "البطاقة على هذه الحالة بالفعل. حدّث القائمة."],
  card_replacement_ineligible: ["Only an active card that is linked to a page can be replaced.", "يمكن استبدال بطاقة نشطة ومرتبطة بصفحة فقط."],
  replacement_card_ineligible: ["Choose an unused, inactive card as the replacement.", "اختر بطاقة غير مستخدمة وغير نشطة بديلًا."],
  replacement_card_invalid: ["Choose a different card as the replacement.", "اختر بطاقة مختلفة بديلًا."],
  card_unavailable: ["This card isn't available. Choose another one.", "هذه البطاقة غير متاحة. اختر غيرها."],
  invalid_card_reason: ["Enter a reason of 1 to 500 characters.", "أدخل سببًا من 1 إلى 500 حرف."],
  export_failed: ["The file couldn't be downloaded. Try again.", "تعذر تنزيل الملف. أعد المحاولة."],
  // Photos
  media_not_found: ["This photo is no longer there. Refresh the list.", "هذه الصورة لم تعد موجودة. حدّث القائمة."],
  media_still_referenced: ["This photo is still used on a page. Remove it there first.", "هذه الصورة ما زالت مستخدمة في صفحة. احذفها من هناك أولًا."],
  image_count_limit_exceeded: ["The business has reached its photo limit for its plan. Delete a photo or change the plan.", "وصل النشاط إلى حد الصور في خطته. احذف صورة أو غيّر الخطة."],
  image_dimensions_exceed_policy: ["The photo is too large. Use a smaller one.", "أبعاد الصورة كبيرة جدًا. استخدم صورة أصغر."],
  image_plan_unconfigured: ["The photo limits aren't set up for this business. Ask a NexTap developer.", "حدود الصور غير مُعدة لهذا النشاط. اطلب من مطوّر NexTap."],
  ...each("unsupported_or_mismatched_media_type unsupported_image_type media_type_required invalid_avif_image invalid_jpeg_image invalid_webp_image media_dimensions_mismatch media_metadata_invalid invalid_media_size", "This file can't be used. Choose a JPEG, PNG or WebP photo.", "لا يمكن استخدام هذا الملف. اختر صورة JPEG أو PNG أو WebP."),
  ...each("media_upload_failed media_metadata_write_failed media_reference_write_failed media_rendition_link_failed media_share_link_failed media_object_integrity_failed", "The photo couldn't be saved. Check your connection and upload it again.", "تعذر حفظ الصورة. تحقق من الاتصال ثم ارفعها مرة أخرى."),
  ...each("invalid_media_reference media_reference_invalid", "That photo can't be used here. Choose it again.", "لا يمكن استخدام هذه الصورة هنا. اخترها مرة أخرى."),
  media_scope_mismatch: ["That photo belongs to another page or business. Choose one from this page.", "هذه الصورة تخص صفحة أو نشاطًا آخر. اختر صورة من هذه الصفحة."],
  ...each("unsupported_media_slot unexpected_media_companion unexpected_media_share invalid_image_validation_limits", "The upload wasn't complete. Choose the photo again.", "لم يكتمل الرفع. اختر الصورة مرة أخرى."),
  // Wi-Fi leads and invitations
  wifi_leads_not_entitled: ["This page's plan does not include Wi-Fi leads.", "باقة هذه الصفحة لا تشمل بيانات زوار الواي فاي."],
  wifi_leads_unavailable: ["Wi-Fi leads aren't set up for this page.", "بيانات زوار الواي فاي غير مُعدة لهذه الصفحة."],
  wifi_form_update_failed: ["The Wi-Fi form couldn't be saved. Try again.", "تعذر حفظ نموذج الواي فاي. أعد المحاولة."],
  ...each("invalid_wifi_fields invalid_lead invalid_lead_fields", "Check the form details and try again.", "راجع بيانات النموذج ثم أعد المحاولة."),
  ...each("lead_delete_failed lead_expiry_failed lead_submit_failed lead_audit_failed", "The leads couldn't be updated. Refresh the list and try again.", "تعذر تحديث بيانات العملاء المحتملين. حدّث القائمة ثم أعد المحاولة."),
  lead_export_failed: ["The lead file couldn't be downloaded. Try again.", "تعذر تنزيل ملف العملاء المحتملين. أعد المحاولة."],
  invalid_email: ["Enter a valid email address.", "أدخل بريداً إلكترونياً صحيحاً."],
  invitation_invalid: ["This invitation is no longer valid. Send a new one.", "هذه الدعوة لم تعد صالحة. أرسل دعوة جديدة."],
  invitation_delivery_unavailable: ["Invitation email is not set up in this environment yet.", "إرسال الدعوات غير مُعد في هذه البيئة بعد."],
  delivery_unavailable: ["The invitation was made, but the email couldn't be sent. Resend it later.", "أُنشئت الدعوة لكن تعذر إرسال البريد. أعد إرسالها لاحقًا."],
  delivery_not_found: ["This invitation email is no longer there. Refresh the list.", "رسالة هذه الدعوة لم تعد موجودة. حدّث القائمة."],
  invitation_failed: ["The invitation couldn't be completed. Refresh the list and try again.", "تعذر إتمام الدعوة. حدّث القائمة ثم أعد المحاولة."],
  recovery_invalid: ["This account recovery isn't valid anymore. Start it again.", "طلب استعادة الحساب لم يعد صالحًا. ابدأه من جديد."],
  membership_invalid: ["This owner's access is no longer there. Refresh the list.", "صلاحية هذا المالك لم تعد موجودة. حدّث القائمة."],
  invalid_operation: ["That action isn't available here. Refresh and try again.", "هذا الإجراء غير متاح هنا. حدّث ثم أعد المحاولة."],
};

/** The staff app sets `<html lang>` from its locale toggle, so callers outside a hook still get the right language. */
const documentLocale = (): Locale => globalThis.document?.documentElement?.lang === "ar" ? "ar" : "en";
const at = (pair: Words, locale: Locale) => pair[locale === "ar" ? 1 : 0];

/** The words for a code, or undefined when this list does not know it. */
export const staffErrorWords = (code: string, locale: Locale = documentLocale()) => Object.hasOwn(words, code) ? at(words[code]!, locale) : undefined;

/** A code stored as data (a repair record, a job): its words, or the general sentence with the code kept for support. */
export const storedCodeText = (code: string, locale: Locale = documentLocale()) => staffErrorWords(code, locale) ?? `${at(general, locale)} (\u2068${code}\u2069)`;

/** A sentence the server or adapter wrote; bare codes and "failed (500)" are not one. */
const sentence = (message: string, code: string) => message !== code && !/^[a-z0-9_.:-]*$/.test(message) && !/\(\d{3}\)/.test(message) ? message : undefined;

/** Any thrown value as words for the screen; `code` stays on the result for callers that branch on it. */
export function failed(error: unknown, locale: Locale = documentLocale()): StaffFailure {
  if (!(error instanceof ApiRequestError)) return { code: "network_error", message: at(words.network_error!, locale) };
  const { code, status, requestId } = error;
  const status_ = statusWords[status];
  const known = staffErrorWords(code, locale) ?? (status_ && at(status_, locale)) ?? sentence(error.message, code);
  const base = { code, ...(requestId ? { requestId } : {}) };
  if (known && code !== "internal_error") return { ...base, message: known };
  const summary = known ?? at(general, locale);
  const support = code === "internal_error" ? requestId ?? code : [code, requestId].filter(Boolean).join(" · ");
  return { ...base, summary, support, message: `${summary} (\u2068${support}\u2069)` };
}
