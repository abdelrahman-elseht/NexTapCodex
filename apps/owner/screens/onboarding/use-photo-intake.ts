// Owns the setup's photo uploads: four tiles (social screenshots, logo, cover, menu photos), uploading the logo and cover, and the AI
// reading that starts by itself as photos arrive (tier 3 and up): the screenshots give the page fields and, with the logo's colours, the
// style suggestions and service cards; the menu photos give the menu's rows. Each photo's status moves as it is read. Below tier 3 the
// logo and cover still save and nothing is read. After a reload the tiles come back from what the Worker kept (`restored`: each photo's name and status, no file),
// so the owner still sees what was read; those photos are never read again. With `manual` (the new setup) nothing is read until `read()` is called, once per press, and only what was added since:
// new screenshots for the page details (the style suggestions, judged from the screenshots together, are asked once) and new menu photos (menu-parts.ts). A re-read (a page added) uploads only the new photos: the Worker keeps the earlier ones a few
// hours and is sent their hashes (api.ts readMenuPhotos). Excludes the draft and progress (setup/reading.tsx receives the results) and the layout (setup/screens/send.tsx).
import { useCallback, useEffect, useRef, useState } from "react";
import { logoColoursOf } from "@/workers/phase1-foundation/src/browser-media/logo-colours-canvas";
import { restoredItem } from "./resume";
import { joinMenu, planMenuRead, type MenuPart } from "./menu-parts";
import { menuReadingImages, PROFILE_IMAGES, readMenuPhotos, readingImage, readProfile, suggestTemplates, type MenuReading } from "./api";
import { profileImageOf, uploadSlotPhoto } from "./upload-photo";
import type { ProfileImage } from "@/apps/owner/screens/live-editor/profile-model";
import type { BrandSuggestion, PhotoState, ProfileReading, ReadingImage, ResumePhotos } from "./types";

/** A tile row. `file` is null for a photo restored after a reload (only its name and status were kept); it has no thumbnail (`url` is empty) and is never read again. */
export type PhotoItem = { id: string; name: string; file: File | null; url: string; state: PhotoState; rows?: number | undefined; reason?: "unreadable" | "unrelated" | "nothing" | "logoPicked" | "coverPicked" | undefined };
export type IntakePhase = "idle" | "reading" | "done" | "failed";
export type IntakeResult = { reading: ProfileReading | null; suggestion: BrandSuggestion | null };

type Options = {
  businessId: string; pageId: string; businessAlt: string; ai: boolean;
  /** Whether the page will be written Arabic first with English second (a fresh page: fields.ts `withBilingualPage`): the brand route then writes the About and buttons that way. */
  arabicFirst?: boolean | undefined;
  /** The tiles as the Worker kept them before a reload. */
  restored?: ResumePhotos | undefined;
  /** Read only when `read()` is called, not as photos arrive: one reading per press, however the photos were picked. */
  manual?: boolean | undefined;
  onLogo: (image: ProfileImage) => void; onCover: (image: ProfileImage) => void;
  onResult: (result: IntakeResult) => void; onMenu: (reading: MenuReading | null) => void;
};

/** Wait a moment after the last photo so a burst of picks is one reading. */
const SETTLE_MS = 700;
let counter = 0;
const itemOf = (file: File, state: PhotoState): PhotoItem => ({ id: `p${++counter}`, name: file.name, file, url: URL.createObjectURL(file), state });
const menuKeyOf = (items: PhotoItem[]) => items.map((item) => item.id).join(",");
const socialKeyOf = (items: PhotoItem[], logo: PhotoItem | null) => `${menuKeyOf(items)}|${logo?.state === "ready" ? logo.id : ""}`;
/** What a pressed reading has covered. The logo counts only while it is all there is: beside screenshots, a new logo (the owner's, or one the reader
 * picked out of a screenshot) must not send the same screenshots again, and its colours are read on the phone anyway. */
export const pressedSocialKeyOf = (items: PhotoItem[], logo: PhotoItem | null): string => (items.length ? menuKeyOf(items) : logo?.state === "ready" ? `logo:${logo.id}` : "");
/** Photos are as good as being read from the moment they are added: they wait out a settling moment, then a reading starts on their key. Until then Continue stays off. */
export const photosWaiting = (input: { ai: boolean; count: number; key: string; started: string }): boolean => input.ai && input.count > 0 && input.key !== input.started;
const patch = (items: PhotoItem[], id: string, change: Partial<PhotoItem>) => items.map((item) => (item.id === id ? { ...item, ...change } : item));

/** Each screenshot's status once the profile reading is back. When photos were sent and no reading came back (AI off, network, timeout) they are `failed`, never "added":
 * the owner must see nothing was read. A photo that was not sent (past the reading limit) stays as added; one that would not open stays unusable. */
export function settleSocialPhotos(items: PhotoItem[], sent: PhotoItem[], reading: ProfileReading | null, readingFailed: boolean, has: { logo: boolean; cover: boolean }): PhotoItem[] {
  const usedIndexes = new Set<number>();
  for (const field of Object.values(reading?.fields ?? {})) if (field?.source) usedIndexes.add(field.source.imageIndex);
  const logoPick = reading?.logoCandidate?.imageIndex;
  const coverPick = reading?.coverCandidate?.imageIndex;
  if (logoPick !== undefined) usedIndexes.add(logoPick);
  if (coverPick !== undefined) usedIndexes.add(coverPick);
  return items.map((item) => {
    const index = sent.findIndex((entry) => entry.id === item.id);
    if (item.state === "unusable" || !item.file) return item;
    if (index >= 0 && !reading && readingFailed) return { ...item, state: "failed" as const, reason: undefined };
    if (index < 0 || !reading) return { ...item, state: "ready" as const };
    const skippedWhy = reading.skipped?.find((entry) => entry.imageIndex === index)?.reason;
    if (skippedWhy) return { ...item, state: "unusable" as const, reason: skippedWhy === "unrelated_photo" ? "unrelated" as const : "unreadable" as const };
    if (!usedIndexes.has(index)) return { ...item, state: "unusable" as const, reason: "nothing" as const };
    return { ...item, state: "used" as const, ...(index === logoPick && !has.logo ? { reason: "logoPicked" as const } : index === coverPick && !has.cover ? { reason: "coverPicked" as const } : {}) };
  });
}

export function usePhotoIntake({ businessId, pageId, businessAlt, ai, arabicFirst = false, restored, manual = false, onLogo, onCover, onResult, onMenu }: Options) {
  const keyOfSocial = manual ? pressedSocialKeyOf : socialKeyOf;
  const [social, setSocial] = useState<PhotoItem[]>(() => (restored?.social ?? []).map((photo, index) => restoredItem(photo, `restored-social-${index}`)));
  const [menu, setMenu] = useState<PhotoItem[]>(() => (restored?.menu ?? []).map((photo, index) => restoredItem(photo, `restored-menu-${index}`)));
  const [logo, setLogo] = useState<PhotoItem | null>(() => (restored?.logo ? restoredItem(restored.logo, "restored-logo") : null));
  const [cover, setCover] = useState<PhotoItem | null>(() => (restored?.cover ? restoredItem(restored.cover, "restored-cover") : null));
  const [phase, setPhase] = useState<IntakePhase>("idle");
  const [menuPhase, setMenuPhase] = useState<IntakePhase>("idle");
  const colours = useRef<string[]>([]);
  // Each menu photo's reading copies, made once (a weak phone redraws nothing on a re-read), and the hashes the Worker was sent, so a re-read uploads only new photos (plan item 1).
  const prepared = useRef(new Map<string, ReadingImage>());
  const sentHashes = useRef(new Set<string>());
  // `manual` only: the screenshots whose page details came back, those the suggestions were judged from, and the menu readings so far.
  const detailed = useRef(new Set<string>());
  const suggested = useRef(new Set<string>());
  const parts = useRef<MenuPart[]>([]);
  const urls = useRef<string[]>([]);
  const alive = useRef(true);
  const latest = useRef({ social, menu, logo, cover });
  latest.current = { social, menu, logo, cover };
  const callbacks = useRef({ onLogo, onCover, onResult, onMenu });
  callbacks.current = { onLogo, onCover, onResult, onMenu };
  // The name only words a photo's alt text, so a name that changes while photos are being read must not start every reading again.
  const alt = useRef(businessAlt);
  alt.current = businessAlt;
  const arabic = useRef(arabicFirst);
  arabic.current = arabicFirst;
  // The photos each reading started on (the key of the list), so photos still waiting out the settling moment count as being read.
  const [startedSocial, setStartedSocial] = useState(() => keyOfSocial(social, logo));
  const [startedMenu, setStartedMenu] = useState(() => menuKeyOf(menu));
  useEffect(() => { alive.current = true; return () => { alive.current = false; urls.current.forEach((url) => URL.revokeObjectURL(url)); }; }, []);
  const track = (item: PhotoItem) => { urls.current.push(item.url); return item; };

  const addMany = useCallback((files: FileList | File[] | null, set: React.Dispatch<React.SetStateAction<PhotoItem[]>>) => {
    const added = Array.from(files ?? []).filter((file) => file.type.startsWith("image/")).map((file) => track(itemOf(file, "ready")));
    if (added.length) set((current) => [...current, ...added]);
  }, []);
  const addSocial = useCallback((files: FileList | File[] | null) => addMany(files, setSocial), [addMany]);
  const addMenu = useCallback((files: FileList | File[] | null) => addMany(files, setMenu), [addMany]);
  const removeSocial = useCallback((id: string) => setSocial((current) => current.filter((item) => item.id !== id)), []);
  const removeMenu = useCallback((id: string) => setMenu((current) => current.filter((item) => item.id !== id)), []);

  const addSingle = useCallback(async (file: File | undefined, kind: "logo" | "cover") => {
    if (!file || !file.type.startsWith("image/")) return;
    const item = track(itemOf(file, "reading"));
    const set = kind === "logo" ? setLogo : setCover;
    set(item);
    try {
      if (kind === "logo") colours.current = await logoColoursOf(file);
      const asset = await uploadSlotPhoto(businessId, pageId, file, kind);
      if (!alive.current) return;
      (kind === "logo" ? callbacks.current.onLogo : callbacks.current.onCover)(profileImageOf(asset, alt.current));
      set({ ...item, state: "ready" });
    } catch {
      if (alive.current) set({ ...item, state: "unusable", reason: "unreadable" });
    }
  }, [businessId, pageId]);
  const clearSingle = useCallback((kind: "logo" | "cover") => (kind === "logo" ? setLogo(null) : setCover(null)), []);

  /** Reads the screenshots (page fields) and, with the logo's colours, asks for the style and service suggestions. */
  const readSocial = useCallback(async () => {
    const { social: shown, logo: logoItem, cover: coverItem } = latest.current;
    setStartedSocial(keyOfSocial(shown, logoItem));
    // photos restored after a reload have no file: they keep the status they had and are never sent
    const files = shown.filter((item) => item.file);
    const withColours = logoItem?.state === "ready" && colours.current.length > 0;
    if (!files.length && !withColours) return;
    // Pressed: a screenshot whose details came back is not sent for them again, and the suggestions are not asked again
    // while a screenshot they were judged from is still here (one restored after a reload counts).
    const fresh = manual ? files.filter((item) => !detailed.current.has(item.id)) : files;
    const picked = fresh.slice(0, Math.max(0, PROFILE_IMAGES - (files.length - fresh.length)));
    const suggest = !manual || !shown.some((item) => suggested.current.has(item.id) || (!item.file && item.state !== "unusable"));
    if (!picked.length && !suggest) return;
    setPhase("reading");
    const marked = new Set((manual ? picked : files).map((item) => item.id));
    setSocial((current) => current.map((item) => (marked.has(item.id) ? { ...item, state: "reading", reason: undefined } : item)));
    const prepare = async (list: PhotoItem[]) => {
      const images: ReadingImage[] = [];
      const sent: PhotoItem[] = [];
      for (const [index, item] of list.entries()) {
        try { images.push(await readingImage(item.file!, index)); sent.push(item); }
        catch { if (alive.current) setSocial((current) => patch(current, item.id, { state: "unusable", reason: "unreadable" })); }
      }
      return { images, sent };
    };
    const { images, sent } = await prepare(picked);
    const judged = !suggest ? null : !manual || picked.length === Math.min(files.length, PROFILE_IMAGES) ? { images, sent } : await prepare(files.slice(0, PROFILE_IMAGES));
    const [profile, brand] = await Promise.allSettled([images.length ? readProfile(businessId, pageId, images) : Promise.resolve(null), judged ? suggestTemplates(businessId, pageId, judged.images, colours.current, arabic.current) : Promise.resolve(null)]);
    if (!alive.current) return;
    const reading = profile.status === "fulfilled" ? profile.value : null;
    const suggestion = brand.status === "fulfilled" ? brand.value : null;
    // Photos went out and no reading came back: the brand call alone can still succeed (a logo's colours need no model), so it must not hide this.
    const readingFailed = images.length > 0 && profile.status === "rejected";
    if (reading) for (const item of sent) detailed.current.add(item.id);
    if (suggestion) for (const item of judged?.sent ?? []) suggested.current.add(item.id);
    const logoPick = reading?.logoCandidate?.imageIndex;
    const coverPick = reading?.coverCandidate?.imageIndex;
    setSocial((current) => {
      const settled = settleSocialPhotos(current, sent, reading, readingFailed, { logo: Boolean(logoItem), cover: Boolean(coverItem) });
      return manual ? current.map((item, index) => (marked.has(item.id) && item.state !== "unusable" ? settled[index]! : item)) : settled;
    });
    // A screenshot the AI picked as the logo or cover fills that tile when the owner added none.
    if (reading && logoPick !== undefined && !logoItem && sent[logoPick]) void addSingle(sent[logoPick]!.file!, "logo");
    if (reading && coverPick !== undefined && !coverItem && sent[coverPick]) void addSingle(sent[coverPick]!.file!, "cover");
    // the style and services asked for and not answered is a failed reading too: it is said, and tried again alone
    const suggestionFailed = judged !== null && brand.status === "rejected";
    setPhase(readingFailed || suggestionFailed || (!reading && !suggestion) ? "failed" : "done");
    callbacks.current.onResult({ reading, suggestion });
  }, [businessId, pageId, addSingle, keyOfSocial, manual]);

  /** Reads the menu photos into rows for the menu step's review. */
  const readMenu = useCallback(async () => {
    const shown = latest.current.menu;
    setStartedMenu(menuKeyOf(shown));
    if (!shown.length) { parts.current = []; callbacks.current.onMenu(null); setMenuPhase("idle"); return; }
    // photos restored after a reload (no file) keep their status and rows; only photos added now are read
    const files = shown.filter((item) => item.file);
    if (!files.length) { setMenuPhase("idle"); return; }
    const present = files.map((item) => item.id);
    const plan = manual ? planMenuRead(parts.current, present) : null;
    const reading = (plan ? files.filter((item) => plan.send.includes(item.id)) : files).slice(0, 20);
    const deliver = (result: MenuReading | null) => callbacks.current.onMenu(result?.csv?.trim() ? result : null);
    // nothing new: a photo taken away only takes its own reading with it
    if (!reading.length) { parts.current = plan!.kept; setMenuPhase("done"); deliver(joinMenu(parts.current, present)); return; }
    setMenuPhase("reading");
    const marked = new Set((plan ? reading : files).map((item) => item.id));
    setMenu((current) => current.map((item) => (marked.has(item.id) ? { ...item, state: "reading", reason: undefined, rows: undefined } : item)));
    try {
      const missing = reading.filter((item) => !prepared.current.has(item.id));
      const largerBytes = [...prepared.current.values()].reduce((sum, image) => sum + Math.floor((image.readDataBase64?.length ?? 0) * 3 / 4), 0);
      const made = await menuReadingImages(missing.map((item) => item.file!), largerBytes);
      missing.forEach((item, index) => { if (made[index]) prepared.current.set(item.id, made[index]!); });
      const images = reading.flatMap((item) => prepared.current.get(item.id) ?? []);
      const result = await readMenuPhotos(businessId, pageId, images, sentHashes.current);
      for (const image of images) for (const hash of [image.sha256, image.readSha256]) if (hash) sentHashes.current.add(hash);
      if (!alive.current) return;
      // the findings come back in the order sent; pressed, a photo that would not open was never sent
      const sentIds = (plan ? reading.filter((item) => prepared.current.has(item.id)) : reading).map((item) => item.id);
      setMenu((current) => current.map((item) => {
        const at = sentIds.indexOf(item.id);
        if (at < 0) return plan && marked.has(item.id) ? { ...item, state: "unusable" as const, reason: "unreadable" as const } : item;
        const finding = result.images[at];
        return finding?.rows ? { ...item, state: "used" as const, rows: finding.rows } : { ...item, state: "unusable" as const, reason: "nothing" as const };
      }));
      setMenuPhase("done");
      if (!plan) { deliver(result); return; }
      parts.current = [...plan.kept, { ids: sentIds, reading: result }];
      deliver(joinMenu(parts.current, latest.current.menu.map((item) => item.id)));
    } catch {
      if (!alive.current) return;
      setMenu((current) => current.map((item) => (marked.has(item.id) ? { ...item, state: "failed" as const, rows: undefined } : item)));
      setMenuPhase("failed");
      callbacks.current.onMenu(null);
    }
  }, [businessId, pageId, manual]);

  // Reading starts by itself a moment after the photos change; one that arrives during a reading starts the next one after it.
  const running = useRef({ social: false, menu: false });
  const again = useRef({ social: false, menu: false });
  const run = useCallback(async (kind: "social" | "menu") => {
    if (running.current[kind]) { again.current[kind] = true; return; }
    running.current[kind] = true;
    try { await (kind === "social" ? readSocial() : readMenu()); } finally {
      running.current[kind] = false;
      if (again.current[kind] && alive.current) { again.current[kind] = false; void run(kind); }
    }
  }, [readSocial, readMenu]);
  const socialKey = keyOfSocial(social, logo);
  const menuKey = menuKeyOf(menu);
  useEffect(() => {
    if (!ai || manual) return;
    const timer = window.setTimeout(() => void run("social"), SETTLE_MS);
    return () => window.clearTimeout(timer);
  }, [ai, manual, socialKey, run]);
  useEffect(() => {
    // taking every menu photo away costs nothing and must still empty the menu
    if (!ai || (manual && latest.current.menu.length)) return;
    const timer = window.setTimeout(() => void run("menu"), SETTLE_MS);
    return () => window.clearTimeout(timer);
  }, [ai, manual, menuKey, run]);

  /** The press: reads what changed since the last reading, or did not come back; the same photos are never sent twice. */
  const read = useCallback(() => {
    if (!ai) return;
    if (socialKey !== startedSocial || phase === "failed") void run("social");
    if (menuKey !== startedMenu || menuPhase === "failed") void run("menu");
  }, [ai, socialKey, startedSocial, phase, menuKey, startedMenu, menuPhase, run]);

  /** "Try again" on the failed-reading line: reads again whatever failed, with the photos already added. */
  const retry = useCallback(() => {
    if (phase === "failed") void run("social");
    if (menuPhase === "failed") void run("menu");
  }, [phase, menuPhase, run]);

  // Photos added a moment ago are already as good as being read: Continue must not slip past before the reading starts (it would reach its step with nothing).
  const settling = ai && !manual;
  const menuWaiting = photosWaiting({ ai: settling, count: menu.length, key: menuKey, started: startedMenu }) || (ai && menuPhase === "reading");
  const socialWaiting = photosWaiting({ ai: settling, count: social.length + (logo?.state === "ready" ? 1 : 0), key: socialKey, started: startedSocial });
  const reading = menuWaiting || socialWaiting || phase === "reading" || menuPhase === "reading" || logo?.state === "reading" || cover?.state === "reading" || social.some((item) => item.state === "reading") || menu.some((item) => item.state === "reading");
  return {
    social, menu, logo, cover, phase, menuPhase, menuWaiting, reading, retry, read, addSocial, addMenu, removeSocial, removeMenu, clearSingle,
    addLogo: (file?: File) => addSingle(file, "logo"), addCover: (file?: File) => addSingle(file, "cover"),
  };
}
