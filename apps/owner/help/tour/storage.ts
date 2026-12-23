// What Help remembers on this phone, per business and page: the lesson left midway and the page tours already offered.
// Step numbers and ids only, never guest or product data. Blocked or full storage means no resume and no error.
import { helpKey } from "../key";

export interface Resume { topicId: string; step: number; checkpoint: number }
interface Saved { v: 1; resume?: Resume; toursOffered?: string[] }

function read(businessId: string, pageId: string): Saved {
  try {
    const saved = JSON.parse(window.localStorage.getItem(helpKey(businessId, pageId)) ?? "null") as Saved | null;
    return saved?.v === 1 ? saved : { v: 1 };
  } catch { return { v: 1 }; }
}

function write(businessId: string, pageId: string, saved: Saved) {
  try {
    if (!saved.resume && !saved.toursOffered?.length) window.localStorage.removeItem(helpKey(businessId, pageId));
    else window.localStorage.setItem(helpKey(businessId, pageId), JSON.stringify(saved));
  } catch { /* private mode or blocked storage: nothing is remembered */ }
}

export function readResume(businessId: string, pageId: string): Resume | null {
  const resume = read(businessId, pageId).resume;
  return resume && typeof resume.topicId === "string" && Number.isInteger(resume.step) && resume.step >= 0
    && Number.isInteger(resume.checkpoint) && resume.checkpoint >= 0 ? resume : null;
}

export function saveResume(businessId: string, pageId: string, resume: Resume | null) {
  const { toursOffered } = read(businessId, pageId);
  write(businessId, pageId, { v: 1, ...(resume ? { resume } : {}), ...(toursOffered ? { toursOffered } : {}) });
}

export const tourOffered = (businessId: string, pageId: string, screen: string) => Boolean(read(businessId, pageId).toursOffered?.includes(screen));

export function markTourOffered(businessId: string, pageId: string, screen: string) {
  const saved = read(businessId, pageId);
  if (!saved.toursOffered?.includes(screen)) write(businessId, pageId, { ...saved, toursOffered: [...(saved.toursOffered ?? []), screen] });
}
