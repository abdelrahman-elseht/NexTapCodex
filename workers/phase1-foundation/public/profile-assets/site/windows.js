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

  const dataBlock = document.getElementById("nextap-site-data");
  const page = (dataBlock && JSON.parse(dataBlock.textContent).page) || {};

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
  const WIFI_FIELDS = (wifi.formEnabled === false ? [] : wifi.fields).map((f) => ({
    id: `wf-${f.name}`, key: f.name, label: f.label, required: f.required,
    type: f.type === "phone" ? "tel" : f.type,
    check: f.type === "phone" ? (v) => v.replace(/\D/g, "").length >= 10 : (v) => v.trim().length > 0,
  }));
  const WIFI = { slug: wifi.slug, ssid: wifi.ssid, pass: wifi.password || "", qrDataUrl: wifi.qrDataUrl || "" };

  function wifiPlaceholder(f) {
    if (f.type === "tel") return "01XXXXXXXXX";
    // Owner-made fields have generated keys, so the label decides the hint as well.
    if (/insta/i.test(f.key + " " + f.label)) return "instagram.com/yourname";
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
    span.textContent = f.label;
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

  // The QR library (MIT, qrcode-generator) loads only when the Wi-Fi window is used and the page has no QR image
  let qrLib = null;
  const loadQr = () => qrLib || (qrLib = new Promise((resolve, reject) => {
    const s = document.createElement("script");
    s.src = "/profile-assets/site/assets/vendor/qrcode-generator.js";
    s.onload = () => resolve();
    s.onerror = () => { qrLib = null; reject(new Error("QR library did not load")); };
    document.head.append(s);
  }));
  const escapeWifi = (s) => s.replace(/[\\;,:"]/g, "\\$&");
  const showQr = async () => {
    if (wifiQr.childElementCount) return;
    if (/^data:image\/(?:png|svg\+xml);base64,[A-Za-z0-9+/=]+$/.test(WIFI.qrDataUrl)) {
      const img = document.createElement("img");
      img.src = WIFI.qrDataUrl;
      img.alt = SiteCopy.t("Wi-Fi network QR code");
      wifiQr.append(img);
      return;
    }
    await loadQr();
    const qr = qrcode(0, "M");
    const auth = WIFI.pass ? `WIFI:T:WPA;S:${escapeWifi(WIFI.ssid)};P:${escapeWifi(WIFI.pass)};;` : `WIFI:T:nopass;S:${escapeWifi(WIFI.ssid)};;`;
    qr.addData(auth);
    qr.make();
    wifiQr.innerHTML = qr.createSvgTag({ cellSize: 4, margin: 8 });
  };

  let idempotencyKey = "";
  const newKey = () => (globalThis.crypto && crypto.randomUUID ? crypto.randomUUID() : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`);
  const wifiError = document.createElement("p");
  wifiError.className = "wifi-error";
  wifiError.setAttribute("role", "alert");
  wifiError.hidden = true;
  wifiForm.insertBefore(wifiError, wifiGet);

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
    document.getElementById("wifi-ssid").textContent = WIFI.ssid;
    const passRow = document.getElementById("wifi-copy-pass").closest(".wifi-row");
    if (WIFI.pass) document.getElementById("wifi-pass").textContent = WIFI.pass;
    else passRow.remove();
    showQr().catch(() => {});
    wifiSheet.classList.add("is-flipped");
  };
  // With no visitor fields there is nothing to submit: the button shows the network details straight away.
  if (WIFI_FIELDS.length === 0) {
    wifiFields.hidden = true;
    wifiGet.disabled = false;
  }

  wifiQa.addEventListener("click", (e) => { e.preventDefault(); if (!WIFI.qrDataUrl) loadQr().catch(() => {}); });
  wifiForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (WIFI_FIELDS.length === 0) return showDetails();
    if (!wifiValid()) return;
    wifiError.hidden = true;
    wifiGet.disabled = true;
    try {
      await submitLead();
      showDetails();
    } catch (_) {
      wifiError.textContent = SiteCopy.t("We could not submit the form. Your entries are still here; please try again.");
      wifiError.hidden = false;
    } finally {
      wifiGet.disabled = !wifiValid();
    }
  });
  // closing the window shows the form again
  wifiDlg.addEventListener("close", () => wifiSheet.classList.remove("is-flipped"));
  document.getElementById("wifi-copy-name").addEventListener("click", (e) => copyText(WIFI.ssid, e.currentTarget));
  const passCopy = document.getElementById("wifi-copy-pass");
  if (WIFI.pass) passCopy.addEventListener("click", (e) => copyText(WIFI.pass, e.currentTarget));
})();
