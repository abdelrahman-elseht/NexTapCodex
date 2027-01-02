/* global CSSStyleSheet, MutationObserver, cancelAnimationFrame, document, innerHeight, matchMedia, navigator, removeEventListener, requestAnimationFrame, setTimeout */
/* Help on the waiter scan page (docs/specs/HELP_AND_LESSONS_SPEC.md slice 9). waiter.js fetches this file only when the
   waiter taps Help, so the page without it, and every guest page, carry none of it.
   1. The tour comes first: it dims the page and lights one control at a time, only what is on screen in this state, with
      one short sentence each (`parts`). A copy of the owner app's page tour (apps/owner/help/tour/) in plain JavaScript:
      it presses, scans, opens and sends nothing, and when the page changes under it (an order read, a window opened or
      closed) it ends and the page stays as it is. Opened in a window (the scan, the code for the cashier), it explains
      that window and is drawn inside it.
   2. "Read the steps instead" opens the written steps (`topics`), in their own window. A browser without constructed
      stylesheets gets these at once.
   Button names are the page's own words (passed in by waiter.js or read from the page), so Help cannot name a button that
   is not there. Its look is a constructed stylesheet, which the page's hash-only style-src does not need to allow. */
(() => {
  const ar = document.documentElement.lang === 'ar';
  const t = ar
    ? { help: 'مساعدة', step: 'خطوة {n} من {all}', back: 'اللي قبلها', next: 'اللي بعدها', all: 'كل المواضيع', phone: 'ده موبايل إيه؟', mine: 'الموبايل ده' }
    : { help: 'Help', step: 'Step {n} of {all}', back: 'Back', next: 'Next step', all: 'All topics', phone: 'Which phone is this?', mine: 'this phone' };

  const ua = navigator.userAgent;
  const mine = /SamsungBrowser/.test(ua) ? 'samsung'
    : /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1) ? 'iphone'
      : /Android/.test(ua) ? 'android' : '';

  // Each step: [what to do, a second line, what can go wrong]. b: the page's button and list names.
  const topics = (b) => {
    // every phone ends the same way
    const again = ar
      ? [`ارجع للصفحة دي، حمّلها تاني، ودوس «${b.scan}».`, '', `لسه مش شغالة؟ دوس «${b.scan}»، وبعدين «${b.photo}».`]
      : [`Come back to this page, reload it, and tap ${b.scan}.`, '', `Still not working? Tap ${b.scan}, then ${b.photo}.`];
    const camera = (id, name, ...steps) => ({ id, name, steps: [...steps, again] });
    if (ar) return [
      { title: 'امسح كود الطلب', steps: [
        ['اطلب من العميل يوريك كود الطلب على موبايله.'],
        [`دوس «${b.scan}»، ووجّه الكاميرا على الكود.`, 'لو الموبايل سأل عن الكاميرا، دوس سماح.'],
        [`استنى «${b.added}»`, `الشاشة بتتقفل لوحدها والطلب بيتفتح فوق، تحت «${b.openList}».`, 'الكود اللي عدّى عليه أكتر من 3 ساعات، أو فيه أصناف مش في المنيو، مش بيتضاف.'],
        [`الكاميرا مش بتقرا؟ دوس «${b.photo}».`, `أو الصق نص الكود ودوس «${b.add}».`],
      ] },
      { title: 'اقرا الطلب', steps: [
        ['الطلب المفتوح فيه رقم الطاولة واسم العميل، ومن كام دقيقة اتطلب.', 'ورقمه، لو كتبه.'],
        ['كل سطر: العدد × الصنف، وتحته الاختيارات. وملاحظة العميل تحت الأصناف.'],
        ['كل طلب تاني سطر واحد.', 'دوس عليه يتفتح، واللي كان مفتوح يتقفل.'],
        [`عايز الأسعار والإجمالي؟ دوس «${b.show}»، وبعدين «${b.bill}».`, `«${b.total}» فيه العروض والخدمة والضريبة.`, 'لو الأسعار اتغيرت النهارده، حمّل الصفحة تاني.'],
        ['الكلام الأحمر تحذير: صنف خلص أو مش في المنيو.', 'الصنف ده مش داخل في الإجمالي. راجع العميل.'],
      ] },
      { title: 'سلّم الطلب للكاشير', steps: [
        ['المسح مش بيبعت الطلب. انت اللي بتسلّمه للكاشير.'],
        [`اقرا السطر اللي فوق «${b.show}».`, `«${b.got}» يعني الطلب وصل لوحده.`, `«${b.notKnown}» مش معناها إنه ما اتبعتش.`],
        [`دوس «${b.show}» على الطلب.`, 'الكاشير يمسح الكود من شاشتك.'],
        [`أو دوس «${b.whatsapp}»، وبعدين دوس إرسال في واتساب.`, `أول مرة، اكتب رقم الكاشير ودوس «${b.save}». تغيّره من «${b.change}» تحت الطلبات.`],
      ] },
      { title: 'علّم إن الطلب خلص', steps: [
        [`دوس «${b.show}» على الطلب، وبعدين «${b.done}».`, `هينزل تحت، في «${b.doneList}».`],
        [`دوست بالغلط؟ افتح «${b.doneList}» ودوس «${b.reopen}».`],
        [`طلب غلط أو متكرر؟ دوس «${b.show}»، وبعدين «${b.remove}».`, 'بيتشال من الموبايل ده بس، ومفيش منه نسخة تانية.'],
        ['القايمة دي على الموبايل ده بس.', 'محدش تاني بيعرف إنك علّمته. الطلبات اللي خلصت بتختفي تاني يوم.'],
      ] },
      { title: 'الكاميرا مش بتفتح', phones: [
        camera('iphone', 'آيفون (Safari)',
          ['افتح «الإعدادات» في الآيفون، وبعدين «التطبيقات»، وبعدين Safari.', 'في آيفون أقدم، Safari موجود في أول صفحة الإعدادات.', 'بتستخدم كروم؟ افتح Chrome من نفس المكان، وشغّل «الكاميرا».'],
          ['دوس «الكاميرا» واختار «السماح».']),
        camera('android', 'أندرويد (Chrome)',
          ['دوس على العلامة اللي في أول شريط العنوان.', 'شكلها قفل أو شرطتين صغيرين.'],
          ['دوس «الأذونات»، وبعدين «الكاميرا»، واسمح بيها.', 'مش لاقيها؟ افتح قايمة كروم (⋮)، وبعدين الإعدادات، وإعدادات المواقع، والكاميرا.', 'لسه مقفولة؟ من إعدادات الموبايل: التطبيقات، Chrome، الأذونات، واسمح بالكاميرا.']),
        camera('samsung', 'سامسونج (Samsung Internet)',
          ['افتح قايمة ≡، وبعدين «الإعدادات».'],
          ['دوس «المواقع والتنزيلات»، وبعدين «أذونات المواقع»، وبعدين «الكاميرا».', 'اسمح للموقع ده.', 'لسه مقفولة؟ من إعدادات الموبايل: التطبيقات، Samsung Internet، الأذونات، واسمح بالكاميرا.']),
      ] },
    ];
    return [
      { title: 'Scan an order code', steps: [
        ['Ask the guest to show the order code on their phone.'],
        [`Tap ${b.scan}, then point the camera at the code.`, 'If the phone asks for the camera, tap Allow.'],
        [`Wait for “${b.added}”`, `The window closes by itself and the order opens at the top, under ${b.openList}.`, 'A code over 3 hours old, or with items not on the menu, is not added.'],
        [`Camera not reading it? Tap ${b.photo}.`, `Or paste the code's text and tap ${b.add}.`],
      ] },
      { title: 'Read the order', steps: [
        ["The open order shows the table, the guest's name and how long ago they ordered.", 'And their number, if they gave one.'],
        ["Each line is how many × the item, with its choices under it. The guest's note is under the items."],
        ['Every other order is one line.', 'Tap one to open it. The one that was open closes.'],
        [`For prices and the total, tap ${b.show}, then ${b.bill}.`, `${b.total} includes offers, service and tax.`, 'If prices changed today, reload the page.'],
        ['Red text is a warning: an item is sold out or not on the menu.', 'That item is not in the total. Check with the guest.'],
      ] },
      { title: 'Hand it to the cashier', steps: [
        ['Scanning does not send the order. You hand it to the cashier.'],
        [`Read the line above ${b.show}.`, `“${b.got}” means the order arrived by itself.`, `“${b.notKnown}” does not mean it was not sent.`],
        [`Tap ${b.show} on the order.`, 'The cashier scans the code from your screen.'],
        [`Or tap ${b.whatsapp}, then press send in WhatsApp.`, `The first time, type the cashier's number and tap ${b.save}. To change it, tap ${b.change} under the orders.`],
      ] },
      { title: 'Mark it done', steps: [
        [`Tap ${b.show} on the order, then ${b.done}.`, `It moves down, under ${b.doneList}.`],
        [`Tapped it by mistake? Open ${b.doneList} and tap ${b.reopen}.`],
        [`A wrong or repeated order? Tap ${b.show}, then ${b.remove}.`, 'It leaves this phone only, and there is no other copy.'],
        ['This list is on this phone only.', 'Nobody else sees that you marked it. Done orders are gone the next day.'],
      ] },
      { title: 'The camera does not open', phones: [
        camera('iphone', 'iPhone (Safari)',
          ["Open the iPhone's Settings, then Apps, then Safari.", 'On an older iPhone, Safari is on the first Settings screen.', 'Using Chrome? Open Chrome in the same place and turn on Camera.'],
          ['Tap Camera and choose Allow.']),
        camera('android', 'Android (Chrome)',
          ['Tap the icon at the start of the address bar.', 'It looks like a lock or two small sliders.'],
          ['Tap Permissions, then Camera, and allow it.', 'Not there? Open the Chrome ⋮ menu, then Settings, Site settings, Camera.', "Still blocked? In the phone's Settings: Apps, Chrome, Permissions, allow Camera."]),
        camera('samsung', 'Samsung (Samsung Internet)',
          ['Open the ≡ menu, then Settings.'],
          ['Tap Sites and downloads, then Site permissions, then Camera.', 'Allow this site.', "Still blocked? In the phone's Settings: Apps, Samsung Internet, Permissions, allow Camera."]),
      ] },
    ];
  };

  // ---- the tour's parts: [name, what is lit now (or nothing), the sentence: what it does and when to press it] ----
  // At most 12 words each. b: the page's button and list names.
  const find = (selector) => [...document.querySelectorAll(selector)].find((el) => el.getClientRects().length) || null;
  const says = (selector, line) => { const el = find(selector); return el && el.textContent.trim() === line ? el : null; };
  // the open order's line above its button: whether the cashier has it
  const arrival = (line) => { const el = find('.wp-go')?.previousElementSibling; return el && el.textContent.trim() === line ? el : null; };
  const label = (selector) => { const el = document.querySelector(selector)?.closest('label'); return el && el.getClientRects().length ? el : null; };
  // a list taller than half the screen: its first line, so the sentence has room beside it
  const list1 = (selector) => { const el = find(selector); return el && el.offsetHeight > innerHeight / 2 ? el.firstElementChild : el; };
  const warn = (selector, b) => [b.check, () => find(selector), ar ? 'الأحمر يعني مشكلة في صنف. اسأل العميل قبل تقديم الطلب.' : 'Red means a problem with an item. Ask the guest before serving.'];
  const pageParts = (b) => [
    [ar ? 'لا يوجد إنترنت' : 'No internet', () => find('[data-offline-banner]'), ar ? 'لا يوجد إنترنت الآن. يمكنك قراءة قائمتك وإضافة الطلبات.' : 'No internet now. You can still read your list and add orders.'],
    [ar ? 'لم يُضف الطلب' : 'Order not added', () => { const el = find('[data-w-status]'); return el && el.textContent && ![b.added, b.already, b.removed, b.movedDone, b.reopened, b.noHelp].includes(el.textContent) ? el : null; },
      ar ? 'لم يُضف الطلب إلى قائمتك. اقرأ السبب في هذا السطر.' : 'The order was not added. Read this line to see why.'],
    [ar ? 'طلباتك' : 'Your orders', () => find('.wp-empty'), ar ? 'لا توجد طلبات مفتوحة الآن. كل طلب تمسحه يظهر هنا.' : 'No open orders now. Each order you scan opens here.'],
    [ar ? 'الطلب' : 'The order', () => list1('.wp-items'), ar ? 'ما طلبه العميل. تجد اختياراته تحت كل صنف.' : 'What the guest ordered. Their choices are under each item.'],
    [ar ? 'الملاحظة' : 'The note', () => find('.wp-open .wp-note'), ar ? 'اقرأ هذه الملاحظة قبل تسليم الطلب إلى الكاشير.' : 'Read this note before you hand the order to the cashier.'],
    warn('.wp-open .wp-miss', b),
    [ar ? 'لدى الكاشير' : 'With the cashier', () => arrival(b.got), ar ? 'الطلب لدى الكاشير الآن. لا تحتاج إلى إرساله مرة أخرى.' : 'The cashier has this order. You do not need to send it.'],
    [ar ? 'هل وصل الطلب؟' : 'Did it arrive?', () => arrival(b.notKnown), ar ? 'لا نعرف هل وصل الطلب إلى الكاشير. اسأل الكاشير أولًا.' : 'We cannot tell if the cashier has it. Ask them first.'],
    [b.show, () => (arrival(b.got) ? null : find('.wp-go')), ar ? 'لم يصل الطلب إلى الكاشير؟ اضغط هنا ليظهر كود يمسحه.' : 'Cashier does not have it? Press for a code they scan.'],
    [b.show, () => (arrival(b.got) ? find('.wp-go') : null), ar ? 'تريد الفاتورة، أو انتهى الطلب؟ اضغط هنا ثم اختر.' : 'Need the bill, or finished with this order? Press here.'],
    [ar ? 'طلب آخر' : 'Another order', () => find('.wp-row:not(.wp-done) .wp-line'), ar ? 'تخدم طاولة أخرى؟ اضغط على سطرها لفتح طلبها.' : 'Serving another table? Press its line to open that order.'],
    [b.doneName, () => find('.wp-toggle[aria-expanded="false"]'), ar ? 'تبحث عن طلب انتهى؟ اضغط هنا لترى الطلبات المنتهية.' : 'Looking for a finished order? Press here to see them all.'],
    [ar ? 'طلب منتهٍ' : 'A finished order', () => find('.wp-done .wp-line'), ar ? 'تريد فاتورة طلب انتهى؟ اضغط على سطره.' : "Need a finished order's bill? Press its line."],
    [b.reopen, () => find('.wp-reopen'), ar ? 'أنهيت الطلب بالخطأ؟ اضغط «إعادة فتح» ليعود إلى قائمتك.' : 'Marked done by mistake? Press Reopen to bring it back.'],
    [b.change, () => find('[data-w="cashier"]'), ar ? 'رقم جديد للكاشير؟ اضغط هنا لحفظه من أجل واتساب.' : 'New cashier number? Press here to save it for WhatsApp.'],
    [b.scan, () => find('[data-w="scan"]'), ar ? 'أظهر لك العميل كود الطلب؟ اضغط هنا وامسحه بالكاميرا.' : 'Guest shows an order code? Press here and scan it.'],
    [ar ? 'اعرض لي هذه الصفحة' : 'Show me this page', () => find('.brand [data-w="help"]'), ar ? 'اضغط هنا في أي وقت لمشاهدة شرح هذه الصفحة مرة أخرى.' : 'Tap this any time to see this page explained again.'],
  ];
  const windowParts = (b) => [
    // the scan window
    [ar ? 'الكاميرا لا تعمل' : 'No camera', () => says('[data-w-say]', b.noCamera), ar ? 'لم تفتح الكاميرا. اسمح بها، أو استخدم الطرق بالأسفل.' : 'The camera did not open. Allow it, or use the ways below.'],
    [ar ? 'ليس كود طلب' : 'Not an order code', () => says('[data-w-say]', b.notCode), ar ? 'هذا ليس كود طلب. اطلب من العميل كود الطلب.' : 'That was not an order code. Ask for the right one.'],
    [ar ? 'الكاميرا' : 'The camera', () => find('[data-w-dialog] video'), ar ? 'وجّه هاتفك إلى كود العميل، فيُقرأ الكود وحده.' : "Point your phone at the guest's code. It reads by itself."],
    [ar ? 'الصق الكود' : 'Paste the code', () => label('[data-w-code]'), ar ? 'نسخت نص الكود؟ الصقه في هذه الخانة.' : "Copied the code's text? Paste it in this box."],
    [b.add, () => find('[data-w="typed"]'), ar ? 'اضغط هنا بعد لصق الكود، فيُضاف الطلب إلى قائمتك.' : 'Press this after pasting. The order is added to your list.'],
    [b.photo, () => label('[data-w-photo]'), ar ? 'الكاميرا لا تقرأ الكود؟ اضغط هنا لتصوير كود العميل.' : "Camera not reading the code? Press here to photograph it."],
    // "To cashier"
    [b.bill, () => find('.wp-bill summary'), ar ? 'سأل العميل عن السعر؟ اضغط هنا لعرض الفاتورة كاملة.' : 'Guest asks for the price? Press to see the full bill.'],
    warn('[data-w-dialog] [data-id] > .wp-miss', b),
    [ar ? 'كود الطلب' : 'The order code', () => find('[data-w-dialog] .qr'), ar ? 'يمسح الكاشير هذا الكود. قرّب شاشتك من هاتف الكاشير.' : 'The cashier scans this. Hold your screen up to their phone.'],
    [b.whatsapp, () => find('[data-w="whatsapp"]'), ar ? 'الكاشير بعيد عنك؟ اضغط هنا، ثم اضغط إرسال في واتساب.' : 'Cashier not near you? Press, then press send in WhatsApp.'],
    [b.done, () => says('[data-w-dialog] [data-w="toggle"]', b.done), ar ? 'قدّمت الطلب؟ اضغط «تم». يتغير ذلك في قائمتك فقط.' : 'Order served? Press Done. Only your own list changes.'],
    [b.reopen, () => says('[data-w-dialog] [data-w="toggle"]', b.reopen), ar ? 'أنهيت الطلب بالخطأ؟ اضغط «إعادة فتح» ليعود إلى قائمتك.' : 'Marked done by mistake? Press Reopen to bring it back.'],
    [b.remove, () => find('[data-w="remove"]'), ar ? 'طلب خاطئ أو مكرر؟ اضغط «حذف» لإزالته من هذا الهاتف.' : 'Wrong or repeated order? Press Remove to take it off this phone.'],
    // Remove, asked first
    [b.removeYes, () => find('[data-w="removeyes"]'), ar ? 'متأكد؟ اضغط «حذف الطلب». لا يمكن استعادته بعد ذلك.' : 'Sure? Press Remove order. You cannot get it back.'],
    [b.keepIt, () => find('[data-w="keep"]'), ar ? 'لست متأكدًا؟ اضغط «الإبقاء عليه»، فلا يُحذف شيء.' : 'Not sure? Press Keep it, and nothing is removed.'],
    // the cashier's number
    [b.cashier, () => label('[data-w-dialog] [type="tel"]'), ar ? 'اكتب هنا رقم واتساب الكاشير. يُحفظ على هذا الهاتف فقط.' : "Type the cashier's WhatsApp number here. Only this phone keeps it."],
    [ar ? 'الرقم غير صحيح' : 'Wrong number', () => find('[data-w-bad]'), ar ? 'هذا الرقم غير صحيح. راجعه واكتبه مرة أخرى.' : 'This number is not right. Check it and type it again.'],
    [b.save, () => find('[data-w="save"]'), ar ? 'كتبت الرقم؟ اضغط «حفظ» لاستخدامه في واتساب.' : 'Number typed? Press Save to use it for WhatsApp.'],
    [b.close, () => find('[data-w-dialog] [data-w="close"]:not(.wp-x)'), ar ? 'غيّرت رأيك؟ اضغط «إغلاق» للرجوع إلى طلباتك.' : 'Changed your mind? Press Close to return to your orders.'],
    [b.close, () => find('[data-w-dialog] .wp-x[data-w="close"]'), ar ? 'انتهيت؟ اضغط ✕ للرجوع إلى طلباتك.' : 'Finished here? Press ✕ to go back to your orders.'],
  ];

  let sheet = null;
  try {
    sheet = new CSSStyleSheet();
    sheet.replaceSync(`.wh{text-align:start;font-family:inherit}.wh h1{margin:0 0 4px}
.wh button{min-height:48px;font:600 16px/1.3 system-ui,-apple-system,"Segoe UI",Roboto,Tahoma,sans-serif}
[dir=rtl] .wh button{font-family:Tajawal,system-ui,Tahoma,sans-serif}
.wh .bars{display:flex;gap:6px;margin-top:8px}.wh .bars i{flex:1;height:4px;border-radius:2px;background:#ddd8d4}.wh .bars i.on{background:var(--primary)}
[data-h-step]{min-height:220px;margin:6px -6px 0;padding:0 6px;border-radius:8px}
.wh .say{font-size:20px;font-weight:700;line-height:1.4;margin:10px 0 0}.wh .line{font-size:16px;margin:8px 0 0}.wh .miss{font-size:15px;margin-top:10px}
html[data-wt] body{padding-bottom:var(--wt)}html[data-wt] .wp-bar{bottom:var(--wt)}
html[data-wt] dialog[data-w-dialog]{margin-bottom:var(--wt);max-height:calc(94dvh - var(--wt))}
html[data-wt] dialog[data-w-dialog]::backdrop{background:rgb(0 0 0/.3)}
.wt{text-align:start;color:#141211;font-size:14px;line-height:1.4}
.wt-block{position:fixed;inset:0;z-index:60;touch-action:pan-x pan-y}
.wt-ring{position:fixed;z-index:60;pointer-events:none;border-radius:14px;box-shadow:0 0 0 200vmax rgb(0 0 0/.55);outline:2px solid transparent}
dialog .wt-ring{box-shadow:0 0 0 200vmax rgb(0 0 0/.35)}
.wt-bubble{position:fixed;top:0;left:0;z-index:61;box-sizing:border-box;width:min(280px,calc(100vw - 24px));max-height:44dvh;display:flex;flex-direction:column;padding:12px 14px;border-radius:12px;background:#fff;box-shadow:0 6px 24px rgb(0 0 0/.22)}
.wt-bubble>*{flex:none}.wt-bubble>.wt-say{flex:0 1 auto;overflow-y:auto}
.wt-bubble:focus-visible{outline:2px solid #5b5552;outline-offset:2px}
.wt-arrow{position:absolute;width:12px;height:12px;margin-left:-6px;background:#fff;transform:rotate(45deg)}
[data-arrow=up] .wt-arrow{top:-5px}[data-arrow=down] .wt-arrow{bottom:-5px}.wt-bubble:not([data-arrow]) .wt-arrow{display:none}
.wt .wt-say{margin:0;font-weight:600}
.wt button.wt-b{display:inline-flex;align-items:center;justify-content:center;width:auto;min-width:44px;min-height:44px;margin:0;padding:8px 14px;border:0;border-radius:10px;background:none;color:#141211;font-size:14px;font-weight:500}
.wt button.wt-b[disabled]{opacity:.5;cursor:default}.wt button.wt-b.on{background:#141211;color:#fff}
.wt-row{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-top:10px}
.wt button.wt-b.wt-instead{margin:2px 0 -8px;font-size:13px;font-weight:400;color:#5b5552;text-decoration:underline;text-underline-offset:3px}
.wt button.wt-b.wt-goto:not(:focus-visible),.wt-live{position:absolute;width:1px;height:1px;min-width:0;min-height:0;padding:0;overflow:hidden;clip-path:inset(50%)}
.wt button.wt-b.wt-goto{align-self:flex-start;margin-top:8px;border:1px solid #e8e5e2}
.wt-bar{position:fixed;z-index:62;left:0;right:0;bottom:0;margin:0 auto;max-width:480px;box-sizing:border-box;background:#fff;border-top:1px solid #e8e5e2;box-shadow:0 -4px 18px rgb(0 0 0/.1);display:flex;align-items:center;gap:8px;padding:8px 8px calc(8px + env(safe-area-inset-bottom)) 12px}
[dir=rtl] .wt-bar{padding-left:8px;padding-right:12px}
.wt-bar.all{display:block;max-height:75dvh;overflow-y:auto;border-radius:16px 16px 0 0}
.wt-name{flex:1;min-width:0;font-size:13px;font-weight:600;line-height:1.25;overflow-wrap:break-word}.all .wt-name{font-size:18px}
.wt-ticks,.wt-steps{display:flex;margin:0;padding:0;list-style:none}.wt-ticks{flex:none;align-items:center}
.wt-dot{display:grid;place-items:center;flex:none;box-sizing:border-box;width:20px;height:20px;border:1.5px solid #ddd8d4;border-radius:50%;color:#5b5552;font-size:11px;line-height:1}
.wt-ticks .wt-dot+.wt-dot{position:relative;margin-inline-start:6px}.wt-ticks .wt-dot+.wt-dot::before{content:"";position:absolute;inset-inline-end:100%;width:6px;height:1.5px;margin-inline-end:1.5px;background:#ddd8d4}
.past>.wt-dot,.wt-dot.past{background:#141211;border-color:#141211;color:#fff}.now>.wt-dot,.wt-dot.now{border-color:#141211;color:#141211}
.wt-count{margin-inline-start:6px;font-size:12px;font-weight:600;white-space:nowrap}
.wt-steps{flex-direction:column;gap:10px;padding:8px 0 12px}.wt-steps li{display:flex;align-items:center;gap:10px}.wt-steps .now{font-weight:600}
@media (prefers-reduced-motion:no-preference){.wt-bubble,.wt-bar.all{animation:wt-in .18s cubic-bezier(.2,0,0,1)}}
@keyframes wt-in{from{opacity:0;transform:translateY(6px)}}`);
    document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
  } catch { sheet = null; /* an older browser: the written steps, in the page's own window and button styles */ }

  let box = null, opener = null, words = null, list = [], topic = null, phone = null, at = 0;
  const esc = (v) => String(v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const button = (act, label, more = '') => `<button type="button" data-h="${act}"${more}>${esc(label)}</button>`;
  // focus: what a screen reader and the keyboard start from after the window's content changed
  const show = (html, focus = 'h1') => {
    box.innerHTML = `${html}${button('close', words.close)}`;
    box.querySelector(focus)?.focus();
  };
  const title = (text) => `<h1 id="w-help-title" tabindex="-1">${esc(text)}</h1>`;
  const home = (from) => show(title(t.help) + list.map((one, i) => button('topic', one.title, ` data-i="${i}"`)).join(''),
    from === undefined ? 'h1' : `[data-i="${from}"]`);
  // the person's own phone first
  const phones = () => show(`${title(topic.title)}<p class="line">${esc(t.phone)}</p>`
    + [...topic.phones].sort((a, b) => (b.id === mine) - (a.id === mine))
      .map((one) => button('phone', one.id === mine ? `${one.name} · ${t.mine}` : one.name, ` data-i="${one.id}"`)).join('')
    + button('list', t.all));
  const step = () => {
    const steps = (phone || topic).steps, [say, line, careful] = steps[at];
    show(`${title((phone || topic).name || topic.title)}
<div class="bars" aria-hidden="true">${steps.map((_, i) => `<i${i <= at ? ' class="on"' : ''}></i>`).join('')}</div>
<div tabindex="-1" data-h-step><p class="small">${esc(t.step.replace('{n}', at + 1).replace('{all}', steps.length))}</p>
<p class="say">${esc(say)}</p>${line ? `<p class="line">${esc(line)}</p>` : ''}${careful ? `<p class="miss">${esc(careful)}</p>` : ''}</div>
<div class="acts">${button('back', t.back)}${at < steps.length - 1 ? button('next', t.next, ' class="main"') : button('list', t.all, ' class="main"')}</div>`, '[data-h-step]');
  };

  const act = (event) => {
    const pressed = event.target.closest('[data-h]');
    if (!pressed) return;
    const { h, i } = pressed.dataset;
    if (h === 'close') box.close();
    else if (h === 'list') home(list.indexOf(topic));
    else if (h === 'topic') { topic = list[i]; phone = null; at = 0; if (topic.phones) phones(); else step(); }
    else if (h === 'phone') { phone = topic.phones.find((one) => one.id === i); at = 0; step(); }
    else if (h === 'next') { at++; step(); }
    else if (at > 0) { at--; step(); } // back
    else if (phone) { phone = null; phones(); }
    else home(list.indexOf(topic));
  };

  const steps = (from) => {
    opener = from;
    const scan = document.querySelector('[data-w-dialog]');
    if (!box) {
      box = document.createElement('dialog');
      box.className = 'wh';
      box.setAttribute('aria-labelledby', 'w-help-title');
      box.addEventListener('click', act);
      box.addEventListener('close', () => opener.focus());
      // opened over the scan window: an order the camera reads closes that window, and comes before these steps
      scan.addEventListener('close', () => { if (box.open) box.close(); });
      document.body.append(box);
    }
    topic = phone = null;
    box.showModal();
    home();
  };

  // ---- the tour ----
  const h = ar
    ? { back: 'رجوع', next: 'التالي', done: 'تم', steps: 'اقرأ الخطوات بدلًا من ذلك', goTo: 'انتقل إلى الزر', showAll: 'كل الخطوات', hideAll: 'إخفاء الخطوات', close: 'أغلق الجولة', of: 'خطوة {n} من {all}', count: '{n} من {all}', page: 'طلبات الطاولات' }
    : { back: 'Back', next: 'Next', done: 'Done', steps: 'Read the steps instead', goTo: 'Go to it', showAll: 'Show all steps', hideAll: 'Hide the steps', close: 'Close the tour', of: 'Step {n} of {all}', count: '{n} of {all}', page: 'Table orders' };
  const icon = (path) => `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${path}"/></svg>`;
  const UP = icon('m18 15-6-6-6 6'), DOWN = icon('m6 9 6 6 6-6'), CROSS = icon('M18 6 6 18M6 6l12 12'), TICK = icon('M20 6 9 17l-5-5').replace(/"18"/g, '"12"');
  const count = (text, n, all) => text.replace('{n}', n).replace('{all}', all);
  const clamp = (value, min, max) => Math.min(Math.max(value, min), Math.max(min, max));
  // The second tap of a double tap would press what is under the button that just went away.
  const swallow = () => {
    const stop = (event) => { event.preventDefault(); event.stopImmediatePropagation(); };
    const names = ['pointerdown', 'mousedown', 'click'];
    names.forEach((name) => globalThis.addEventListener(name, stop, true));
    setTimeout(() => names.forEach((name) => removeEventListener(name, stop, true)), 500);
  };
  let end = null;   // ends the tour that is running
  const tour = (from, b) => {
    const page = document.documentElement, scan = document.querySelector('[data-w-dialog]'), inside = scan.open;
    const all = (inside ? windowParts : pageParts)(b);
    const seen = () => all.filter(([, lit]) => lit());
    // what the page shows: another order, line, window or control ends the tour (the minutes on the orders do not)
    const state = () => JSON.stringify([scan.open, document.querySelector('[data-w-status]').textContent, document.querySelector('[data-w-nohelp]') ? 1 : 0, all.map(([, lit]) => (lit() ? 1 : 0)).join(''),
      [...document.querySelectorAll('[data-w-list] [data-id]')].map((el) => el.dataset.id + el.className)]);
    const shown = seen(), total = shown.length;
    if (!total) return steps(from);
    let now = 0, open = false, target = null, frame = 0;
    const root = document.createElement('div');
    root.className = 'wt';
    root.innerHTML = '<p class="wt-live" aria-live="polite"></p><div class="wt-block" aria-hidden="true"></div><div class="wt-ring" aria-hidden="true"></div><div></div><div class="wt-bar" role="region"></div>';
    const [live, block, ring] = root.children, bar = root.lastElementChild;
    bar.setAttribute('aria-label', h.page);
    (inside ? scan : document.body).append(root);
    const before = state();
    const button = (name, label, more = '', css = '') => `<button type="button" class="wt-b ${css}" data-t="${name}" ${more}>${label}</button>`;
    const bubble = () => root.children[3];

    // where things are: the part of the screen the lit control can use, and the control
    const areaOf = () => {
      const bottom = bar.getBoundingClientRect().top, stuck = document.querySelector('.wp-bar');
      if (inside) { const at = scan.getBoundingClientRect(); return { top: Math.max(at.top, 0), bottom: Math.min(at.bottom, bottom), floor: bottom }; }
      const floor = stuck && !stuck.contains(target) ? Math.min(stuck.getBoundingClientRect().top, bottom) : bottom;
      return { top: 0, bottom: floor, floor };
    };
    const place = () => {
      frame = 0;
      const at = target.getBoundingClientRect(), area = areaOf(), width = page.clientWidth, bub = bubble();
      const top = Math.max(at.top - 6, area.top), left = Math.max(at.left - 6, 0), bottom = Math.min(at.bottom + 6, area.bottom);
      Object.assign(ring.style, { top: `${top}px`, left: `${left}px`, width: `${Math.min(at.right + 6, width) - left}px`, height: `${Math.max(bottom - top, 0)}px` });
      const high = bub.offsetHeight, wide = bub.offsetWidth, x = clamp(at.left + at.width / 2 - wide / 2, 12, width - 12 - wide);
      // under the control when it fits, else above it, else where there is more room
      const under = bottom + 6 + high <= area.floor, over = top - 6 - high >= 0;
      const y = under ? bottom + 6 : over ? top - 6 - high : top > area.floor - bottom ? 0 : Math.max(area.floor - high - 12, 0);
      Object.assign(bub.style, { top: `${y}px`, left: `${x}px` });
      if (under || over) bub.dataset.arrow = under ? 'up' : 'down'; else delete bub.dataset.arrow;
      bub.querySelector('.wt-arrow').style.left = `${clamp(at.left + at.width / 2 - x, 20, wide - 20)}px`;
    };
    const again = () => { frame ||= requestAnimationFrame(place); };
    // the control in view, with room for the sentence beside it
    const reveal = () => {
      target.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      const at = target.getBoundingClientRect(), area = areaOf(), high = bubble().offsetHeight + 18;
      const fits = at.top >= area.top && at.bottom <= area.bottom;
      if (fits && (at.bottom + high <= area.floor || at.top - high >= 0)) return again();
      const room = area.bottom - area.top, pair = at.height + high;
      const by = Math.round(at.top - (pair <= room ? area.top + (room - pair) / 2 : Math.max(area.top, high)));
      (inside ? scan : globalThis).scrollBy({ top: by, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
      again();
    };
    const dots = (mark) => shown.map((_, i) => mark(i, i < now ? 'past' : i === now ? 'now' : '', i < now ? TICK : i + 1));
    const drawBar = () => {
      const name = esc(shown[now][0]), buttons = button('all', open ? DOWN : UP, `aria-label="${open ? h.hideAll : h.showAll}" aria-expanded="${open}"`) + button('close', CROSS, `aria-label="${h.close}"`);
      bar.classList.toggle('all', open);
      bubble().hidden = open;
      if (open) {
        bar.innerHTML = `<div class="wt-row"><p class="wt-say wt-name">${h.page}</p>${buttons}</div><ol class="wt-steps">${dots((i, state, text) => `<li class="${state}"${state === 'now' ? ' aria-current="step"' : ''}><span class="wt-dot" aria-hidden="true">${text}</span>${esc(shown[i][0])}</li>`).join('')}</ol>`;
      } else {
        // every circle when they fit beside the name and the buttons, else the current one and "3 of 8"
        const fit = total * 26 + 72 + 88 + 52 <= bar.clientWidth;
        bar.innerHTML = `<div class="wt-ticks" role="img" aria-label="${count(h.of, now + 1, total)}">${dots((i, state, text) => (fit || state === 'now' ? `<span class="wt-dot ${state}">${text}</span>` : '')).join('')}${fit ? '' : `<span class="wt-count">${count(h.count, now + 1, total)}</span>`}</div><span class="wt-name">${name}</span>${buttons}`;
        page.style.setProperty('--wt', `${bar.offsetHeight}px`);
      }
    };
    const draw = () => {
      const [, lit, say] = shown[now], last = now === total - 1;
      target = lit();
      const next = document.createElement('div');
      next.className = 'wt-bubble';
      next.tabIndex = -1;
      next.setAttribute('role', 'group');
      next.setAttribute('aria-label', say);
      next.innerHTML = `<span class="wt-arrow" aria-hidden="true"></span><p class="wt-say">${esc(say)}</p>${button('goto', h.goTo, '', 'wt-goto')}
<div class="wt-row">${button('back', h.back, now ? '' : 'disabled')}${button('next', last ? h.done : h.next, '', 'on')}</div>${now && !last ? '' : button('steps', h.steps, '', 'wt-instead')}`;
      bubble().replaceWith(next);
      drawBar();
      live.textContent = say;
      reveal();
      place();
      next.focus({ preventScroll: true });
    };

    const watch = new MutationObserver(() => { if (!root.isConnected || state() !== before) end(); else again(); });
    const moves = ['scroll', 'resize', 'animationend', 'toggle'];
    const key = (event) => {
      if (event.key !== 'Escape') return;
      // the window under the tour stays open
      event.preventDefault();
      event.stopPropagation();
      if (open) { open = false; drawBar(); bubble().focus({ preventScroll: true }); } else finish();
    };
    const cancel = (event) => { event.preventDefault(); finish(); };   // a phone's back key
    end = () => {
      end = null;
      cancelAnimationFrame(frame);
      watch.disconnect();
      moves.forEach((name) => removeEventListener(name, again, true));
      globalThis.visualViewport?.removeEventListener('resize', again);
      document.removeEventListener('keydown', key, true);
      scan.removeEventListener('cancel', cancel);
      root.remove();
      page.removeAttribute('data-wt');
      page.style.removeProperty('--wt');
    };
    // ended by the waiter: the focus goes to the lit button, else back to Help (a box would open the keyboard)
    const finish = () => { const back = target.matches('button,summary') ? target : from; end(); swallow(); back.focus({ preventScroll: true }); };
    root.addEventListener('click', (event) => {
      event.stopPropagation();
      const pressed = event.target.closest('[data-t]')?.dataset.t;
      if (pressed === 'next' && now < total - 1) { now++; draw(); }
      else if (pressed === 'back' && now) { now--; draw(); }
      else if (pressed === 'next' || pressed === 'close') finish();
      else if (pressed === 'steps') { end(); swallow(); steps(from); }
      else if (pressed === 'all') { open = !open; drawBar(); bar.querySelector('[data-t="all"]').focus({ preventScroll: true }); if (!open) again(); }
      else if (pressed === 'goto') {
        reveal();
        const control = target.matches('button,summary') ? target : target.querySelector('input:not([hidden]),textarea');
        if (!control) target.tabIndex = -1;
        (control || target).focus({ preventScroll: true });
      }
    });
    block.addEventListener('pointerdown', (event) => event.preventDefault());
    page.setAttribute('data-wt', '');
    draw();
    watch.observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['open', 'hidden', 'aria-expanded'] });
    moves.forEach((name) => globalThis.addEventListener(name, again, { capture: true, passive: true }));
    globalThis.visualViewport?.addEventListener('resize', again);
    document.addEventListener('keydown', key, true);
    scan.addEventListener('cancel', cancel);
  };

  globalThis.SiteWaiterHelp = (from, pageWords) => {
    // An order comes first: the file can arrive after the waiter opened a window, or after the window Help was pressed in closed.
    const scan = document.querySelector('[data-w-dialog]');
    if (scan.open !== !!from.closest?.('[data-w-dialog]') || box?.open || end) return;
    words = pageWords;
    // the list's name without its count (waiter.js keeps it on the heading)
    const named = (name) => { const head = document.querySelector(`[data-w-list="${name}"]`).previousElementSibling; return head.dataset?.name || head.textContent; };
    const b = { ...words, scan: document.querySelector('[data-w="scan"]').textContent, openList: named('open'), doneList: named('done') };
    b.doneName = b.doneList.split(' · ')[0];
    list = topics(b);
    if (sheet) tour(from, b); else steps(from);
  };
  // every sentence of the tour, for the tests
  globalThis.SiteWaiterHelp.words = (b) => [...pageParts(b), ...windowParts(b)].map(([name, , say]) => [name, say]);
})();
