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
  globalThis.SiteWifiPayload = Object.freeze({ build: wifiPayload });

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
  const WIFI = { formId: wifi.formId, ssid: wifi.ssid, pass: wifi.password || "" };
  const WIFI_QR_SCRIPT = "/profile-assets/site/assets/vendor/gold-qr-swarm.js";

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

  // The gold QR script loads once, when the details side first shows. The canvas label stays generic: the payload holds the password.
  let qrRequested = false;
  const showQr = () => {
    if (qrRequested) return;
    qrRequested = true;
    const canvas = document.createElement("canvas");
    canvas.style.display = "block";
    wifiQr.append(canvas);
    const mount = () => {
      const qr = globalThis.GoldQrSwarm.mountGoldQrSwarm(canvas, {
        value: globalThis.SiteWifiPayload.build(WIFI.ssid, WIFI.pass),
        size: 176, logoSize: 0.22, showLogo: true, shown: false,
        labels: { label: SiteCopy.t("Wi-Fi QR code") },
      });
      qr.update({ shown: true }); // Reduced motion is handled by the component: it settles without the swarm.
    };
    if (globalThis.GoldQrSwarm) return mount();
    const script = document.createElement("script");
    script.src = WIFI_QR_SCRIPT;
    script.onload = mount;
    script.onerror = () => { qrRequested = false; canvas.remove(); };
    document.head.append(script);
  };
  if (!WIFI.ssid) wifiQr.remove();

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
    showQr();
    wifiSheet.classList.add("is-flipped");
  };
  // With no visitor fields there is nothing to submit: the button shows the network details straight away.
  if (WIFI_FIELDS.length === 0) {
    wifiFields.hidden = true;
    wifiGet.disabled = false;
  }

  wifiQa.addEventListener("click", (e) => e.preventDefault());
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
