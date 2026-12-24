// What Help remembers on this phone: per business and page, the lesson left midway; for the whole phone, the screens whose
// page tour was already offered. Step numbers and ids only, never guest or product data. Blocked or full storage means no resume and no error.
import { helpKey } from "../key";

export interface Resume { topicId: string; step: number; checkpoint: number }
interface Saved { v: 1; resume?: Resume }

function read(businessId: string, pageId: string): Saved {
  try {
    const saved = JSON.parse(window.localStorage.getItem(helpKey(businessId, pageId)) ?? "null") as Saved | null;
    return saved?.v === 1 ? saved : { v: 1 };
  } catch { return { v: 1 }; }
}

function write(businessId: string, pageId: string, saved: Saved) {
  try {
    if (!saved.resume) window.localStorage.removeItem(helpKey(businessId, pageId));
    else window.localStorage.setItem(helpKey(businessId, pageId), JSON.stringify(saved));
  } catch { /* private mode or blocked storage: nothing is remembered */ }
}

export function readResume(businessId: string, pageId: string): Resume | null {
  const resume = read(businessId, pageId).resume;
  return resume && typeof resume.topicId === "string" && Number.isInteger(resume.step) && resume.step >= 0
    && Number.isInteger(resume.checkpoint) && resume.checkpoint >= 0 ? resume : null;
}

export function saveResume(businessId: string, pageId: string, resume: Resume | null) {
  write(businessId, pageId, { v: 1, ...(resume ? { resume } : {}) });
}

/** Screens whose tour was offered on this phone, for every business on it: an owner is not asked twice. */
const OFFERED = "nextap.help.v1.tours-offered";

/** Screens whose tour was opened since the app started: nothing is offered there any more, whoever started it. */
const taken = new Set<string>();
export const tourTaken = (screen: string) => taken.has(screen);
export function takeTour(screen: string) {
  taken.add(screen);
  markTourOffered(screen);
}

/** The list, or null when the phone cannot remember (private mode, blocked or unreadable storage): then nothing is offered. */
export function offeredTours(): string[] | null {
  try {
    const saved = JSON.parse(window.localStorage.getItem(OFFERED) ?? "[]") as unknown;
    return Array.isArray(saved) ? saved as string[] : [];
  } catch { return null; }
}

/** False when it could not be written, so the offer is not shown again and again. */
export function markTourOffered(screen: string): boolean {
  const offered = offeredTours();
  if (!offered) return false;
  try {
    if (!offered.includes(screen)) window.localStorage.setItem(OFFERED, JSON.stringify([...offered, screen]));
    return true;
  } catch { return false; }
}
