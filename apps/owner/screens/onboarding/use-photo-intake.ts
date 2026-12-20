// Owns the photos step's work: the three tiles (social screenshots, logo, cover), uploading the logo and cover, and reading
// the screenshots with the AI (profile fields and template suggestions) while each photo's status moves.
// Excludes the draft and progress (use-onboarding.ts, which receives the results) and the tile layout (steps/photos.tsx).
import { useCallback, useEffect, useRef, useState } from "react";
import { logoColoursOf } from "@/workers/phase1-foundation/src/browser-media/logo-colours-canvas";
import { PROFILE_IMAGES, readingImage, readProfile, suggestTemplates } from "./api";
import { profileImageOf, uploadSlotPhoto } from "./upload-photo";
import type { ProfileImage } from "@/apps/owner/screens/live-editor/profile-model";
import type { BrandSuggestion, PhotoState, ProfileReading, ReadingImage } from "./types";

export type PhotoItem = { id: string; name: string; file: File; url: string; state: PhotoState; reason?: "unreadable" | "unrelated" | "nothing" | "logoPicked" | "coverPicked" | undefined };
export type IntakePhase = "idle" | "reading" | "done" | "failed";
export type IntakeResult = { reading: ProfileReading | null; suggestion: BrandSuggestion | null };

type Options = {
  businessId: string; pageId: string; businessAlt: string;
  onLogo: (image: ProfileImage) => void; onCover: (image: ProfileImage) => void;
  onResult: (result: IntakeResult) => void;
};

let counter = 0;
const itemOf = (file: File, state: PhotoState): PhotoItem => ({ id: `p${++counter}`, name: file.name, file, url: URL.createObjectURL(file), state });
const patch = (items: PhotoItem[], id: string, change: Partial<PhotoItem>) => items.map((item) => (item.id === id ? { ...item, ...change } : item));

export function usePhotoIntake({ businessId, pageId, businessAlt, onLogo, onCover, onResult }: Options) {
  const [social, setSocial] = useState<PhotoItem[]>([]);
  const [logo, setLogo] = useState<PhotoItem | null>(null);
  const [cover, setCover] = useState<PhotoItem | null>(null);
  const [phase, setPhase] = useState<IntakePhase>("idle");
  const colours = useRef<string[]>([]);
  const urls = useRef<string[]>([]);
  const alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; urls.current.forEach((url) => URL.revokeObjectURL(url)); }; }, []);
  const track = (item: PhotoItem) => { urls.current.push(item.url); return item; };

  const addSocial = useCallback((files: FileList | File[] | null) => {
    const added = Array.from(files ?? []).filter((file) => file.type.startsWith("image/")).map((file) => track(itemOf(file, "ready")));
    if (added.length) { setSocial((current) => [...current, ...added]); setPhase("idle"); }
  }, []);
  const removeSocial = useCallback((id: string) => setSocial((current) => current.filter((item) => item.id !== id)), []);

  const addSingle = useCallback(async (file: File | undefined, kind: "logo" | "cover") => {
    if (!file || !file.type.startsWith("image/")) return;
    const item = track(itemOf(file, "reading"));
    const set = kind === "logo" ? setLogo : setCover;
    set(item);
    try {
      if (kind === "logo") colours.current = await logoColoursOf(file);
      const asset = await uploadSlotPhoto(businessId, pageId, file, kind);
      if (!alive.current) return;
      (kind === "logo" ? onLogo : onCover)(profileImageOf(asset, businessAlt));
      set({ ...item, state: "ready" });
    } catch {
      if (alive.current) set({ ...item, state: "unusable", reason: "unreadable" });
    }
  }, [businessId, pageId, businessAlt, onLogo, onCover]);

  const clearSingle = useCallback((kind: "logo" | "cover") => (kind === "logo" ? setLogo(null) : setCover(null)), []);

  /** Reads every screenshot: the profile fields and, with the logo's colours, the template suggestions. */
  const read = useCallback(async () => {
    const files = social;
    if (!files.length) { setPhase("done"); return; }
    setPhase("reading");
    setSocial((current) => current.map((item) => ({ ...item, state: "reading", reason: undefined })));
    const images: ReadingImage[] = [];
    const sent: PhotoItem[] = [];
    for (const [index, item] of files.slice(0, PROFILE_IMAGES).entries()) {
      try { images.push(await readingImage(item.file, index)); sent.push(item); }
      catch { if (alive.current) setSocial((current) => patch(current, item.id, { state: "unusable", reason: "unreadable" })); }
    }
    if (!images.length) { setPhase("failed"); onResult({ reading: null, suggestion: null }); return; }
    const [profile, brand] = await Promise.allSettled([readProfile(businessId, pageId, images), suggestTemplates(businessId, pageId, images, colours.current)]);
    if (!alive.current) return;
    const reading = profile.status === "fulfilled" ? profile.value : null;
    const suggestion = brand.status === "fulfilled" ? brand.value : null;
    const usedIndexes = new Set<number>();
    for (const field of Object.values(reading?.fields ?? {})) if (field?.source) usedIndexes.add(field.source.imageIndex);
    const logoPick = reading?.logoCandidate?.imageIndex;
    const coverPick = reading?.coverCandidate?.imageIndex;
    if (logoPick !== undefined) usedIndexes.add(logoPick);
    if (coverPick !== undefined) usedIndexes.add(coverPick);
    setSocial((current) => current.map((item) => {
      const index = sent.findIndex((entry) => entry.id === item.id);
      if (index < 0) return { ...item, state: "ready" };
      if (!reading) return { ...item, state: "ready" };
      const skippedWhy = reading.skipped?.find((entry) => entry.imageIndex === index)?.reason;
      if (skippedWhy) return { ...item, state: "unusable", reason: skippedWhy === "unrelated_photo" ? "unrelated" : "unreadable" };
      if (!usedIndexes.has(index)) return { ...item, state: "unusable", reason: "nothing" };
      return { ...item, state: "used", ...(index === logoPick && !logo ? { reason: "logoPicked" as const } : index === coverPick && !cover ? { reason: "coverPicked" as const } : {}) };
    }));
    // A screenshot the AI picked as the logo or cover fills that tile when the owner added none.
    if (reading && logoPick !== undefined && !logo && sent[logoPick]) void addSingle(sent[logoPick]!.file, "logo");
    if (reading && coverPick !== undefined && !cover && sent[coverPick]) void addSingle(sent[coverPick]!.file, "cover");
    setPhase(reading ? "done" : "failed");
    onResult({ reading, suggestion });
  }, [social, logo, cover, businessId, pageId, addSingle, onResult]);

  return { social, logo, cover, phase, addSocial, removeSocial, addLogo: (file?: File) => addSingle(file, "logo"), addCover: (file?: File) => addSingle(file, "cover"), clearSingle, read };
}
