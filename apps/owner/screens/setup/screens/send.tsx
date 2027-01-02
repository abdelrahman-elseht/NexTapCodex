// The first screen of the new setup (piece A of docs/specs/ui-refactor/ONBOARDING.md): the owner's name and four tiles for
// what they have (logo, cover, social screenshots, menu photos or PDF). A plan or a copy without the reader gets the logo
// and cover only. Excludes the uploading and reading (../reading.tsx):
// photos are read once, when "Read my photos" is pressed, and the reading goes on while the owner moves on.
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Check, Pencil, RotateCw } from "lucide-react";
import { Button } from "@/apps/shared/components/ui/button";
import { imageUrl } from "../../live-editor/editors/photo-picker";
import { loadPersonName, savePersonName } from "../../onboarding/api";
import type { PhotoItem } from "../../onboarding/use-photo-intake";
import { useReading, useUploads, type Notice } from "../reading";
import { useSetup, useStepFrame } from "../step";
import { sendCopy, type SendCopy } from "./send-copy";
import { PhotoList, PhotoTile, Thumbs } from "./send-tile";

/** The owner's own name, as today's setup saves it: greetings use it. */
function useOwnerName() {
  const [name, setName] = useState("");
  const saved = useRef("");
  const touched = useRef(false);
  useEffect(() => {
    let current = true;
    void loadPersonName().then((value) => { if (current && !touched.current) { saved.current = value; setName(value); } }, () => undefined);
    return () => { current = false; };
  }, []);
  const change = (value: string) => { touched.current = true; setName(value); };
  /** True when there is nothing to save or it was saved. */
  async function save(): Promise<boolean> {
    const next = name.trim();
    if (!next || next === saved.current) return true;
    try { await savePersonName(next); saved.current = next; return true; } catch { return false; }
  }
  return { name, change, save };
}

const problemsOf = (items: PhotoItem[], reasons: ReadonlyArray<PhotoItem["reason"]>) => items.filter((item) => item.state === "unusable" && reasons.includes(item.reason));

function noticeWords(notice: Notice, t: SendCopy): readonly string[] {
  if (notice.kind === "tooBig") return notice.tile === "logo" || notice.tile === "cover" ? t.tooBig[notice.tile](notice.mb) : t.tooBig[notice.tile](notice.count, notice.mb);
  if (notice.kind === "full") return t.full[notice.tile](notice.count, notice.max);
  if (notice.kind === "notPhoto") return t.notPhoto(notice.count);
  if (notice.kind === "lost") return t.lost[notice.tile](notice.count);
  return notice.kind === "pdfFailed" ? t.pdfFailed : t.pdfPages(notice.read, notice.total);
}

/** A card about photos the reader could not use, with one way on. */
function Problem({ title, note, action, photo, onPress }: { title: string; note: string; action: string; photo?: string | undefined; onPress: () => void }) {
  return (
    <div role="status" className="flex items-center gap-3 rounded-2xl border p-3" data-problem>
      {photo && <img src={photo} alt="" className="h-14 w-10 shrink-0 rounded-md bg-muted object-cover ring-1 ring-red-800" />}
      <span className="grid min-w-0 flex-1"><span className="text-[15px] font-semibold leading-snug">{title}</span><span className="text-[13px] text-muted-foreground">{note}</span></span>
      <Button type="button" variant="secondary" size="touch" className="shrink-0 rounded-xl px-3" onClick={onPress}><RotateCw aria-hidden="true" />{action}</Button>
    </div>
  );
}

export default function SendScreen() {
  const { ctx, locale, model, plan, go } = useSetup();
  const t = sendCopy(locale);
  const uploads = useUploads();
  const reading = useReading();
  const { ai, logo, cover, social, menu } = uploads;
  const withMenu = ai && plan.catalog;
  const owner = useOwnerName();
  const [open, setOpen] = useState<"social" | "menu" | null>(null);
  const [nameFailed, setNameFailed] = useState(false);
  const socialInput = useRef<HTMLInputElement | null>(null);
  const menuInput = useRef<HTMLInputElement | null>(null);
  /** The unclear photos a "Try again" pick replaces. */
  const replacing = useRef<{ social: string[]; menu: string[] }>({ social: [], menu: [] });

  const socialUnclear = problemsOf(social, ["unreadable"]);
  const socialUnrelated = problemsOf(social, ["unrelated"]);
  const socialProblems = socialUnclear.length + socialUnrelated.length;
  const menuUnclear = problemsOf(menu, ["nothing", "unreadable"]);
  // with no screenshots the logo's colours are what the style is asked from
  const down = ai && ((reading.socialFailed && (social.length > 0 || logo?.state === "ready")) || (reading.menuFailed && menu.length > 0));

  const picked = (kind: "social" | "menu", files: File[]) => {
    for (const id of replacing.current[kind]) (kind === "social" ? uploads.removeSocial : uploads.removeMenu)(id);
    replacing.current[kind] = [];
    (kind === "social" ? uploads.addSocial : uploads.addMenu)(files);
  };
  const again = (kind: "social" | "menu", items: PhotoItem[]) => {
    replacing.current[kind] = items.map((item) => item.id);
    (kind === "social" ? socialInput : menuInput).current?.click();
  };

  const single = (kind: "logo" | "cover") => {
    const item = kind === "logo" ? logo : cover;
    const onPage = model[kind]?.mediaAssetId ? imageUrl(ctx, model[kind] ?? null) : "";
    const failed = item?.state === "unusable";
    const busy = item?.state === "reading";
    const source = failed ? "" : item?.url || onPage;
    const held = !failed && !busy && Boolean(item || onPage);
    const media: ReactNode = source
      ? <img src={source} alt="" className={kind === "logo" ? "size-20 rounded-full bg-background object-cover" : "h-24 w-full rounded-xl bg-background object-cover"} />
      : null;
    const refused = uploads.notices.some((notice) => notice.kind === "tooBig" && notice.tile === kind);
    const sub = busy ? t.adding : failed || (refused && !held) ? t.addAgain : held ? (kind === "logo" ? t.added : t.bigPhoto) : t.empty[kind];
    return <PhotoTile kind={kind} title={t.tiles[kind]} sub={sub} media={media} done={held} busy={busy} onFiles={(files) => (kind === "logo" ? uploads.addLogo : uploads.addCover)(files[0])} />;
  };

  const many = (kind: "social" | "menu") => {
    const items = kind === "social" ? social : menu;
    const problems = kind === "social" ? socialProblems : menuUnclear.length;
    const opening = kind === "menu" && uploads.openingPdf;
    const busy = opening || items.some((item) => item.state === "reading");
    const unread = items.some((item) => item.state === "failed");
    const sub = opening ? t.openingPdf : busy ? t.reading : problems ? t.couldNotRead(problems) : unread ? t.notRead
      : items.length ? (kind === "social" ? t.shots(items.length) : t.pages(items.length)) : t.empty[kind];
    return <PhotoTile kind={kind} title={t.tiles[kind]} sub={sub} media={items.length ? <Thumbs items={items} page={kind === "menu"} /> : null}
      done={items.length > 0 && !problems && !unread} busy={busy} multiple accept={kind === "menu" ? "image/*,application/pdf" : "image/*"}
      inputRef={kind === "social" ? socialInput : menuInput} onFiles={(files) => picked(kind, files)} onOpen={items.length ? () => setOpen(kind) : undefined} />;
  };

  const banners: Array<readonly string[]> = [
    ...uploads.notices.map((notice) => noticeWords(notice, t)),
    ...(["logo", "cover"] as const).filter((kind) => (kind === "logo" ? logo : cover)?.state === "unusable").map((kind) => t.notAdded[kind]),
  ];
  const anything = Boolean(logo || cover || social.length || menu.length);

  const { returnTo } = uploads;
  const goBack = () => { uploads.setReturnTo(null); go(returnTo!); };
  useStepFrame({
    ...(ai ? { primary: t.read, skip: t.none, disabled: !anything } : {}),
    // opened from a later screen to mend a photo: it goes back there
    ...(returnTo ? { primary: t.readAndReturn, skip: null, disabled: false, onBack: goBack } : {}),
    ...(nameFailed ? { hint: t.nameNotSaved } : {}),
    onPrimary: async () => {
      // a name that will not save is said once; the next press goes on without it
      if (!await owner.save() && !nameFailed) { setNameFailed(true); return false; }
      uploads.read();
      if (!returnTo) return true;
      goBack();
      return false;
    },
  });

  return (
    <div className="grid gap-3" data-send>
      <div className="grid gap-1">
        <h1 className="text-2xl font-semibold leading-snug">{ai ? t.title : t.plainTitle}</h1>
        <p className="text-sm text-muted-foreground">{ai ? t.sub : t.plainSub}</p>
      </div>
      <label data-help="tour.setup.send.name" className="flex min-h-14 items-center gap-2.5 rounded-2xl border px-3 py-2 focus-within:border-foreground">
        <span className="grid min-w-0 flex-1">
          <span className="text-[13px] leading-snug text-muted-foreground">{t.name}</span>
          <input data-owner-name autoComplete="name" maxLength={80} value={owner.name} className="h-6 min-h-6! w-full min-w-0 bg-transparent text-start text-base font-semibold outline-none"
            onChange={(event) => { setNameFailed(false); owner.change(event.target.value); }} onBlur={() => void owner.save()} />
        </span>
        <Pencil aria-hidden="true" className="size-[17px] shrink-0" />
      </label>
      {banners.map(([what, then]) => (
        <p key={`${what}${then}`} role="alert" className="rounded-2xl bg-red-50 px-3 py-2.5 text-sm text-red-800" data-banner><strong className="font-semibold">{what}</strong> {then}</p>
      ))}
      <div className="grid grid-cols-2 gap-2">
        {single("logo")}
        {single("cover")}
        {ai && many("social")}
        {withMenu && many("menu")}
      </div>
      {down && <Problem title={t.down.title} note={t.down.note} action={t.tryAgain} onPress={uploads.retry} />}
      {!down && socialUnclear.length > 0 && <Problem photo={socialUnclear[0]!.url} title={t.unclear.social(socialUnclear.length)} note={t.unclear.others(social.length - socialProblems)} action={t.tryAgain} onPress={() => again("social", socialUnclear)} />}
      {!down && socialUnrelated.length > 0 && <Problem photo={socialUnrelated[0]!.url} title={t.unclear.unrelated(socialUnrelated.length)} note={t.unclear.others(social.length - socialProblems)} action={t.tryAgain} onPress={() => again("social", socialUnrelated)} />}
      {!down && menuUnclear.length > 0 && <Problem photo={menuUnclear[0]!.url} title={t.unclear.menu(menuUnclear.length)} note={t.unclear.others(menu.length - menuUnclear.length)} action={t.tryAgain} onPress={() => again("menu", menuUnclear)} />}
      {ai && !down && !socialProblems && !menuUnclear.length && (
        <div className="grid gap-2 pt-1" data-fill>
          <h2 className="text-sm font-semibold text-muted-foreground">{t.fill}</h2>
          <ul className="grid grid-cols-2 gap-x-2 gap-y-2">
            {[...t.filled, ...(withMenu ? [t.menu] : [])].map((line) => <li key={line} className="flex items-center gap-1.5 text-sm"><Check aria-hidden="true" className="size-4 shrink-0" />{line}</li>)}
          </ul>
          <p className="pt-1 text-sm text-muted-foreground">{withMenu ? t.limits : t.limit}</p>
        </div>
      )}
      {!ai && <p className="text-sm text-muted-foreground">{t.limit}</p>}
      <PhotoList t={t} locale={locale} title={t.sheet.title.social} items={social} open={open === "social"} onClose={() => setOpen(null)} onRemove={uploads.removeSocial}
        onMore={() => { setOpen(null); socialInput.current?.click(); }} />
      <PhotoList t={t} locale={locale} title={t.sheet.title.menu} page items={menu} open={open === "menu"} onClose={() => setOpen(null)} onRemove={uploads.removeMenu}
        onMore={() => { setOpen(null); menuInput.current?.click(); }} />
    </div>
  );
}
