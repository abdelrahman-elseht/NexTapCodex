// Owns the owner's "Telegram bot" screen: connect the bot (a one-use link) to the owner or one collaborator on one page, see
// who is connected, cancel a link, and disconnect. Owner only (the Worker refuses others, routes/owner-telegram.ts). The link
// is opened by the person it is for: the owner gets "Open Telegram", a collaborator's is shared or copied to them, since
// whoever presses Start with it is connected. The status is read again when the owner comes back to this page or presses
// Check now, never on a timer. Excludes the bot's own conversation (workers/phase1-foundation/src/bot).
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { ExternalLink } from "lucide-react";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/apps/shared/components/ui/alert-dialog";
import { Button, buttonVariants } from "@/apps/shared/components/ui/button";
import { ErrorState, LoadingState } from "@/apps/shared/data-state";
import { cn } from "@/apps/shared/utils";
import { clockTime, dateClockTime } from "@/apps/shared/clock";
import { ownerBusinessRequest } from "../api";
import { FeatureLock, lockedByPro, lockedTier, ProLock, usePlanFeatures } from "../plan-features";
import { asError, textLink } from "../ui";
import type { ContextProps, DiscoveryPage } from "../types";
import { grantsOn, type Person } from "./team/model";

type BotLink = { email: string; membershipId: string; membershipKind: string; pageId: string; linkedAt: string };
/** `account`: the Telegram account that is really connected; null (or absent) when Telegram could not say. */
type Status = { configured: boolean; link: BotLink | null; account?: { name: string; username: string | null } | null };
/** A link made on this screen; `to` is the collaborator's email, or null when it is the owner's own. */
type Pending = { url: string; expiresAt: string; to: string | null; pageId: string };
/** `cafe`: the business's name, given only when this person has more than one business. */
type Props = ContextProps & { pages: DiscoveryPage[]; cafe?: string | undefined };

const words = {
  en: {
    title: "Telegram bot", loading: "Loading",
    what: "Type to the bot in Telegram to change prices, mark items sold out, or ask about your sales.",
    unavailable: "The Telegram bot isn't available yet.",
    page: "Which page does it work on?", who: "Who uses it?", me: "Me",
    noHelper: "Someone missing? Let them see this page first",
    can: "You can change this page and see its sales from your chat.",
    helperCan: "They can change this page and see its sales from their chat, but only what you allow in People & access.",
    one: "One person at a time: connecting another one replaces the first.",
    connect: "Connect Telegram", connecting: "Making the link…",
    ready: "The link is ready", open: "Open Telegram", start: "In Telegram, press Start. Then come back here.",
    send: (email: string) => `Send it to ${email}. They open it on their own phone and press Start.`,
    notYours: "Don't open it yourself: that connects your Telegram instead.",
    copy: "Copy link", copied: "Link copied.", copyFailed: "Copy didn't work here. Press and hold the link to copy it.", share: "Share link",
    until: (time: string) => `Works once, until ${time}.`, expired: "That link has expired.", again: "Make a new link",
    check: "Check now", notYet: "Not connected yet.", cancel: "Cancel this link",
    connected: "Connected", to: "To", you: "You", account: "On Telegram", cafe: "Business", onPage: "Page", since: "Since",
    wrong: "Not the right person? Press Disconnect.",
    disconnect: "Disconnect", ask: "Disconnect Telegram?",
    askBody: "The bot stops answering this person. You can connect again later.", keep: "Keep it", disconnecting: "Disconnecting…",
  },
  ar: {
    title: "بوت تيليجرام", loading: "جارٍ التحميل",
    what: "اكتب للبوت على تيليجرام لتغيّر الأسعار، أو تسجّل ما نفد، أو تسأل عن مبيعاتك.",
    unavailable: "بوت تيليجرام غير متاح بعد.",
    page: "على أي صفحة يعمل؟", who: "من يستخدمه؟", me: "أنا",
    noHelper: "لا ترى أحد مساعديك؟ اسمح له برؤية الصفحة أولًا",
    can: "يمكنك تغيير هذه الصفحة ورؤية مبيعاتها من محادثتك.",
    helperCan: "يمكنه تغيير هذه الصفحة ورؤية مبيعاتها من محادثته، في حدود ما تسمح له به في «الأشخاص والصلاحيات».",
    one: "شخص واحد فقط: إذا ربطت شخصًا آخر حلّ محل الأول.",
    connect: "ربط تيليجرام", connecting: "جارٍ تجهيز الرابط…",
    ready: "الرابط جاهز", open: "افتح تيليجرام", start: "في تيليجرام اضغط Start (بدء)، ثم ارجع إلى هنا.",
    send: (email: string) => `أرسله إلى \u2068${email}\u2069. يفتحه على هاتفه ويضغط Start (بدء).`,
    notYours: "لا تفتحه بنفسك: سيربط تيليجرام الخاص بك أنت.",
    copy: "نسخ الرابط", copied: "تم نسخ الرابط.", copyFailed: "تعذر النسخ هنا. اضغط مطولًا على الرابط لنسخه.", share: "مشاركة الرابط",
    until: (time: string) => `يعمل مرة واحدة، حتى ${time}.`, expired: "انتهت صلاحية هذا الرابط.", again: "رابط جديد",
    check: "تحقق الآن", notYet: "لم يتم الربط بعد.", cancel: "إلغاء هذا الرابط",
    connected: "متصل", to: "مع", you: "أنت", account: "على تيليجرام", cafe: "النشاط", onPage: "الصفحة", since: "منذ",
    wrong: "ليس الشخص الصحيح؟ اضغط «إلغاء الربط».",
    disconnect: "إلغاء الربط", ask: "إلغاء ربط تيليجرام؟",
    askBody: "يتوقف البوت عن الرد على هذا الشخص. يمكنك الربط مجددًا لاحقًا.", keep: "إبقاء الربط", disconnecting: "جارٍ إلغاء الربط…",
  },
} as const;

const choice = "flex min-h-11 cursor-pointer items-center gap-3 rounded-lg border px-3 py-2 text-sm has-checked:border-primary";
const quiet = "inline-flex min-h-11 w-fit items-center text-sm text-muted-foreground";
const wide = "w-full text-base";

function Rows({ rows }: { rows: Array<[string, ReactNode]> }) {
  return <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1.5 text-sm">
    {rows.map(([name, value]) => <div key={name} className="contents">
      <dt className="text-muted-foreground">{name}</dt>
      <dd className="[overflow-wrap:anywhere]">{value}</dd>
    </div>)}
  </dl>;
}

/** Each business has a screen of its own: an answer that arrives after switching never lands on the other one. */
export default function TelegramBot(props: Props) {
  return <BusinessBot key={props.businessId} {...props} />;
}

function BusinessBot({ businessId, pageId, locale, pages, cafe }: Props) {
  const t = words[locale];
  const plan = usePlanFeatures(businessId);
  const [status, setStatus] = useState<Status | null>(null);
  const [people, setPeople] = useState<Person[]>([]);
  const [loadError, setLoadError] = useState<Error | null>(null);
  const [pickedPage, setPickedPage] = useState("");
  const [pickedPerson, setPickedPerson] = useState("");
  const [pending, setPending] = useState<Pending | null>(null);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState("");
  const [note, setNote] = useState("");
  const [asking, setAsking] = useState(false);
  const [, setNow] = useState(0);
  // Counts reads and changes: a read that a later one or a change has overtaken is dropped, never shown as the truth.
  const turn = useRef(0);
  const cameBack = useRef(0);
  const readyRef = useRef<HTMLHeadingElement>(null);

  async function load() {
    setLoadError(null);
    try {
      const [read, team] = await Promise.all([
        ownerBusinessRequest<Status>(businessId, "/telegram"),
        ownerBusinessRequest<{ collaborators: Person[] }>(businessId, "/collaborators"),
      ]);
      setPeople(team.collaborators);
      setStatus(read);
    } catch (error) {
      setLoadError(asError(error));
    }
  }
  useEffect(() => { void load(); }, []);

  /** Was Start pressed meanwhile? `asked`: the owner pressed Check now, so the answer is said either way. */
  async function readAgain(asked: boolean) {
    const mine = ++turn.current;
    if (asked) { setNote(""); setActionError(""); }
    try {
      const read = await ownerBusinessRequest<Status>(businessId, "/telegram");
      if (mine !== turn.current) return;
      setStatus(read);
      if (read.link) { setPending(null); setNote(""); setActionError(""); } else if (asked) setNote(t.notYet);
    } catch (error) {
      if (asked && mine === turn.current) setActionError(asError(error).message);
    }
  }

  // Start is pressed in Telegram, in another tab, window or app: what happened shows when the owner comes back here.
  useEffect(() => {
    const back = () => {
      // one return fires both events
      if (document.visibilityState !== "visible" || Date.now() - cameBack.current < 400) return;
      cameBack.current = Date.now();
      setNow(Date.now());
      if (status) { if (!busy) void readAgain(false); } else if (loadError) void load();
    };
    document.addEventListener("visibilitychange", back);
    window.addEventListener("focus", back);
    return () => { document.removeEventListener("visibilitychange", back); window.removeEventListener("focus", back); };
  });

  // One redraw at the moment the link stops working.
  useEffect(() => {
    if (!pending) return;
    readyRef.current?.focus();
    const timer = window.setTimeout(() => setNow(Date.now()), Math.max(0, Date.parse(pending.expiresAt) - Date.now()) + 250);
    return () => window.clearTimeout(timer);
  }, [pending]);

  const page = pages.find((one) => one.pageId === (pickedPage || pageId)) ?? pages[0];
  const chosenPage = page?.pageId ?? pageId;
  const active = people.filter((one) => one.active);
  const helpers = active.filter((one) => grantsOn(one, chosenPage).includes("page:read"));
  const helper = helpers.find((one) => one.membershipId === pickedPerson) ?? null;
  const forget = () => { setPending(null); setActionError(""); setNote(""); };

  /** One change at a time: the buttons are off while it runs, and a read already on its way is out of date. */
  async function change(work: () => Promise<void>) {
    setBusy(true);
    setActionError("");
    setNote("");
    turn.current += 1;
    try {
      await work();
    } catch (error) {
      setActionError(asError(error).message);
    } finally {
      setBusy(false);
    }
  }
  const connect = () => change(async () => {
    const made = await ownerBusinessRequest<{ url: string; expiresAt: string }>(businessId, "/telegram/link-code",
      { method: "POST", body: JSON.stringify({ pageId: chosenPage, ...(helper ? { membershipId: helper.membershipId } : {}) }) });
    setPending({ ...made, to: helper?.email ?? null, pageId: chosenPage });
  });
  /** Disconnects whoever is connected, and ends a link not used yet. */
  const close = () => change(async () => {
    await ownerBusinessRequest(businessId, "/telegram/link", { method: "DELETE" });
    setStatus((now) => now && { ...now, link: null, account: null });
    setPending(null);
  });

  async function copy(url: string) {
    try {
      await navigator.clipboard.writeText(url);
      setNote(t.copied);
    } catch {
      setNote(t.copyFailed);
    }
  }

  const link = status?.link ?? null;
  const tier = lockedTier(plan, "telegramBot");
  const lock = tier === null ? null : lockedByPro(plan, "telegramBot") ? <ProLock feature="telegramBot" locale={locale} /> : <FeatureLock feature="telegramBot" tier={tier} locale={locale} />;
  const expired = pending !== null && Date.parse(pending.expiresAt) <= Date.now();
  const cafeRow: Array<[string, ReactNode]> = cafe ? [[t.cafe, <bdi>{cafe}</bdi>]] : [];
  /** Which café this is about, said only when there is more than one it could be. */
  const place = (id: string): Array<[string, ReactNode]> => {
    const title = pages.length > 1 ? pages.find((one) => one.pageId === id)?.title : undefined;
    return [...cafeRow, ...(title ? [[t.onPage, <bdi>{title}</bdi>] as [string, ReactNode]] : [])];
  };

  function connectedView(to: BotLink) {
    const account = status?.account;
    return <>
      {lock}
      <section className="grid gap-2 rounded-xl bg-muted p-4" aria-labelledby="telegram-connected" data-testid="telegram-connected" data-help="tour.telegram.connected">
        <h2 id="telegram-connected" className="text-base font-semibold">{t.connected}</h2>
        <Rows rows={[
          [t.to, <>{to.membershipKind === "owner" && <>{t.you} · </>}<bdi dir="ltr">{to.email}</bdi></>],
          ...(account ? [[t.account, <><bdi>{account.name}</bdi>{account.username && <> <bdi dir="ltr">(@{account.username})</bdi></>}</>] as [string, ReactNode]] : []),
          ...place(to.pageId),
          [t.since, <bdi>{dateClockTime(to.linkedAt, locale, { day: "numeric", month: "short", year: "numeric" })}</bdi>],
        ]} />
      </section>
      <div className="grid gap-2">
        {account && <p className="text-sm text-muted-foreground">{t.wrong}</p>}
        <Button type="button" variant="outline" size="touch-lg" className={wide} disabled={busy} onClick={() => setAsking(true)}>
          {busy ? t.disconnecting : t.disconnect}
        </Button>
      </div>
    </>;
  }

  function linkView(made: Pending) {
    const rows = place(made.pageId), canShare = typeof navigator.share === "function";
    return <section className="grid gap-3" aria-labelledby="telegram-ready" data-testid="telegram-link" data-help="tour.telegram.link">
      <h2 id="telegram-ready" ref={readyRef} tabIndex={-1} className="text-base font-semibold outline-none">{t.ready}</h2>
      {rows.length > 0 && <Rows rows={rows} />}
      {made.to === null ? <>
        <p className="text-sm">{t.start}</p>
        <a href={made.url} target="_blank" rel="noreferrer" className={cn(buttonVariants({ size: "touch-lg" }), wide, "gap-2")}>
          <ExternalLink aria-hidden="true" className="size-5" />{t.open}
        </a>
      </> : <>
        <p className="text-sm [overflow-wrap:anywhere]">{t.send(made.to)} <span className="font-medium">{t.notYours}</span></p>
        <p dir="ltr" className="rounded-md bg-muted p-3 text-sm select-all [overflow-wrap:anywhere]">{made.url}</p>
        {canShare && <Button type="button" size="touch-lg" className={wide}
          onClick={() => void navigator.share({ url: made.url }).catch(() => undefined)}>{t.share}</Button>}
        <Button type="button" variant={canShare ? "secondary" : "default"} size="touch-lg" className={wide} onClick={() => void copy(made.url)}>{t.copy}</Button>
      </>}
      <p className="text-sm text-muted-foreground">{t.until(clockTime(made.expiresAt, locale))}</p>
      <div className="flex flex-wrap justify-between gap-x-4">
        <button type="button" className={textLink} disabled={busy} onClick={() => void readAgain(true)}>{t.check}</button>
        <button type="button" className={quiet} disabled={busy} onClick={() => void close()}>{t.cancel}</button>
      </div>
    </section>;
  }

  function choicesView() {
    return <>
      {cafeRow.length > 0 && <Rows rows={cafeRow} />}
      {pages.length > 1 && <fieldset data-help="tour.telegram.page" className="grid gap-2">
        <legend className="mb-2 text-sm font-medium">{t.page}</legend>
        {pages.map((one) => <label key={one.pageId} className={choice}>
          <input type="radio" name="telegram-page" className="size-5 shrink-0 accent-primary" checked={one.pageId === chosenPage} disabled={busy}
            onChange={() => { setPickedPage(one.pageId); forget(); }} />
          <bdi className="min-w-0 [overflow-wrap:anywhere]">{one.title}</bdi>
        </label>)}
      </fieldset>}
      {active.length > 0 && <div className="grid">
        {helpers.length > 0 && <fieldset data-help="tour.telegram.who" className="grid gap-2">
          <legend className="mb-2 text-sm font-medium">{t.who}</legend>
          {[null, ...helpers].map((one) => <label key={one?.membershipId ?? "me"} className={choice}>
            <input type="radio" name="telegram-who" className="size-5 shrink-0 accent-primary" checked={helper === one} disabled={busy}
              onChange={() => { setPickedPerson(one?.membershipId ?? ""); forget(); }} />
            {one ? <bdi dir="ltr" className="min-w-0 [overflow-wrap:anywhere]">{one.email}</bdi> : t.me}
          </label>)}
        </fieldset>}
        {helpers.length < active.length && <Link to={`../../${encodeURIComponent(chosenPage)}/collaborators`} relative="path"
          className={`${quiet} underline underline-offset-4`}>{t.noHelper}</Link>}
      </div>}
      <div className="grid gap-3">
        {expired && <p role="status" className="text-sm font-medium">{t.expired}</p>}
        <p className="text-sm text-muted-foreground">{helper ? t.helperCan : t.can} {t.one}</p>
        <Button type="button" size="touch-lg" data-help="tour.telegram.connect" className={wide} disabled={busy} onClick={() => void connect()}>
          {busy ? t.connecting : expired ? t.again : t.connect}
        </Button>
      </div>
    </>;
  }

  function body() {
    if (!status || plan === undefined) return loadError ? null : <LoadingState label={t.loading} />;
    if (link) return connectedView(link);
    if (!status.configured) return <p role="status" data-testid="telegram-unavailable" className="rounded-md border border-dashed p-3 text-sm">{t.unavailable}</p>;
    if (lock) return lock;
    return pending && !expired ? linkView(pending) : choicesView();
  }

  return (
    <div data-testid="owner-main" data-page="owner-telegram">
      <div className="mx-auto grid w-full max-w-lg gap-4">
        <div className="grid gap-1">
          <h1 className="text-2xl font-semibold tracking-tight">{t.title}</h1>
          <p className="text-sm text-muted-foreground">{t.what}</p>
        </div>
        {loadError && <ErrorState error={{ code: "telegram_unavailable", message: loadError.message }} onRetry={() => void load()} />}
        {body()}
        {/* Always there, so a screen reader hears what is put in it. */}
        <p role="status" className="text-sm text-muted-foreground empty:hidden">{note}</p>
        {actionError && <p role="alert" className="text-sm text-destructive">{actionError}</p>}
      </div>
      <AlertDialog open={asking && link !== null} onOpenChange={setAsking}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t.ask}</AlertDialogTitle>
            <AlertDialogDescription>{t.askBody}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel size="touch">{t.keep}</AlertDialogCancel>
            <AlertDialogAction size="touch" variant="destructive" onClick={() => { setAsking(false); void close(); }}>{t.disconnect}</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
