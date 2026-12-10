// Page values the site scripts read from the embedded site data block: business name, WhatsApp and phone for "Book now", the Vodafone Cash number, the Wi-Fi access settings, and the About text for the empty cart.
// Owns the mapping from BusinessProfileViewModel only. Excludes catalog data (site-data-fixture.ts), markup (site-profile-*.ts) and the browser code that reads it.
import type { BusinessProfileViewModel, WifiVisitorViewModel } from "../profile-view-model";
import { isWifiQrSvg } from "../profile-wifi-qr";

export interface SitePageData {
  businessName: string;
  /** International digits for wa.me links (no plus sign); null when the page has no WhatsApp number. */
  whatsappNumber: string | null;
  /** Trimmed phone number for the tel: fallback of "Book now"; empty when none. */
  phone: string;
  /** Vodafone Cash wallet number; null hides the Vodafone window. */
  vodafoneCash: string | null;
  /** Wi-Fi lead form and network details; null hides the Wi-Fi window. */
  wifi: WifiVisitorViewModel | null;
  /** The About text as one line, shown under the empty cart; empty when the page has none. */
  aboutText: string;
}

const waMeNumber = /wa\.me\/\+?(\d+)/;
const plainNumber = /^\+?(\d+)$/;

function siteWifiData(wifi: WifiVisitorViewModel | undefined): WifiVisitorViewModel | null {
  if (!wifi) return null;
  const { slug, formId, skipEnabled, ssid, password, fields, formEnabled, qrSvg } = wifi;
  return {
    slug, skipEnabled, ssid, fields,
    ...(formId === undefined ? {} : { formId }),
    ...(password === undefined ? {} : { password }),
    ...(formEnabled === undefined ? {} : { formEnabled }),
    ...(isWifiQrSvg(qrSvg) ? { qrSvg } : {}),
  };
}

export function sitePageData(model: BusinessProfileViewModel): SitePageData {
  const whatsapp = (model.contact.whatsapp ?? "").trim();
  const number = waMeNumber.exec(whatsapp)?.[1] ?? plainNumber.exec(whatsapp)?.[1] ?? null;
  return {
    businessName: model.businessName,
    whatsappNumber: number,
    phone: model.contact.phone.trim(),
    vodafoneCash: model.vodafoneCash?.number ?? null,
    wifi: siteWifiData(model.wifi),
    aboutText: model.about.body.split(/\n\s*\n/).map((paragraph) => paragraph.trim()).filter(Boolean).join(" "),
  };
}
