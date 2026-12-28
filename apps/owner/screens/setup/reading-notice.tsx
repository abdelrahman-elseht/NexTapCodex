// Owns the one line under the frame's header that says a photo went wrong, wherever the owner is by then: pressing it
// opens "send" and comes back. It stays until that photo is read, replaced or removed, or the owner closes it.
// Excludes the reading (reading.tsx) and the screen that mends it (screens/send.tsx).
import { useEffect, useState } from "react";
import { TriangleAlert, X } from "lucide-react";
import { useReading, useUploads, type Uploads, type Reading } from "./reading";
import { sendCopy, type SendCopy } from "./screens/send-copy";
import { useSetup } from "./step";

export type Problem = { ids: string[]; text: string };

/** What went wrong, worst first. A screenshot with nothing in it was still read (colours, voice), so it is no problem. */
export function problemsNow(uploads: Pick<Uploads, "logo" | "cover" | "social" | "menu" | "notices">, reading: Pick<Reading, "socialFailed" | "menuFailed">, t: SendCopy): Problem[] {
  const unusable = (list: Uploads["menu"], reasons: ReadonlyArray<string | undefined>) => list.filter((item) => item.state === "unusable" && reasons.includes(item.reason));
  const found: Problem[] = [];
  const add = (items: Uploads["menu"], text: (count: number) => string) => {
    if (items.length) found.push({ ids: items.map((item) => item.id), text: text(items.length) });
  };
  const menuFailed = reading.menuFailed && uploads.menu.length > 0;
  const socialFailed = reading.socialFailed && (uploads.social.length > 0 || uploads.logo?.state === "ready");
  if (menuFailed) found.push({ ids: ["failed:menu"], text: t.down.title });
  if (socialFailed) found.push({ ids: ["failed:social"], text: t.down.title });
  add(unusable(uploads.menu, ["nothing", "unreadable"]), t.unclear.menu);
  add(unusable(uploads.social, ["unreadable"]), t.unclear.social);
  add(unusable(uploads.social, ["unrelated"]), t.unclear.unrelated);
  for (const kind of ["logo", "cover"] as const) if (uploads[kind]?.state === "unusable") found.push({ ids: [uploads[kind]!.id], text: t.notAdded[kind][0]! });
  for (const notice of uploads.notices) if (notice.kind === "lost") found.push({ ids: [`lost:${notice.tile}`], text: t.lost[notice.tile](notice.count)[0]! });
  return found;
}

export function ReadingNotice() {
  const { position, locale, go } = useSetup();
  const uploads = useUploads();
  const reading = useReading();
  const t = sendCopy(locale);
  const at = position.at;
  const [closed, setClosed] = useState<ReadonlySet<string>>(() => new Set());
  // a reading tried again may fail again: it is said again
  const { socialBusy, menuBusy } = reading;
  useEffect(() => {
    if (!socialBusy && !menuBusy) return;
    setClosed((known) => new Set([...known].filter((id) => !(socialBusy && id === "failed:social") && !(menuBusy && id === "failed:menu"))));
  }, [socialBusy, menuBusy]);
  const { returnTo, setReturnTo } = uploads;
  useEffect(() => { if (at !== "send" && returnTo) setReturnTo(null); }, [at, returnTo, setReturnTo]);

  // "send" says all of it itself
  const first = at === "send" ? undefined : problemsNow(uploads, reading, t).find((problem) => problem.ids.some((id) => !closed.has(id)));
  if (!first) return null;
  return (
    <div data-reading-notice className="flex items-center rounded-xl bg-red-50 text-sm text-red-800">
      <button type="button" data-reading-show onClick={() => { setReturnTo(at); go("send"); }}
        className="flex min-h-11 min-w-0 flex-1 items-center gap-2 py-2 ps-3 text-start transition-transform active:scale-[0.99]">
        <TriangleAlert aria-hidden="true" className="size-4 shrink-0" />
        <span className="min-w-0 flex-1">{first.text}</span>
        <span className="shrink-0 font-semibold underline underline-offset-4">{t.show}</span>
      </button>
      <button type="button" data-reading-close aria-label={t.sheet.close} onClick={() => setClosed((known) => new Set([...known, ...first.ids]))}
        className="grid size-11 shrink-0 place-items-center transition-transform active:scale-90">
        <X aria-hidden="true" className="size-4" />
      </button>
    </div>
  );
}
