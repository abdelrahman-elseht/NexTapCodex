/* Payment and Wi-Fi windows (the same morphing dialog as the item window).
   Vodafone Cash builds the USSD code from the amount. Wi-Fi asks for the details the business chooses (page.wifi.fields),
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

  // ---------- Vodafone Cash ----------
  const vfDlg = document.getElementById("vf-sheet");
  const VF_NUMBER = page.vodafoneCash || "";
  if (!VF_NUMBER) {
    if (vfDlg) vfDlg.remove();
  } else {
    const vfAmount = document.getElementById("vf-amount");
    const vfCode = document.getElementById("vf-code");
    const vfDial = document.getElementById("vf-dial");
    const vfCopy = document.getElementById("vf-copy");

    const vfUpdate = () => {
      const digits = vfAmount.value.replace(/\D/g, "").slice(0, 5);
      vfAmount.value = digits;
      const amount = parseInt(digits, 10);
      const ok = amount >= 1;
      vfCode.textContent = ok ? `*9*7*${VF_NUMBER}*${amount}#` : `*9*7*${VF_NUMBER}*…#`;
      vfCode.classList.toggle("is-empty", !ok);
      vfDial.disabled = !ok;
      vfCopy.disabled = !ok;
    };
    vfAmount.addEventListener("input", vfUpdate);
    vfDial.addEventListener("click", () => { window.location.href = "tel:" + encodeURIComponent(vfCode.textContent); });
    vfCopy.addEventListener("click", () => copyText(vfCode.textContent, vfCopy));
    vfUpdate();
  }

  // ---------- Wi-Fi ----------
  const wifiDlg = document.getElementById("wifi-sheet");
  const wifi = page.wifi;
  if (!wifi || !wifi.slug || !Array.isArray(wifi.fields)) {
    if (wifiDlg) wifiDlg.remove();
    return;
  }
  // The business decides which fields it asks for (page.wifi.fields). Phone numbers need ten digits; other required fields need a value.
  // Owner-made fields have generated keys, so the label decides whether a field is the Instagram link.
  const isInstagramField = (f) => /insta/i.test(f.name + " " + f.label);
  const WIFI_FIELDS = (wifi.formEnabled === false ? [] : wifi.fields).map((f) => ({
    id: `wf-${f.name}`, key: f.name, label: f.label, required: f.required,
    type: f.type === "phone" ? "tel" : isInstagramField(f) ? "url" : f.type,
    check: f.type === "phone" ? (v) => v.replace(/\D/g, "").length >= 10 : (v) => v.trim().length > 0,
  }));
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
    if (f.type === "tel") return "01XXXXXXXXX";
    if (isInstagramField(f)) return SiteCopy.t("instagram.com/yourname");
    return /name|اسم/i.test(f.key + " " + f.label) ? SiteCopy.t("Your name") : "";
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
    input.maxLength = 500;
    input.autocomplete = "off";
    input.required = f.required;
    input.placeholder = wifiPlaceholder(f); // prototype hints: "Your name", "01XXXXXXXXX", "instagram.com/yourname"
    label.append(span, input);
    wifiFields.append(label);
  });
  const fieldInput = (f) => document.getElementById(f.id);
  const wifiValid = () => WIFI_FIELDS.every((f) => !f.required || f.check(fieldInput(f).value));
  wifiGet.disabled = !wifiValid();
  wifiForm.addEventListener("input", () => { wifiGet.disabled = !wifiValid(); });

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

  let idempotencyKey = "";
  const newKey = () => (globalThis.crypto && crypto.randomUUID ? crypto.randomUUID() : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`);
  // The same request as the older public runtime (profile.js): one lead per form, retried with the same idempotency key.
  const submitLead = async () => {
    const values = Object.fromEntries(WIFI_FIELDS.map((f) => [f.key, fieldInput(f).value]));
    if (!idempotencyKey) idempotencyKey = newKey();
    const response = await fetch(`/api/wifi-forms/${encodeURIComponent(WIFI.formId)}/leads`, {
      method: "POST", credentials: "omit", headers: { "content-type": "application/json" },
      body: JSON.stringify({ idempotencyKey, values }),
    });
    if (!response.ok) throw new Error("Wi-Fi lead was not accepted");
    idempotencyKey = "";
  };

  const showDetails = () => {
    showQr();
    wifiSheet.classList.add("is-flipped");
  };
  // With no visitor fields there is nothing to submit: the button shows the network details straight away.
  if (WIFI_FIELDS.length === 0) {
    wifiFields.hidden = true;
    wifiGet.disabled = false;
  }

  wifiQa.addEventListener("click", (e) => e.preventDefault());
  // The window flips at once, like the prototype. The lead is sent in the background: a failed request keeps its
  // idempotency key, so the next Get Wi-Fi retries it, and it never changes what the visitor sees.
  wifiForm.addEventListener("submit", (e) => {
    e.preventDefault();
    if (WIFI_FIELDS.length === 0) return showDetails();
    if (!wifiValid()) return;
    showDetails();
    submitLead().catch(() => {});
  });
  // closing the window shows the form again
  wifiDlg.addEventListener("close", () => wifiSheet.classList.remove("is-flipped"));
  // A tap on the card flips it, like a real card: the code's side back to the form, and the form back to the
  // code once the visitor has got it. Taps on the fields, Get Wi-Fi, the copy buttons and the X keep their own jobs.
  // On the code's side only the part down to the QR code's bottom edge flips it: the network name, the password and the
  // copy buttons below never do, so copying cannot flip the card by accident (owner). One box read, at the tap.
  let shownOnce = false;
  wifiForm.addEventListener("submit", () => { shownOnce = wifiSheet.classList.contains("is-flipped"); });
  wifiSheet.querySelector(".wifi-card").addEventListener("click", (e) => {
    if (e.target.closest("button, input, select, textarea, label, a")) return;
    // a tap that just misses the X never flips the card: within 40px of its centre it is taken as a missed close (owner)
    const flipped = wifiSheet.classList.contains("is-flipped");
    const x = e.currentTarget.querySelector(flipped ? ".wifi-back .sheet-close" : ".wifi-front .sheet-close")?.getBoundingClientRect();
    if (x && Math.hypot(e.clientX - x.left - x.width / 2, e.clientY - x.top - x.height / 2) < x.width * 1.25) return;
    if (flipped) {
      if (e.clientY >= wifiQr.getBoundingClientRect().bottom) return;
      shownOnce = true;
      wifiSheet.classList.remove("is-flipped");
    } else if (shownOnce || WIFI_FIELDS.length === 0) showDetails();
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
