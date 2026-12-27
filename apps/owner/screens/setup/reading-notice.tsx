// Owns the one line under the frame's header that says a photo went wrong, wherever the owner is by then: pressing it
// opens "send" and comes back. Gone once seen there (or, for the menu, on "sections", which shows it itself).
// Excludes the reading (reading.tsx) and the screen that mends it (screens/send.tsx).
import { useEffect, useState } from "react";
import { TriangleAlert } from "lucide-react";
import { useReading, useUploads, type Uploads, type Reading } from "./reading";
import { sendCopy, type SendCopy } from "./screens/send-copy";
import { useSetup } from "./step";

export type Problem = { key: string; menu: boolean; text: string };

/** What went wrong, worst first. A screenshot with nothing in it was still read (colours, voice), so it is no problem. */
export function problemsNow(uploads: Pick<Uploads, "logo" | "cover" | "social" | "menu" | "notices">, reading: Pick<Reading, "socialFailed" | "menuFailed">, t: SendCopy): Problem[] {
  const unusable = (list: Uploads["menu"], reasons: ReadonlyArray<string | undefined>) => list.filter((item) => item.state === "unusable" && reasons.includes(item.reason));
  const found: Problem[] = [];
  const add = (menu: boolean, items: Uploads["menu"], text: (count: number) => string) => {
    if (items.length) found.push({ key: items.map((item) => item.id).join(","), menu, text: text(items.length) });
  };
  const menuFailed = reading.menuFailed && uploads.menu.length > 0;
  const socialFailed = reading.socialFailed && uploads.social.length > 0;
  if (menuFailed) found.push({ key: "failed:menu", menu: true, text: t.down.title });
  if (socialFailed) found.push({ key: "failed:social", menu: false, text: t.down.title });
  add(true, unusable(uploads.menu, ["nothing", "unreadable"]), t.unclear.menu);
  add(false, unusable(uploads.social, ["unreadable"]), t.unclear.social);
  add(false, unusable(uploads.social, ["unrelated"]), t.unclear.unrelated);
  for (const kind of ["logo", "cover"] as const) if (uploads[kind]?.state === "unusable") found.push({ key: uploads[kind]!.id, menu: false, text: t.notAdded[kind][0]! });
  for (const notice of uploads.notices) if (notice.kind === "lost") found.push({ key: `lost:${notice.tile}`, menu: notice.tile === "menu", text: t.lost[notice.tile](notice.count)[0]! });
  return found;
}

export function ReadingNotice() {
  const { position, locale, go } = useSetup();
  const uploads = useUploads();
  const reading = useReading();
  const t = sendCopy(locale);
  const at = position.at;
  const problems = problemsNow(uploads, reading, t);
  const [seen, setSeen] = useState<ReadonlySet<string>>(() => new Set());
  const here = problems.filter((problem) => at === "send" || (at === "sections" && problem.menu)).map((problem) => problem.key);
  const hereKeys = here.join(";");
  // Seen means stayed on: a reopened setup passes "send" for an instant before the browser's copy says where the owner was.
  useEffect(() => {
    if (!hereKeys) return;
    const timer = window.setTimeout(() => setSeen((known) => new Set([...known, ...hereKeys.split(";")])), 600);
    return () => window.clearTimeout(timer);
  }, [hereKeys]);
  // a reading tried again may fail again: it is said again
  const { socialBusy, menuBusy } = reading;
  useEffect(() => {
    if (!socialBusy && !menuBusy) return;
    setSeen((known) => new Set([...known].filter((key) => !(socialBusy && key === "failed:social") && !(menuBusy && key === "failed:menu"))));
  }, [socialBusy, menuBusy]);
  const { returnTo, setReturnTo } = uploads;
  useEffect(() => { if (at !== "send" && returnTo) setReturnTo(null); }, [at, returnTo, setReturnTo]);

  const first = at === "send" ? undefined : problems.find((problem) => !seen.has(problem.key) && !here.includes(problem.key));
  if (!first) return null;
  return (
    <button type="button" data-reading-notice onClick={() => { setReturnTo(at); go("send"); }}
      className="flex min-h-11 items-center gap-2 rounded-xl bg-red-50 px-3 py-2 text-start text-sm text-red-800 transition-transform active:scale-[0.99]">
      <TriangleAlert aria-hidden="true" className="size-4 shrink-0" />
      <span className="min-w-0 flex-1">{first.text}</span>
      <span className="shrink-0 font-semibold underline underline-offset-4">{t.show}</span>
    </button>
  );
}
