// Owns the photos of the new setup and what was read from them (piece A of docs/specs/ui-refactor/ONBOARDING.md). It sits
// above the screens, so uploading and reading go on while the owner moves on. The uploads and the calls are today's setup's
// own (onboarding/use-photo-intake.ts, `manual`: nothing is read until "Read my photos" is pressed, plans with the reader only). What the
// reader found fills only details that are still empty. `useReading()` is for every screen; `useUploads()` for "send".
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { logoColoursOf } from "@/workers/phase1-foundation/src/browser-media/logo-colours-canvas";
import type { ReadAddOn } from "@/workers/phase1-foundation/src/onboarding/menu-extras";
import { pickAboutOption, withAboutOption } from "../onboarding/about";
import type { MenuReading } from "../onboarding/api";
import { applyReading, holdsOwnText, PAGE_FIELDS, QUICK_FIELDS, statusOf, withBilingualPage, withStatus } from "../onboarding/fields";
import { resumePhotoOf } from "../onboarding/resume";
import type { BrandSuggestion, ResumePhotos, TextFieldKey } from "../onboarding/types";
import { usePhotoIntake, type IntakeResult, type PhotoItem } from "../onboarding/use-photo-intake";
import { joinAddOns, mergeMenu, type KeptAddOn } from "../onboarding/menu-parts";
import { bySize, isPdf, isPhotoFile, megabytes, MENU_PHOTOS_MAX, pdfPhotos, SOCIAL_PHOTOS_MAX } from "./reading-files";
import { readSaved, writeSaved } from "./reading-store";
import type { SetupScreen } from "./flow";
import { useSetup } from "./step";

export type Reading = {
  /** The menu photos' reading, waiting to be taken into the menu; null when there is none. */
  menu: MenuReading | null;
  menuPhotoNames: string[];
  /** Every add-on group read off the menu photos, with the sections it was printed for (none when its page was read by
   *  itself) and, for a later page's choice on a dish already there, the `dishes`; ids are unique in this list only. Kept
   *  after `menu` is taken. */
  addOns: KeptAddOn[];
  /** The menu step found choices for dishes it already had. */
  keepAddOns: (more: readonly KeptAddOn[]) => void;
  /** Colours, voices, services and About the reader suggests. */
  suggestion: BrandSuggestion | null;
  /** A photo is being uploaded or read. */
  busy: boolean;
  /** The screenshots are being read (names, numbers, hours, then the suggestion). */
  socialBusy: boolean;
  /** The menu photos are being read. */
  menuBusy: boolean;
  /** The last reading of each kind did not come back. */
  socialFailed: boolean;
  menuFailed: boolean;
  socialCount: number;
  menuCount: number;
  /** The colours of the logo, read on this phone. */
  logoColours: string[];
  /** The screenshots picked on this visit (empty after a reload). */
  socialFiles: File[];
  /** Page details that were filled from the photos. */
  found: TextFieldKey[];
  /** Opening hours as printed, when they could not be turned into a week. */
  hoursHint: string;
  /** The menu step has taken `menu` into the menu. */
  menuTaken: () => void;
};

export type Tile = "logo" | "cover" | "social" | "menu";
/** Why some picked files were not added. */
export type Notice =
  | { tile: Tile; kind: "tooBig"; count: number; mb: number }
  | { tile: "social" | "menu"; kind: "full"; count: number; max: number }
  | { tile: "menu"; kind: "pdfFailed" }
  | { tile: "menu"; kind: "pdfPages"; read: number; total: number }
  | { tile: Tile; kind: "notPhoto"; count: number }
  /** Picked on an earlier visit of this page and not kept. */
  | { tile: Tile; kind: "lost"; count: number };

export type Uploads = {
  /** The reader can run (plan and configuration). */
  ai: boolean;
  logo: PhotoItem | null; cover: PhotoItem | null; social: PhotoItem[]; menu: PhotoItem[];
  addLogo: (file: File | undefined) => void; addCover: (file: File | undefined) => void;
  addSocial: (files: File[]) => void; addMenu: (files: File[]) => void;
  removeSocial: (id: string) => void; removeMenu: (id: string) => void;
  /** Pages taken again in place of those that could not be read. */
  retakeMenu: (files: File[]) => void;
  /** "Read my photos": one reading of what changed since the last one. */
  read: () => void;
  retry: () => void;
  openingPdf: boolean;
  notices: Notice[];
  /** The screen "send" was opened from to mend a photo, and goes back to; null otherwise. */
  returnTo: SetupScreen | null;
  setReturnTo: (screen: SetupScreen | null) => void;
};

const NOTHING: Reading = {
  menu: null, menuPhotoNames: [], addOns: [], keepAddOns: () => undefined, suggestion: null, busy: false, socialBusy: false, menuBusy: false, socialFailed: false, menuFailed: false,
  socialCount: 0, menuCount: 0, logoColours: [], socialFiles: [], found: [], hoursHint: "", menuTaken: () => undefined,
};
const ReadingContext = createContext<Reading>(NOTHING);
const UploadsContext = createContext<Uploads | null>(null);
export const useReading = () => useContext(ReadingContext);
export function useUploads(): Uploads {
  const uploads = useContext(UploadsContext);
  if (!uploads) throw new Error("useUploads is used outside the setup frame");
  return uploads;
}

const DETAILS = [...PAGE_FIELDS, ...QUICK_FIELDS] as readonly TextFieldKey[];
const TILES = ["logo", "cover", "social", "menu"] as const;

export function ReadingProvider({ children }: { children: ReactNode }) {
  const setup = useSetup();
  const latest = useRef(setup);
  latest.current = setup;
  const { businessId, pageId } = setup;
  const store = typeof localStorage === "undefined" ? null : localStorage;
  const [first] = useState(() => readSaved(store, businessId, pageId));
  const [suggestion, setSuggestion] = useState(first.suggestion);
  const [menu, setMenu] = useState(first.menu);
  const [menuPhotoNames, setMenuPhotoNames] = useState(first.menuPhotoNames);
  const [addOns, setAddOns] = useState<KeptAddOn[]>(first.addOns ?? []);
  const keepAddOns = useCallback((more: readonly KeptAddOn[]) => setAddOns((current) => joinAddOns(current, more)), []);
  /** The add-on groups of an earlier visit, whose pages are not read again. */
  const earlierAddOns = useRef(first.addOns ?? []);
  const [hoursHint, setHoursHint] = useState(first.hoursHint);
  const [found, setFound] = useState(first.found);
  const [logoColours, setLogoColours] = useState(first.logoColours);
  /** The reading of menu pages whose photos a reload let go. */
  const earlier = useRef({ menu: first.menu, names: first.menuPhotoNames });
  const items = useRef<PhotoItem[]>([]);
  const hadMenu = useRef(false);

  const onResult = useCallback(({ reading, suggestion: next }: IntakeResult) => {
    const { update, fields, setFields, model } = latest.current;
    if (next) setSuggestion(next);
    if (!model || (!reading && !next)) return;
    let filled: TextFieldKey[] = [];
    let after = fields;
    let hint = "";
    update((base) => {
      // whatever the page already holds is the owner's, however it got there
      const known = DETAILS.reduce((list, key) => (statusOf(list, key) === "empty" && holdsOwnText(base, key) ? withStatus(list, key, "ok") : list), fields);
      const outcome = reading ? applyReading(base, known, reading) : { model: base, fields: known, hoursHint: "" };
      after = outcome.fields;
      hint = outcome.hoursHint;
      filled = DETAILS.filter((key) => statusOf(known, key) === "empty" && statusOf(outcome.fields, key) !== "empty");
      // the About of the voice the reader chose, while the owner has written none; a fresh page is written in both languages first
      const option = next ? pickAboutOption(next.aboutOptions, next.tone) : null;
      const prepared = option && !outcome.model.businessName.trim() ? withBilingualPage(outcome.model) : outcome.model;
      const language = next?.languageChoice?.primary;
      return withAboutOption(prepared, option && (!language || language === prepared.language) ? option : null);
    });
    if (!reading) return;
    setFields((current) => filled.reduce((list, key) => (statusOf(list, key) === "empty" ? withStatus(list, key, after[key]) : list), current));
    setHoursHint(hint);
    setFound((current) => [...new Set([...current, ...filled])]);
  }, []);

  const onMenu = useCallback((reading: MenuReading | null) => {
    // every page was taken away: nothing to take into the menu
    if (!items.current.length) {
      if (!hadMenu.current) return;
      earlier.current = { menu: null, names: [] };
      earlierAddOns.current = [];
      setMenu(null); setMenuPhotoNames([]); setAddOns([]);
      return;
    }
    // a reading that did not come back keeps the one already held
    if (!reading) return;
    // what the menu step added for dishes it already had stays: a later reading does not say it again
    setAddOns((current) => joinAddOns(joinAddOns(earlierAddOns.current, (reading.addOns ?? []) as ReadAddOn[]), current.filter((addOn) => addOn.dishes)));
    const kept = items.current.some((item) => !item.file) ? earlier.current : null;
    const names = items.current.filter((item) => item.file).map((item) => item.name);
    setMenu(kept?.menu ? mergeMenu(kept.menu, reading) : reading);
    setMenuPhotoNames(kept?.menu ? [...kept.names, ...names] : names);
  }, []);

  const intake = usePhotoIntake({
    businessId, pageId, businessAlt: setup.model.businessName, ai: setup.aiAvailable, restored: first.photos, manual: true,
    arabicFirst: !setup.model.businessName.trim() || setup.model.language === "ar",
    onLogo: (logo) => latest.current.update((model) => ({ ...model, logo })),
    onCover: (cover) => latest.current.update((model) => ({ ...model, cover })),
    onResult, onMenu,
  });
  items.current = intake.menu;
  if (intake.menu.length) hadMenu.current = true;

  const logoFile = intake.logo?.file;
  useEffect(() => {
    if (!logoFile) return;
    let current = true;
    void logoColoursOf(logoFile).then((colours) => { if (current) setLogoColours(colours); }, () => undefined);
    return () => { current = false; };
  }, [logoFile]);

  /** The tiles picked for on this visit. */
  const touched = useRef(new Set<Tile>());
  // Only what was uploaded or read is kept: a reload lets the files go, so a photo not read yet must not look sent.
  const kept = useRef<ResumePhotos>(first.photos);
  useEffect(() => {
    const single = (item: PhotoItem | null, before: ResumePhotos["logo"]) => (item?.state === "ready" ? resumePhotoOf(item) : item?.state === "reading" ? before : undefined);
    const many = (list: PhotoItem[], before: ResumePhotos["menu"]) => (list.some((item) => item.state === "reading") ? before
      : list.filter((item) => item.state === "used" || item.state === "unusable").map(resumePhotoOf));
    const logo = single(intake.logo, kept.current.logo);
    const cover = single(intake.cover, kept.current.cover);
    const social = many(intake.social, kept.current.social);
    const pages = many(intake.menu, kept.current.menu);
    kept.current = { ...(logo ? { logo } : {}), ...(cover ? { cover } : {}), ...(social?.length ? { social } : {}), ...(pages?.length ? { menu: pages } : {}) };
    // what is here and not kept would be gone after a reload; what an earlier one lost stays said until that tile is picked again
    const gone = { logo: intake.logo?.file && !logo ? 1 : 0, cover: intake.cover?.file && !cover ? 1 : 0, social: Math.max(0, intake.social.length - (social?.length ?? 0)), menu: Math.max(0, intake.menu.length - (pages?.length ?? 0)) };
    for (const tile of TILES) if (!touched.current.has(tile)) gone[tile] = Math.max(gone[tile], first.lost?.[tile] ?? 0);
    writeSaved(store, businessId, pageId, { suggestion, menu, menuPhotoNames, addOns, hoursHint, found, logoColours, photos: kept.current, lost: gone });
  }, [store, businessId, pageId, first, suggestion, menu, menuPhotoNames, addOns, hoursHint, found, logoColours, intake.logo, intake.cover, intake.social, intake.menu]);

  const [notices, setNotices] = useState<Notice[]>(() => TILES.flatMap((tile) => (first.lost?.[tile] ? [{ tile, kind: "lost" as const, count: first.lost[tile] }] : [])));
  const [opening, setOpening] = useState(0);
  /** PDF pages on their way, so two picks never pass the limit together. */
  const promised = useRef(0);
  const intakeNow = useRef(intake);
  intakeNow.current = intake;
  /** A new pick clears what was said about that tile, then says what of this one was left out. */
  const say = useCallback((tile: Tile, ...next: Notice[]) => {
    touched.current.add(tile);
    setNotices((current) => [...current.filter((notice) => notice.tile !== tile), ...next]);
  }, []);
  const sizeNotice = (tile: Tile, tooBig: File[]): Notice[] => (tooBig.length ? [{ tile, kind: "tooBig", count: tooBig.length, mb: megabytes(tooBig[0]!.size) }] : []);

  // The press is held until a logo still uploading and PDF pages still being drawn are in, so one press is one reading.
  const [asked, setAsked] = useState(false);
  const read = useCallback(() => setAsked(true), []);
  /** Added on a screen with no "Read my photos" (a menu page taken again): read at once. */
  const readIfAway = useCallback((added: number) => { if (added && latest.current.position.at !== "send") setAsked(true); }, []);
  /** The files that are photos; says how many are not. */
  const photosOf = useCallback(async (tile: Tile, files: File[]) => {
    const is = await Promise.all(files.map(isPhotoFile));
    const not = is.filter((yes) => !yes).length;
    if (not) setNotices((current) => [...current, { tile, kind: "notPhoto", count: not }]);
    return files.filter((_, index) => is[index]);
  }, []);

  const addSingle = useCallback(async (tile: "logo" | "cover", file: File | undefined) => {
    if (!file) return;
    const { fits, tooBig } = bySize([file]);
    say(tile, ...sizeNotice(tile, tooBig));
    const [photo] = await photosOf(tile, fits);
    if (photo) void (tile === "logo" ? intakeNow.current.addLogo : intakeNow.current.addCover)(photo);
  }, [say, photosOf]);

  const addSocial = useCallback(async (files: File[]) => {
    const { fits, tooBig } = bySize(files);
    say("social", ...sizeNotice("social", tooBig));
    const photos = await photosOf("social", fits);
    const room = Math.max(0, SOCIAL_PHOTOS_MAX - intakeNow.current.social.length);
    if (photos.length > room) setNotices((current) => [...current, { tile: "social", kind: "full", count: photos.length - room, max: SOCIAL_PHOTOS_MAX }]);
    intakeNow.current.addSocial(photos.slice(0, room));
    readIfAway(Math.min(room, photos.length));
  }, [say, photosOf, readIfAway]);

  const addMenu = useCallback(async (files: File[]) => {
    const { fits, tooBig } = bySize(files);
    say("menu", ...sizeNotice("menu", tooBig));
    const pictures = await photosOf("menu", fits.filter((file) => !isPdf(file)));
    const room = () => Math.max(0, MENU_PHOTOS_MAX - intakeNow.current.menu.length - promised.current);
    const free = room();
    const full = (count: number): Notice => ({ tile: "menu", kind: "full", count, max: MENU_PHOTOS_MAX });
    if (pictures.length > free) setNotices((current) => [...current, full(pictures.length - free)]);
    intakeNow.current.addMenu(pictures.slice(0, free));
    let added = Math.min(free, pictures.length);
    let left = free - added;
    for (const pdf of fits.filter(isPdf)) {
      if (!left) { setNotices((current) => [...current, full(1)]); continue; }
      const asked = left;
      promised.current += asked;
      setOpening((count) => count + 1);
      try {
        const { photos, totalPages } = await pdfPhotos(pdf, asked);
        intakeNow.current.addMenu(photos);
        left -= photos.length;
        added += photos.length;
        if (totalPages > photos.length) setNotices((current) => [...current, { tile: "menu", kind: "pdfPages", read: photos.length, total: totalPages }]);
      } catch {
        setNotices((current) => [...current, { tile: "menu", kind: "pdfFailed" }]);
      } finally {
        promised.current -= asked;
        setOpening((count) => count - 1);
      }
    }
    readIfAway(added);
  }, [say, photosOf, readIfAway]);

  const retakeMenu = useCallback((files: File[]) => {
    for (const item of intakeNow.current.menu) if (item.state === "unusable") intakeNow.current.removeMenu(item.id);
    void addMenu(files);
  }, [addMenu]);

  const menuTaken = useCallback(() => { earlier.current = { menu: null, names: [] }; setMenu(null); setMenuPhotoNames([]); }, []);

  const logoBusy = intake.logo?.state === "reading";
  useEffect(() => {
    if (!asked || opening > 0 || logoBusy) return;
    setAsked(false);
    intakeNow.current.read();
  }, [asked, opening, logoBusy]);
  const [returnTo, setReturnTo] = useState<SetupScreen | null>(null);

  const ai = setup.aiAvailable;
  const socialBusy = ai && intake.social.length > 0 && (asked || intake.phase === "reading");
  const socialFiles = useMemo(() => intake.social.flatMap((item) => item.file ?? []), [intake.social]);
  const reading: Reading = {
    menu, menuPhotoNames, addOns, keepAddOns, suggestion, busy: asked || intake.reading || opening > 0, socialBusy, menuBusy: intake.menuWaiting || (ai && asked && intake.menu.length > 0),
    socialFailed: intake.phase === "failed", menuFailed: intake.menuPhase === "failed", socialCount: intake.social.length, menuCount: intake.menu.length,
    logoColours, socialFiles, found, hoursHint, menuTaken,
  };
  const uploads: Uploads = {
    ai, logo: intake.logo, cover: intake.cover, social: intake.social, menu: intake.menu,
    addLogo: (file) => void addSingle("logo", file), addCover: (file) => void addSingle("cover", file), addSocial: (files) => void addSocial(files), addMenu: (files) => void addMenu(files),
    removeSocial: intake.removeSocial, removeMenu: intake.removeMenu, retakeMenu, read, retry: intake.retry, openingPdf: opening > 0, notices, returnTo, setReturnTo,
  };
  return <ReadingContext.Provider value={reading}><UploadsContext.Provider value={uploads}>{children}</UploadsContext.Provider></ReadingContext.Provider>;
}
