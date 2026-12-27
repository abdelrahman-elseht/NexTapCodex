// Owns finding a time zone by its city: the list the browser knows, the Arabic names of common cities, the search and the
// time there now. Excludes storing the choice (editors/hours-days.ts withTimezone).
import type { Locale } from "../copy";

const CITIES_AR: Record<string, string> = {
  "Africa/Cairo": "القاهرة", "Asia/Riyadh": "الرياض", "Asia/Dubai": "دبي", "Asia/Qatar": "الدوحة", "Asia/Kuwait": "الكويت", "Asia/Bahrain": "المنامة",
  "Asia/Muscat": "مسقط", "Asia/Amman": "عمّان", "Asia/Beirut": "بيروت", "Asia/Damascus": "دمشق", "Asia/Baghdad": "بغداد", "Asia/Jerusalem": "القدس",
  "Asia/Gaza": "غزة", "Asia/Hebron": "الخليل", "Asia/Aden": "عدن", "Africa/Khartoum": "الخرطوم", "Africa/Tripoli": "طرابلس", "Africa/Tunis": "تونس",
  "Africa/Algiers": "الجزائر", "Africa/Casablanca": "الدار البيضاء", "Africa/Mogadishu": "مقديشو", "Africa/Djibouti": "جيبوتي", "Africa/Nouakchott": "نواكشوط",
  "Europe/Istanbul": "إسطنبول", "Europe/London": "لندن", "Europe/Paris": "باريس", "Europe/Berlin": "برلين", "Europe/Madrid": "مدريد", "Europe/Rome": "روما",
  "America/New_York": "نيويورك", "America/Los_Angeles": "لوس أنجلوس", "Asia/Karachi": "كراتشي", "Asia/Kolkata": "كلكتا", "Asia/Kuala_Lumpur": "كوالالمبور",
};

/** Shown before anything is typed: where most NexTap pages are. */
const COMMON = ["Africa/Cairo", "Asia/Riyadh", "Asia/Dubai", "Asia/Kuwait", "Asia/Qatar", "Asia/Amman", "Asia/Beirut", "Europe/London"];

export function allZones(current: string): string[] {
  const known = typeof Intl.supportedValuesOf === "function" ? Intl.supportedValuesOf("timeZone") : COMMON;
  // The browser's list leaves UTC out, and a page set to it must be able to go back.
  return [...new Set([current, ...known, "UTC"])];
}

export function cityName(zone: string, locale: Locale): string {
  if (locale === "ar" && CITIES_AR[zone]) return CITIES_AR[zone];
  return zone.split("/").at(-1)!.replace(/_/g, " ");
}

const fold = (text: string) => text.toLowerCase().replace(/[أإآ]/g, "ا").replace(/ة/g, "ه").replace(/ى/g, "ي").replace(/[ًٌٍَُِّْ]/g, "").replace(/_/g, " ").trim();

/** Zones whose city (in either language) or region holds what was typed, cities that start with it first. */
export function findZones(query: string, current: string): string[] {
  const typed = fold(query);
  if (!typed) return [current, ...COMMON.filter((zone) => zone !== current)];
  const scored = allZones(current).flatMap((zone) => {
    const names = [fold(cityName(zone, "en")), fold(CITIES_AR[zone] ?? "")].filter(Boolean);
    const score = names.some((name) => name.startsWith(typed)) ? 0 : names.some((name) => name.includes(typed)) || fold(zone).includes(typed) ? 1 : null;
    return score === null ? [] : [{ zone, score }];
  });
  return scored.sort((a, b) => a.score - b.score).slice(0, 30).map((entry) => entry.zone);
}

export function timeIn(zone: string, locale: Locale): string {
  try {
    return new Intl.DateTimeFormat(locale === "ar" ? "ar-EG-u-nu-latn" : "en-US", { hour: "numeric", minute: "2-digit", timeZone: zone }).format(new Date());
  } catch {
    return "";
  }
}
