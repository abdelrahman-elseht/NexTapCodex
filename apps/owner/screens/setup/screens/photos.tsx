// The "photos" screen of the new setup (piece J of docs/specs/ui-refactor/ONBOARDING.md): "Add photos of your items". With the
// reader, a tile per section takes many photos at once and each is put on its item (photos-tiles.tsx); unsure photos ask
// "Which item is this?" (photos-check.tsx). Without the reader, or from a tile, the items are listed to add one photo each
// (photos-items.tsx). Excludes the rules (photos-model.ts) and the work (photos-job.ts).
import { useEffect, useRef, useState } from "react";
import { Button } from "@/apps/shared/components/ui/button";
import { LoadingState } from "@/apps/shared/data-state";
import type { CatalogDraft } from "@/apps/owner/screens/catalog/catalog-model";
import { useSetup, useStepFrame } from "../step";
import { PhotoQuestion } from "./photos-check";
import { readSplits, useJob, type Job, type JobState } from "./photos-job";
import { ItemPhotos, sectionName } from "./photos-items";
import { sectionsOf, tilesOf, type Section } from "./photos-model";
import { Heading, LostPhotos, problemWords, ReportLines } from "./photos-report";
import { PhotoTiles, tileName } from "./photos-tiles";
import { useMenu, type Menu } from "./use-menu";
type View = { kind: "main" } | { kind: "check" } | { kind: "section"; id: string };

export default function Screen() {
  const { businessId, pageId, aiAvailable } = useSetup();
  const menuState = useMenu();
  const [state, job] = useJob(businessId, pageId);
  const [view, setView] = useState<View>({ kind: "main" });
  // the menu is read again after each write; the one on screen stays until the new one is here
  const last = useRef<CatalogDraft | null>(null);
  if (menuState.menu) last.current = menuState.menu;
  const menu = menuState.menu ?? last.current;
  const written = useRef(state.written);
  const { retry, saving } = menuState;
  useEffect(() => {
    if (state.written === written.current || saving) return;
    written.current = state.written;
    retry();
  }, [state.written, saving, retry]);

  const show = (next: View) => { setView(next); window.scrollTo?.(0, 0); };
  // once a section's photos are sorted, the unsure ones are asked about
  const sorting = useRef(false);
  useEffect(() => {
    if (state.working) { sorting.current = true; return; }
    if (!sorting.current) return;
    sorting.current = false;
    if (state.picks.some((entry) => !entry.later)) setView((now) => (now.kind === "main" ? { kind: "check" } : now));
  }, [state.working, state.picks]);

  if (!menu || menuState.arriving) return <Waiting menuState={menuState} />;
  const sections = sectionsOf(menu);
  if (!sections.length) return <NoItems />;
  const question = state.picks.find((entry) => !entry.later);
  if (view.kind === "check" && question) {
    return <PhotoQuestion key={question.id} item={question} number={state.checked + 1} total={state.checked + state.picks.length} menu={menu} sections={sections}
      language={menuState.language} job={job} onClose={() => show({ kind: "main" })} />;
  }
  if (!aiAvailable || view.kind === "section") {
    return <ByHand menu={menu} sections={sections} start={view.kind === "section" ? view.id : sections[0]!.id} job={job} state={state}
      onBack={aiAvailable ? () => show({ kind: "main" }) : undefined} />;
  }
  return <PhotoTiles menu={menu} sections={sections} job={job} state={state} problem={menuState.problem}
    onOpen={(id) => show({ kind: "section", id })}
    onCheck={() => { job.set((now) => ({ picks: now.picks.map((entry) => ({ ...entry, later: false })) })); show({ kind: "check" }); }} />;
}

function Waiting({ menuState }: { menuState: Menu }) {
  const { locale } = useSetup();
  useStepFrame({ hint: menuState.problem });
  return (
    <div className="grid gap-3">
      <Heading />
      {menuState.problem ? <Button type="button" variant="secondary" size="touch" onClick={menuState.retry}>{locale === "en" ? "Try again" : "حاول مرة أخرى"}</Button> : <LoadingState />}
    </div>
  );
}

function NoItems() {
  const { locale, go } = useSetup();
  useStepFrame({});
  return (
    <div className="grid gap-3">
      <Heading />
      <p className="text-sm text-muted-foreground">{locale === "en" ? "Your menu has no items yet. Add them first, then their photos." : "لا توجد أصناف في قائمتك بعد. أضفها أولًا، ثم صورها."}</p>
      <Button type="button" variant="secondary" size="touch" onClick={() => go("sections")}>{locale === "en" ? "Add your items" : "أضف أصنافك"}</Button>
    </div>
  );
}

/** `start`: a tile's key. From a tile the tabs are the tiles; without the reader they are the sections. */
function ByHand({ menu, sections, start, job, state, onBack }: { menu: CatalogDraft; sections: Section[]; start: string; job: Job; state: JobState; onBack: (() => void) | undefined }) {
  const { businessId, pageId, locale } = useSetup();
  const t = (en: string, ar: string) => (locale === "en" ? en : ar);
  const [chosen, setChosen] = useState(start);
  const [splits] = useState(() => readSplits(businessId, pageId));
  const { plain, big } = tilesOf(sections, splits);
  const tabs = onBack
    ? [...plain.map((tile) => ({ id: tile.key, name: tileName(tile, [tile], locale), items: tile.items })), ...big.flatMap((entry) => entry.tiles.map((tile) => ({ id: tile.key, name: tileName(tile, entry.tiles, locale), items: tile.items })))]
    : sections.map((section) => ({ id: section.id, name: sectionName(section, locale), items: section.items }));
  const waiting = (tabs.find((tab) => tab.id === chosen) ?? tabs[0])?.items.some((item) => !item.imageAssetId);
  useStepFrame({
    hint: problemWords(state.problem, locale),
    ...(onBack ? { primary: t("Done", "تم"), skip: null, onBack, onPrimary: () => { onBack(); return false; } } : {}),
  });
  return (
    <div className="grid gap-2">
      <Heading />
      <p className="text-sm text-muted-foreground">{waiting ? t("Press + beside an item.", "اضغط + بجانب الصنف.") : t("Press Change to swap or remove a photo.", "اضغط «غيّر» لتبديل الصورة أو حذفها.")}</p>
      <LostPhotos job={job} state={state} sections={sections} />
      <ReportLines state={state} listed />
      <ItemPhotos menu={menu} sections={sections} tabs={tabs} chosen={chosen} onChoose={setChosen} job={job} state={state} />
    </div>
  );
}
