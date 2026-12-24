/* global CSSStyleSheet, document, navigator */
/* Help on the waiter scan page (docs/specs/HELP_AND_LESSONS_SPEC.md slice 9). waiter.js fetches this file only when the
   waiter taps Help, so the page without it, and every guest page, carry none of it. It opens its own window from the page,
   never over the scan, code or cashier-number window, and changes nothing on the page, so closing it leaves the list as it
   was. Button names are the page's own words (passed in by waiter.js or read from the page), so Help cannot name a button
   that is not there. Its look is a constructed stylesheet, which the page's hash-only style-src does not need to allow. */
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

  try {
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(`.wh{text-align:start;font-family:inherit}.wh h1{margin:0 0 4px}
.wh button{min-height:48px;font:600 16px/1.3 system-ui,-apple-system,"Segoe UI",Roboto,Tahoma,sans-serif}
[dir=rtl] .wh button{font-family:Tajawal,system-ui,Tahoma,sans-serif}
.wh .bars{display:flex;gap:6px;margin-top:8px}.wh .bars i{flex:1;height:4px;border-radius:2px;background:#ddd8d4}.wh .bars i.on{background:var(--primary)}
[data-h-step]{min-height:220px;margin:6px -6px 0;padding:0 6px;border-radius:8px}
.wh .say{font-size:20px;font-weight:700;line-height:1.4;margin:10px 0 0}.wh .line{font-size:16px;margin:8px 0 0}.wh .miss{font-size:15px;margin-top:10px}`);
    document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
  } catch { /* an older browser: the page's own window and button styles */ }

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

  globalThis.SiteWaiterHelp = (from, pageWords) => {
    // An order comes first: the file can arrive after the waiter has opened the scan window.
    if (document.querySelector('[data-w-dialog]').open || box?.open) return;
    opener = from;
    words = pageWords;
    // the list's name without its count (waiter.js keeps it on the heading)
    const named = (name) => { const head = document.querySelector(`[data-w-list="${name}"]`).previousElementSibling; return head.dataset?.name || head.textContent; };
    list = topics({ ...words, scan: document.querySelector('[data-w="scan"]').textContent, openList: named('open'), doneList: named('done') });
    if (!box) {
      box = document.createElement('dialog');
      box.className = 'wh';
      box.setAttribute('aria-labelledby', 'w-help-title');
      box.addEventListener('click', act);
      box.addEventListener('close', () => opener.focus());
      document.body.append(box);
    }
    topic = phone = null;
    box.showModal();
    home();
  };
})();
