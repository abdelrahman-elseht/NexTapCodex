// The "times" screen of the new setup (piece K of docs/specs/ui-refactor/ONBOARDING.md): "How long to make?". One time for
// each group of sections and a few items with a longer one, written as the guest page's "Ready in" line on each item. A
// pressed time saves at once; a time the screen only proposes is written when the owner says the times are right. No
// reader and no request beside the menu's own. Excludes the rules (times-model.ts), the windows (times-sheets.tsx), the
// picture (times-picture.tsx) and the menu's saving (use-menu.ts).
import { useState } from "react";
import { Shuffle, Timer } from "lucide-react";
import { Button } from "@/apps/shared/components/ui/button";
import { LoadingState } from "@/apps/shared/data-state";
import { arCount } from "@/apps/shared/plural";
import type { CatalogCategory, CatalogDraft } from "@/apps/owner/screens/catalog/catalog-model";
import { PREP_MINUTES } from "@/workers/phase1-foundation/src/domain/prep-time";
import { useSetup, useStepFrame } from "../step";
import { say } from "./menu-model";
import { SetupRow } from "./setup-row";
import { confirmTimes, GROUP_MINUTES, GROUP_TITLE, groupNote, groupsOf, moveSection, NO_MEMORY, ownTimes, sampleOf, setGroup, setItem, type GroupRow, type TimeGroup, type TimesMemory } from "./times-model";
import { TimesPicture } from "./times-picture";
import { chipClass, LongerSheet, minutesText, MoveSheet } from "./times-sheets";
import { useMenu } from "./use-menu";

const memoryKey = (businessId: string, pageId: string) => `nextap.owner.setup.times.${businessId}.${pageId}`;

function readMemory(key: string): TimesMemory {
  try {
    const saved = JSON.parse(localStorage.getItem(key) ?? "null") as Partial<TimesMemory> | null;
    return { ...NO_MEMORY, ...saved };
  } catch { return NO_MEMORY; }
}

export default function Screen() {
  const { locale, businessId, pageId, go } = useSetup();
  const t = (en: string, ar: string) => (locale === "en" ? en : ar);
  const menuState = useMenu();
  const { menu } = menuState;
  const [memory, setMemory] = useState(() => readMemory(memoryKey(businessId, pageId)));
  const [open, setOpen] = useState<"move" | "longer" | null>(null);
  /** The group the picture shows: the one changed last. */
  const [looking, setLooking] = useState<TimeGroup | null>(null);
  const [hint, setHint] = useState("");
  const [confirming, setConfirming] = useState(false);

  const rows = menu ? groupsOf(menu, memory) : [];
  const own = ownTimes(rows);
  const shown = rows.find((row) => row.group === looking) ?? rows[0];
  const sample = shown && sampleOf(shown);

  useStepFrame({
    ...(rows.length ? { primary: t("These times are right", "الأوقات مناسبة") } : {}),
    disabled: !menu,
    busy: confirming,
    hint: hint || menuState.problem,
    onPrimary: async () => {
      if (!menu) return false;
      const change = confirmTimes(rows);
      setConfirming(true);
      const saved = await (change(menu) === menu ? menuState.flush() : menuState.change(change));
      setConfirming(false);
      if (!saved) setHint(t("Your times are not saved yet. Press again.", "لم تُحفظ الأوقات بعد. اضغط مرة أخرى."));
      return saved;
    },
  });

  function remember(next: TimesMemory) {
    setMemory(next);
    try { localStorage.setItem(memoryKey(businessId, pageId), JSON.stringify(next)); } catch { /* storage full: the times themselves are saved */ }
  }
  function save(change: (draft: CatalogDraft) => CatalogDraft) {
    setHint("");
    if (menu && change(menu) !== menu) void menuState.change(change);
  }
  function pick(row: GroupRow, minutes: number) {
    setLooking(row.group);
    remember({ ...memory, at: { ...memory.at, [row.group]: minutes } });
    save(setGroup(row, minutes));
  }
  const minutesFor = (group: TimeGroup) => rows.find((row) => row.group === group)?.minutes ?? memory.at[group] ?? GROUP_MINUTES[group];
  function move(section: CatalogCategory, from: GroupRow, to: TimeGroup) {
    const minutes = minutesFor(to);
    setLooking(to);
    remember({ of: { ...memory.of, [section.id]: to }, at: { ...memory.at, [to]: minutes } });
    save(moveSection(section.id, from.minutes, minutes));
  }

  function giveItem(row: GroupRow, id: string, minutes: number) {
    setLooking(row.group);
    remember({ ...memory, at: { ...memory.at, [row.group]: row.minutes } });
    save(setItem(row, id, minutes));
  }

  const count = (n: number) => (locale === "en" ? `${n} items` : arCount(n, ["صنف واحد", "صنفان", "أصناف", "صنفًا"]));
  const [first] = own;
  const ownLine = !first ? t("None", "لا يوجد") : own.length === 1 ? `${say(first.item.title, locale)} · ${minutesText(first.minutes, locale)}` : count(own.length);

  return (
    <div className="grid gap-2.5">
      <div className="grid gap-1">
        <h1 className="text-2xl font-semibold">{t("How long to make?", "كم يستغرق التحضير؟")}</h1>
        <p className="text-sm text-muted-foreground">{t("Guests see it on each item.", "يراه العميل على كل صنف.")}</p>
      </div>

      {!menu && (menuState.problem
        ? <Button type="button" variant="secondary" size="touch" onClick={menuState.retry}>{t("Try again", "حاول مرة أخرى")}</Button>
        : <LoadingState />)}

      {menu && !rows.length && (
        <div className="grid gap-2 rounded-2xl bg-muted p-4 text-sm" data-times="empty">
          <p>{t("Your menu has no items yet.", "لا توجد أصناف في قائمتك بعد.")}</p>
          <Button type="button" variant="outline" size="touch" onClick={() => go("sections")}>{t("Add your menu", "أضف قائمتك")}</Button>
        </div>
      )}

      {shown && sample && <TimesPicture item={sample} minutes={shown.minutes} />}

      {rows.map((row) => (
        <section key={row.group} data-time-group={row.group} className="grid gap-1.5 rounded-2xl border px-3 py-2">
          <div className="flex items-start justify-between gap-3">
            <div className="grid min-w-0">
              <h2 className="font-semibold break-words">{GROUP_TITLE[row.group][locale]}</h2>
              <p className="text-xs break-words text-muted-foreground"><bdi>{groupNote(row, locale)}</bdi></p>
            </div>
            <p className="shrink-0 text-lg font-semibold whitespace-nowrap">{minutesText(row.minutes, locale)}</p>
          </div>
          <div role="radiogroup" aria-label={GROUP_TITLE[row.group][locale]} className="grid grid-cols-6 gap-1">
            {PREP_MINUTES.map((minutes) => (
              <button key={minutes} type="button" role="radio" aria-checked={row.minutes === minutes} aria-label={minutesText(minutes, locale)} onClick={() => pick(row, minutes)} className={chipClass(row.minutes === minutes)}>{minutes}</button>
            ))}
          </div>
        </section>
      ))}

      {/* these two names wrap on a narrow phone rather than lose their end */}
      {rows.length > 0 && (
        <div className="[&_.truncate]:whitespace-normal">
          <SetupRow icon={Shuffle} testId="move" title={t("Move a section to another group", "انقل قسمًا إلى مجموعة أخرى")} onPress={() => setOpen("move")} />
          <SetupRow icon={Timer} testId="longer" title={t("An item that takes longer", "صنف يستغرق وقتًا أطول")} sub={ownLine} onPress={() => setOpen("longer")} />
        </div>
      )}

      {open === "move" && <MoveSheet open locale={locale} rows={rows} minutesFor={minutesFor} onMove={move} onClose={() => setOpen(null)} />}
      {open === "longer" && <LongerSheet open locale={locale} rows={rows} own={own} onSet={giveItem} onClose={() => setOpen(null)} />}
    </div>
  );
}
