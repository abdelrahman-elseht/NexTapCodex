/* Payment and Wi-Fi windows (the same morphing dialog as the item window).
   A mobile wallet (Vodafone Cash, Orange Cash) builds its USSD code from the amount. Wi-Fi asks for the details the business chooses (page.wifi.fields),
   posts them to the Wi-Fi lead endpoint, then flips to the QR code and the network details.
   Each window is removed when the page has no data for it, so the scripts never look up missing sections. */
(() => {
  const copyText = async (text, btn) => {
    try { await navigator.clipboard.writeText(text); }
    catch (_) {
      const t = document.createElement("textarea");
      t.value = text; t.setAttribute("readonly", ""); t.style.position = "fixed"; t.style.opacity = "0";
      document.body.append(t); t.select(); document.execCommand("copy"); t.remove();
    }
    if (!btn.dataset.label) btn.dataset.label = btn.textContent;
    btn.textContent = SiteCopy.t("Copied");
    window.siteTap?.();   // one light tap (catalog.js)
    clearTimeout(btn._timer);
    btn._timer = setTimeout(() => { btn.textContent = btn.dataset.label; }, 1600);
  };

  // Wi-Fi join payload (the format phones read from a QR). Special characters are escaped with a backslash; open networks omit P:.
  const wifiPayload = (ssid, pass) => {
    const esc = (value) => String(value).replace(/[\\;,:"]/g, "\\$&");
    return `WIFI:T:${pass ? "WPA" : "nopass"};S:${esc(ssid)};${pass ? `P:${esc(pass)};` : ""};`;
  };
  // The code's modules fill the whole 176px area; the box's own 12px padding is the light margin a scanner needs.
  // The swarm and the stored SVG both draw a quiet zone and round the module size down, which left the code at about
  // 70% of the box, so the drawing is made larger and its margin is clipped off by the .wifi-qr-fit frame.
  // Module count of a level-H byte-mode code, the mode and level both drawings use for a Wi-Fi payload.
  const H_DATA_CODEWORDS = [9, 16, 26, 36, 46, 60, 66, 86, 100, 122, 140, 158, 180, 197, 223, 253, 283, 313, 341, 385,
    406, 442, 464, 514, 538, 596, 628, 661, 701, 745, 793, 845, 901, 961, 986, 1054, 1096, 1142, 1222, 1276];
  const qrModules = (payload) => {
    const bytes = new TextEncoder().encode(payload).length;
    const version = H_DATA_CODEWORDS.findIndex((codewords, i) => 4 + (i < 9 ? 8 : 16) + bytes * 8 <= codewords * 8) + 1;
    return version > 0 ? version * 4 + 17 : 0;
  };
  globalThis.SiteWifiPayload = Object.freeze({ build: wifiPayload, modules: qrModules });

  const dataBlock = document.getElementById("nextap-site-data");
  const page = (dataBlock && (globalThis.__nextapSiteData ??= JSON.parse(dataBlock.textContent)).page) || {};   // parsed once per page

  const latinDigits = (v) => v.replace(/[\u0660-\u0669\u06f0-\u06f9]/g, (d) => String(d.charCodeAt(0) & 15));

  // ---------- Wallets ----------
  // One window per wallet, its dial code up to the amount in data-ussd (site-wallet-window.ts). The codes take whole pounds:
  // piastres are rounded up, so the business is never short, and the window says so. A dropped point once made 121.90 into 12190.
  const walletAmount = (v) => {
    const typed = (latinDigits(v).replace(/\u066b/g, ".").replace(/[\u060c\u066c]|\s(?=\d{3})/g, ",").match(/\d[\d,]*\.?\d*/) || [""])[0];
    const sum = +typed.replace(/,(?=\d{3}(?!\d))/g, "").replace(",", "."), whole = Math.ceil(sum);
    return { typed, whole: whole < 1e5 ? whole : 0, rounded: whole > sum };   // a comma before three digits groups thousands, any other is a point
  };
  document.querySelectorAll("[data-ussd]").forEach((dlg) => {
    const [amount, code, note, dial, copy] = dlg.querySelectorAll("input,.pay-code,[role=status],.pay-btn");
    const update = () => {
      const { typed, whole, rounded } = walletAmount(amount.value), ok = whole > 0;
      amount.value = typed;
      code.textContent = dlg.dataset.ussd + (ok ? whole : "…") + "#";
      note.textContent = SiteCopy.t("This code sends whole pounds: {n} EGP", { n: whole });
      note.hidden = !ok || !rounded;
      code.classList.toggle("is-empty", !ok);
      dial.disabled = copy.disabled = !ok;
    };
    amount.oninput = update;
    dial.onclick = () => { location.href = "tel:" + encodeURIComponent(code.textContent); };
    copy.onclick = () => copyText(code.textContent, copy);
    update();
  });
  // A payment with an account and no link is copied by a tap.
  document.querySelectorAll("[data-copy]").forEach((tile) => { tile.onclick = () => copyText(tile.dataset.copy, tile.lastChild); });

  // ---------- Wi-Fi ----------
  const wifiDlg = document.getElementById("wifi-sheet");
  const wifi = page.wifi;
  if (!wifi || !wifi.slug || !Array.isArray(wifi.fields)) {
    if (wifiDlg) wifiDlg.remove();
    return;
  }
  // The business decides which fields it asks for (page.wifi.fields). Owner-made fields have generated keys, so the label
  // decides whether a field is the Instagram link. Each field's tidy() returns the value to send, or null when it is not valid:
  // a phone is 11 digits starting with 01 (Arabic-Indic digits, spaces and +20 are accepted and tidied), an email has a name,
  // an @ and a domain, an Instagram field takes an instagram.com link or @username and sends the link. The server checks the same.
  const isInstagramField = (f) => /insta/i.test(f.name + " " + f.label);
  const tidyPhone = (v) => {
    const d = latinDigits(v).replace(/[\s().-]/g, "").replace(/^(?:\+|00)20(?=1)/, "0");
    return /^01\d{9}$/.test(d) ? d : null;
  };
  const tidyInstagram = (v) => {
    const m = v.trim().match(/^(?:@|(?:https?:\/\/)?(?:www\.|m\.)?(?:instagram\.com|instagr\.am)\/)?([A-Za-z0-9._]{1,30})\/?(?:[?#].*)?$/i);
    const handle = m && !/^\.+$/.test(m[1]) && !/^(?:p|reels?|explore|stories|accounts|direct|tv)$/i.test(m[1]) &&
      (/instagr/i.test(v) || !/\.(?:com|net|org|io|co|me|eg|app|ly|tv)$/i.test(m[1])) ? m[1] : "";
    return handle ? `https://instagram.com/${handle}` : null;
  };
  const kindOf = (f) => (f.type === "phone" ? "phone" : f.type === "email" ? "email" : isInstagramField(f) ? "insta" : f.type === "number" ? "number" : "text");
  const TIDY = {
    phone: tidyPhone, insta: tidyInstagram,
    email: (v) => (/^[^\s@]+@[^\s@]+\.[^\s@.]{2,}$/.test(v.trim()) ? v.trim() : null),
    number: (v) => { const n = latinDigits(v).trim(); return n && Number.isFinite(Number(n)) ? n : null; },
    text: (v) => v.trim(),
  };
  const HINT = {
    phone: "Phone number: 11 digits starting with 01", email: "Email should look like name@example.com",
    insta: "Use your Instagram link or @username", number: "Please enter a number",
  };
  // input type, autocomplete, keyboard and capitals per kind of field, so the phone offers its saved details
  const INPUT = { phone: ["tel", "tel-national", "tel", "off"], email: ["email", "email", "email", "off"], insta: ["url", "off", "url", "off"],
    number: ["text", "off", "decimal", "off"], text: ["text", "off", "text", "sentences"] };
  // What the guest typed before on this browser only ('nextap:guest', shared with the cart): name, phone and email.
  const GUEST_KEY = "nextap:guest";
  const readGuest = () => { try { return JSON.parse(localStorage.getItem(GUEST_KEY) || "{}") || {}; } catch { return {}; } };
  const guestKey = (f) => (f.named ? "name" : f.kind === "phone" || f.kind === "email" ? f.kind : f.kind === "insta" ? "instagram" : "");
  const WIFI_FIELDS = (wifi.formEnabled === false ? [] : wifi.fields).map((f) => {
    const kind = kindOf(f);
    const named = kind === "text" && /name|اسم/i.test(f.name + " " + f.label);
    const [type, autocomplete, inputmode, capitals] = INPUT[kind];
    return { id: `wf-${f.name}`, key: f.name, label: f.label, required: f.required, kind, named, type, inputmode,
      capitals: named ? "words" : capitals,
      autocomplete: named ? "name" : autocomplete,
      hint: HINT[kind] || (named ? "Enter your name" : "Please fill this in"),
      // the value to send ("" for an empty optional field), or null while the field still needs something
      tidy: (v) => (v.trim() ? TIDY[kind](v) || null : f.required ? null : "") };
  });
  // qrSvgPath: the published file of the QR the owner browser generated for this network; without it the page draws the QR.
  const WIFI = { formId: wifi.formId, ssid: wifi.ssid, pass: wifi.password || "", qrSvgPath: wifi.qrSvgPath || "" };
  const WIFI_QR_SCRIPT = "/profile-assets/site/assets/vendor/gold-qr-swarm.js";
  const QR_SIZE = 176; // CSS pixels; the .wifi-qr box is 200px with 12px padding, which is the code's quiet zone

  const SWARM_QUIET = 2; // modules of margin the swarm draws on each side
  const SVG_QUIET = 4;   // modules of margin in the owner's stored SVG (wifi-qr-svg.ts)
  const fitFrame = (child) => {
    const frame = document.createElement("div");
    frame.className = "wifi-qr-fit";
    frame.append(child);
    return frame;
  };

  function wifiPlaceholder(f) {
    if (f.kind === "phone") return "01XXXXXXXXX";
    if (f.kind === "email") return "name@example.com";
    if (f.kind === "insta") return SiteCopy.t("instagram.com/yourname");
    return f.named ? SiteCopy.t("Your name") : "";
  }

  const wifiSheet = wifiDlg.querySelector(".wifi-sheet");
  const wifiFields = document.getElementById("wifi-fields");
  const wifiForm = document.getElementById("wifi-form");
  const wifiGet = document.getElementById("wifi-get");
  const wifiQr = document.getElementById("wifi-qr");
  const wifiQa = document.getElementById("wifi-qa");

  WIFI_FIELDS.forEach((f) => {
    const label = document.createElement("label");
    label.className = "pay-field";
    const span = document.createElement("span");
    span.className = "group-label";
    span.textContent = SiteCopy.t(f.label); // the default field names translate; owner-made labels pass through
    const input = document.createElement("input");
    input.className = "pay-input";
    input.id = f.id;
    input.name = f.key;
    input.type = f.type;
    input.inputMode = f.inputmode;
    input.maxLength = 500;
    input.autocomplete = f.autocomplete;
    input.setAttribute("autocapitalize", f.capitals);
    if (f.kind !== "text" || f.named) { input.setAttribute("autocorrect", "off"); input.spellcheck = false; }
    input.required = f.required;
    input.placeholder = wifiPlaceholder(f);
    input.setAttribute("aria-describedby", `${f.id}-hint`);
    // the hint under the field, in the page's own colour; hidden until the guest leaves the field or presses Get Wi-Fi
    const hint = document.createElement("p");
    hint.className = "wifi-error";
    hint.id = `${f.id}-hint`;
    hint.setAttribute("aria-live", "polite");
    hint.hidden = true;
    hint.textContent = SiteCopy.t(f.hint);
    label.append(span, input, hint);
    wifiFields.append(label);
    f.input = input;
    f.hintEl = hint;
    f.ok = f.tidy("") !== null;
  });
  // Saved details fill in empty fields; the last field's key reads Go (it sends the form), the others Next.
  const saved = readGuest();
  WIFI_FIELDS.forEach((f, i) => {
    f.input.enterKeyHint = i === WIFI_FIELDS.length - 1 ? "go" : "next";
    const value = saved[guestKey(f)];
    if (typeof value === "string" && value && !f.input.value) { f.input.value = value.slice(0, 500); f.ok = f.tidy(f.input.value) !== null; }
  });
  // Next moves to the following field instead of sending the form early.
  wifiForm.addEventListener("keydown", (e) => {
    const i = WIFI_FIELDS.findIndex((f) => f.input === e.target);
    if (e.key !== "Enter" || e.isComposing || i < 0 || i === WIFI_FIELDS.length - 1) return;
    e.preventDefault();
    WIFI_FIELDS[i + 1].input.focus();
  });
  // The browser's own bubbles are off: the hints below do that job, calmly and in the page's language.
  wifiForm.noValidate = true;
  const showHint = (f, show) => {
    f.hintEl.hidden = !show;
    if (show) f.input.setAttribute("aria-invalid", "true"); else f.input.removeAttribute("aria-invalid");
  };
  // Get Wi-Fi looks dimmed until every field is right, and a press then points to what is left instead of doing nothing.
  const wifiValid = () => WIFI_FIELDS.every((f) => f.ok);
  const syncGet = () => wifiGet.setAttribute("aria-disabled", String(!wifiValid()));
  wifiGet.disabled = false;
  syncGet();
  // Typing never shows a hint; it only takes one away once the field is right. Each keystroke checks that one field.
  wifiForm.addEventListener("input", (e) => {
    const f = WIFI_FIELDS.find((x) => x.input === e.target);
    if (!f) return;
    f.dirty = true;
    f.ok = f.tidy(f.input.value) !== null;
    if (f.ok && !f.hintEl.hidden) showHint(f, false);
    syncGet();
  });
  // Leaving a field the guest typed in shows its hint if it still needs something; a right phone number is shown tidied.
  wifiForm.addEventListener("focusout", (e) => {
    const f = WIFI_FIELDS.find((x) => x.input === e.target);
    if (!f || !f.dirty) return;
    const value = f.tidy(f.input.value);
    if (value === null) return showHint(f, true);
    if ((f.kind === "phone" || f.kind === "number") && value !== f.input.value) f.input.value = value;
  });

  // The stored code is a separate file. It is requested when the Wi-Fi window opens or the guest first types in its form, whichever comes first,
  // so the page load does not carry it. If it is not ready when the code is shown, the swarm draws the code instead: the box is never empty and the flip never waits.
  let storedQr = null;
  let storedQrUrl = "";
  const primeStoredQr = () => {
    if (!WIFI.qrSvgPath || storedQr) return;
    storedQr = new Image();
    storedQr.width = QR_SIZE;
    storedQr.height = QR_SIZE;
    storedQr.decoding = "async";
    storedQr.alt = ""; // the .wifi-qr box already carries the label
    // The SVG is read as text so its quiet zone and white backing can be dropped: the modules then span the box.
    fetch(WIFI.qrSvgPath, { credentials: "omit" })
      .then((response) => (response.ok ? response.text() : Promise.reject(new Error("QR file not ready"))))
      .then((svg) => {
        const fitted = svg
          .replace(/viewBox="0 0 (\d+(?:\.\d+)?) \1"/, (_, side) => `viewBox="${SVG_QUIET} ${SVG_QUIET} ${side - SVG_QUIET * 2} ${side - SVG_QUIET * 2}"`)
          .replace(/<rect width="(\d+(?:\.\d+)?)" height="\1" fill="#fff"\/>/, "");
        storedQrUrl = URL.createObjectURL(new Blob([fitted], { type: "image/svg+xml" }));
        storedQr.src = storedQrUrl;
      })
      .catch(() => { storedQr.src = WIFI.qrSvgPath; }); // the file as published, quiet zone and all
  };
  // The gold QR script is requested with the stored code, so its animation can start the moment the card flips
  // instead of after a download. A failed load is retried at the flip.
  let swarmScript = null;
  const loadSwarm = () => {
    if (globalThis.GoldQrSwarm) return Promise.resolve();
    if (swarmScript) return swarmScript;
    swarmScript = new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = WIFI_QR_SCRIPT;
      script.onload = resolve;
      script.onerror = () => { swarmScript = null; script.remove(); reject(new Error("QR script did not load")); };
      document.head.append(script);
    });
    return swarmScript;
  };
  const primeQr = () => {
    primeStoredQr();
    loadSwarm().catch(() => {});
  };
  document.addEventListener("click", (e) => { if (e.target.closest?.('[aria-controls="wifi-sheet"]')) primeQr(); }, true);
  wifiForm.addEventListener("input", primeQr, { once: true });

  // The canvas label stays generic: the payload holds the password.
  let qrRequested = false;
  const showQr = () => {
    if (qrRequested) return;
    qrRequested = true;
    if (storedQr && storedQr.complete && storedQr.naturalWidth > 0) {
      wifiQr.append(storedQr); // already in the browser cache: shown at once, no script, no animation
      return;
    }
    const payload = globalThis.SiteWifiPayload.build(WIFI.ssid, WIFI.pass);
    const modules = qrModules(payload);
    // cell: whole CSS pixels per module (the swarm rounds down), drawn at a size whose margin is exactly SWARM_QUIET cells.
    const cell = modules ? Math.ceil(QR_SIZE / modules) : 0;
    const drawSize = modules ? cell * (modules + SWARM_QUIET * 2) : QR_SIZE;
    const scale = modules ? QR_SIZE / (cell * modules) : 1;
    const canvas = document.createElement("canvas");
    canvas.style.display = "block";
    const fit = () => {
      if (!modules) return;
      canvas.style.width = canvas.style.height = `${drawSize * scale}px`;
      canvas.style.margin = `${-SWARM_QUIET * cell * scale}px`;
    };
    fit();
    wifiQr.append(modules ? fitFrame(canvas) : canvas);
    const mount = () => {
      // logoSize is a share of the drawing; it keeps the logo at the same share of the code as before (0.22 of 176px over 123px).
      const qr = globalThis.GoldQrSwarm.mountGoldQrSwarm(canvas, {
        value: payload,
        size: drawSize, logoSize: modules ? 0.31 * (cell * modules) / drawSize : 0.22, showLogo: true, shown: false,
        paper: getComputedStyle(wifiQr).backgroundColor || "#ffffff",
        labels: { label: SiteCopy.t("Wi-Fi QR code") },
      });
      // The swarm sizes its backing store to size x devicePixelRatio, then sets the width attribute back to size.
      // On a 3x phone the drawing then overflows the canvas and the code cannot be scanned, so the store is sized again here.
      const dpr = Math.max(1, window.devicePixelRatio || 1);
      canvas.width = canvas.height = Math.round(drawSize * dpr);
      fit();
      qr.update({ shown: true }); // Reduced motion is handled by the component: it settles without the swarm.
    };
    if (globalThis.GoldQrSwarm) return mount();
    loadSwarm().then(mount, () => { qrRequested = false; canvas.closest(".wifi-qr-fit")?.remove(); canvas.remove(); });
  };
  if (!WIFI.ssid) wifiQr.remove();

  const newKey = () => (globalThis.crypto && crypto.randomUUID ? crypto.randomUUID() : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`);
  // The same request as the older public runtime (profile.js), with an idempotency key. A lead the Worker didn't answer
  // keeps its key and is sent again by the next Get Wi-Fi; the same details sent again in a visit make no new lead (job 7:
  // each Get Wi-Fi made another).
  let key, keyFor, sent;
  const post = (form, k, values) => fetch(`/api/wifi-forms/${encodeURIComponent(form)}/leads`, {
    method: "POST", credentials: "omit", headers: { "content-type": "application/json" }, body: JSON.stringify({ idempotencyKey: k, values }),
  });
  const submitLead = () => {
    const values = Object.fromEntries(WIFI_FIELDS.map((f) => [f.key, f.tidy(f.input.value)]));
    const v = JSON.stringify(values);
    if (v == sent) return;
    if (v != keyFor) { key = newKey(); keyFor = v; }
    post(WIFI.formId, key, values).then((r) => { if (r.ok) sent = v; }, () => {
      try { localStorage.setItem(UNSENT, JSON.stringify([WIFI.formId, key, values])); } catch { /* storage is optional */ }
    });
  };
  // A lead the phone could not send (no connection) waits in this browser, with its key, and goes once the phone is
  // online again, in this visit or the next one (job 7 product call 2). The Worker's answer ends the wait; a 5xx keeps it.
  const UNSENT = "nextap-wifi-lead";
  const resend = () => {
    try {
      const [form, k, values] = JSON.parse(localStorage.getItem(UNSENT));
      post(form, k, values).then((r) => { if (r.status < 500) localStorage.removeItem(UNSENT); }, () => {});
    } catch { /* nothing waits */ }
  };
  addEventListener("online", resend);
  resend();

  // The window is as tall as the side it shows, between 280px and 600px (or the screen less 96px): a short form no
  // longer leaves an empty band under Get Wi-Fi, and a long one scrolls inside its side (owner, Dec 14). It takes its
  // height as it opens (morph-dialog.js calls _fit before it reads the boxes), and the other side's height when the
  // card turns edge-on (240ms, as the faces swap), where the change cannot be seen.
  const fitWifi = (flipped) => {
    const face = wifiSheet.querySelector(flipped ? ".wifi-back" : ".wifi-front");
    face.style.bottom = "auto";   // its own content's height, for one read
    wifiSheet.style.height = Math.min(Math.max(face.offsetHeight, 280), 600, innerHeight - 96) + "px";
    face.style.bottom = "";
  };
  wifiDlg._fit = () => fitWifi(wifiSheet.classList.contains("is-flipped"));

  const showDetails = () => {
    showQr();
    wifiSheet.classList.add("is-flipped");
    setTimeout(fitWifi, 240, 1);
  };
  // With no visitor fields there is nothing to submit: the button shows the network details straight away.
  if (WIFI_FIELDS.length === 0) {
    wifiFields.hidden = true;
  }

  wifiQa.addEventListener("click", (e) => e.preventDefault());
  // The window flips at once, like the prototype. The lead is sent in the background (submitLead), and never changes what
  // the visitor sees.
  wifiForm.addEventListener("submit", (e) => {
    e.preventDefault();
    if (WIFI_FIELDS.length === 0) return showDetails();
    const wrong = WIFI_FIELDS.filter((f) => !f.ok);
    if (wrong.length) {
      WIFI_FIELDS.forEach((f) => showHint(f, wrong.includes(f)));
      wrong[0].input.focus();
      return;
    }
    showDetails();
    // the details are remembered in this browser only, for the cart and the next visit
    try {
      const latest = readGuest();
      WIFI_FIELDS.forEach((f) => { const value = f.tidy(f.input.value); if (guestKey(f) && value) latest[guestKey(f)] = value; });
      localStorage.setItem(GUEST_KEY, JSON.stringify(latest));
    } catch { /* storage is optional */ }
    submitLead();
  });
  // closing the window shows the form again
  wifiDlg.addEventListener("close", () => wifiSheet.classList.remove("is-flipped"));
  // Only the code's side turns on a tap, back to the form, and only above the QR code's bottom edge: the network name,
  // the password and the copy buttons below never do, so copying cannot flip it by accident. The form's side turns only
  // with Get Wi-Fi, every time, even with the details already filled in (owner). One box read, at the tap.
  wifiSheet.querySelector(".wifi-card").addEventListener("click", (e) => {
    if (!wifiSheet.classList.contains("is-flipped") || e.target.closest("button, a")) return;
    // a tap that just misses the X is taken as a missed close and never flips the card (within 40px of its centre)
    const x = wifiSheet.querySelector(".wifi-back .sheet-close").getBoundingClientRect();
    if (Math.hypot(e.clientX - x.left - x.width / 2, e.clientY - x.top - x.height / 2) < x.width * 1.25) return;
    if (e.clientY < wifiQr.getBoundingClientRect().bottom) { wifiSheet.classList.remove("is-flipped"); setTimeout(fitWifi, 240); }
  });
  document.getElementById("wifi-ssid").textContent = WIFI.ssid;
  document.getElementById("wifi-copy-name").addEventListener("click", (e) => copyText(WIFI.ssid, e.currentTarget));
  const passCopy = document.getElementById("wifi-copy-pass");
  if (WIFI.pass) {
    document.getElementById("wifi-pass").textContent = WIFI.pass;
    passCopy.addEventListener("click", (e) => copyText(WIFI.pass, e.currentTarget));
  } else {
    passCopy.closest(".wifi-row").remove();
  }
})();
