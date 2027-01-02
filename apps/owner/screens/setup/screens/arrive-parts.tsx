// Owns the drawn pieces of the "arrive" screen of the new setup: the WhatsApp box with the message that arrives, and the
// windows for the number, the counter phone and the waiter page. Excludes their state (arrive.tsx, arrive-phones.ts).
import { MessageCircle, Pencil, Plus } from "lucide-react";
import { Button } from "@/apps/shared/components/ui/button";
import { Input } from "@/apps/shared/components/ui/input";
import { LoadingState } from "@/apps/shared/data-state";
import { addManagerLabel, managerFirst } from "@/apps/owner/screens/loyalty-parts/errors";
import { WaiterCode, useWaiterCode } from "@/apps/owner/screens/waiter-link";
import { wordsFor } from "@/apps/owner/screens/live-editor/editors/visitor-messages";
import type { VisitorMessages } from "@/workers/phase1-foundation/src/domain/profile-visitor-settings";
import type { PagerSupport } from "@/apps/owner/pager-devices";
import type { ArriveCopy } from "./arrive-copy";
import type { ExampleOrder } from "./arrive-model";
import type { Lang } from "./menu-model";
import { SetupSheet } from "./setup-sheet";

const price = (minor: number, unit: string) => `${(minor / 100).toFixed(2)} ${unit}`;

/** The page's WhatsApp number, and a short form of the order that arrives on it, in the page's own words. */
export function WhatsappBox({ t, locale, number, unsure, order, messages, unit, onChange }: {
  t: ArriveCopy; locale: Lang; number: string; unsure: boolean; order: ExampleOrder | null; messages: VisitorMessages | undefined; unit: string; onChange: () => void;
}) {
  const words = wordsFor(locale, messages);
  return (
    <div className="grid gap-2 rounded-2xl border p-3" data-whatsapp>
      <div className="flex items-center gap-3">
        <span aria-hidden="true" className="grid size-11 shrink-0 place-content-center rounded-xl bg-muted"><MessageCircle className="size-5" /></span>
        <span className="grid min-w-0 flex-1">
          <span className="font-semibold">{number ? t.onWhatsapp : t.noWhatsapp}</span>
          {number && <span className="text-sm break-all text-muted-foreground"><bdi dir="ltr">{number}</bdi></span>}
        </span>
        <Button type="button" variant="outline" size="touch-icon" aria-label={number ? t.changeNumber : t.addNumber} data-change-number data-help="tour.setup.arrive.number" onClick={onChange}><Pencil aria-hidden="true" /></Button>
      </div>
      {(!number || unsure) && <p role="status" className="text-sm text-destructive">{number ? t.fromPhotos : t.noWhatsappNote}</p>}
      {order && (
        <figure aria-label={t.preview} className="rounded-xl bg-[#efe7dd] p-2 dark:bg-muted">
          <div className="grid rounded-lg bg-emerald-100 px-3 py-2 text-[13px] leading-relaxed text-foreground dark:bg-emerald-950" data-preview>
            <span className="font-semibold">{words[order.mode]} · <bdi>{t.order}</bdi></span>
            {order.items.map((item, index) => <span key={index} className="break-words">• <bdi>{item.name}</bdi>{"\u00a0×\u00a01"}</span>)}
            <span className="font-semibold">{words.total}: <bdi>{price(order.totalMinor, unit)}</bdi></span>
          </div>
          {order.made && <figcaption className="pt-1 text-center text-xs text-muted-foreground">{t.example}</figcaption>}
        </figure>
      )}
    </div>
  );
}

export function NumberSheet({ t, locale, open, value, problem, onType, onSave, onClose }: {
  t: ArriveCopy; locale: Lang; open: boolean; value: string; problem: string; onType: (text: string) => void; onSave: () => void; onClose: () => void;
}) {
  return (
    <SetupSheet open={open} locale={locale} title={t.numberTitle} onClose={onClose}>
      <form className="grid gap-3" noValidate onSubmit={(event) => { event.preventDefault(); onSave(); }}>
        <label className="grid gap-1.5 text-sm font-medium">{t.numberLabel}
          <Input type="tel" inputMode="tel" autoComplete="off" dir="ltr" maxLength={200} className="h-12 text-base" value={value}
            aria-invalid={problem ? true : undefined} onChange={(event) => onType(event.target.value)} />
        </label>
        {problem ? <p role="alert" className="text-sm text-destructive">{problem}</p> : <p className="text-sm text-muted-foreground">{t.numberNote}</p>}
        <Button type="submit" size="touch-lg" className="w-full text-base font-semibold">{t.save}</Button>
      </form>
    </SetupSheet>
  );
}

/** The three steps to make a phone ring at the counter, and connecting this one. There is no connect by QR code. */
export function ConnectSheet({ t, locale, loyalty, open, support, here, connected, broken, connecting, problem, onConnect, onClose, onAddManager, managerAdded }: {
  t: ArriveCopy; locale: Lang; loyalty: boolean; open: boolean; support: PagerSupport;
  /** What to say about this phone. */ here: string | null; /** This phone is on the list. */ connected: boolean; /** On the list, but it will not ring. */ broken: boolean;
  connecting: boolean; problem: string | null; onConnect: () => void; onClose: () => void;
  /** Given while the page has no manager: step 3 cannot be done until one is added. */ onAddManager: (() => void) | undefined;
  /** Said once one is added here. */ managerAdded: string;
}) {
  return (
    <SetupSheet open={open} locale={locale} title={t.counter} onClose={onClose}>
      <ol className="grid">
        {t.steps(loyalty).map(([title, sub], index) => (
          <li key={title} className="flex items-center gap-3 border-b py-2.5">
            <span aria-hidden="true" className="grid size-11 shrink-0 place-content-center rounded-full bg-muted font-bold">{index + 1}</span>
            <span className="grid min-w-0"><span className="font-semibold">{title}</span><span className="text-sm text-muted-foreground">{sub}</span></span>
          </li>
        ))}
      </ol>
      {onAddManager && (
        <div className="grid gap-2 rounded-2xl bg-muted p-3" data-no-manager>
          <p role="status" className="text-sm">{managerFirst(locale === "ar")}</p>
          <Button type="button" variant="outline" size="touch" data-add-manager className="h-auto justify-self-start bg-background whitespace-normal" onClick={onAddManager}>
            <Plus aria-hidden="true" />{addManagerLabel(locale === "ar")}
          </Button>
        </div>
      )}
      {managerAdded && <p role="status" className="text-sm">{managerAdded}</p>}
      {support !== "ok" && <p className="text-sm">{t.support[support]}</p>}
      {here && <p role="status" className="text-sm">{here}</p>}
      {problem && <p role="alert" className="text-sm text-destructive">{t.errors[problem] ?? problem}</p>}
      {connected && !broken ? <Button type="button" size="touch-lg" className="w-full text-base font-semibold" onClick={onClose}>{t.done}</Button> : (
        <Button type="button" size="touch-lg" className="h-auto min-h-12 w-full text-base font-semibold whitespace-normal" data-connect
          disabled={connecting || support !== "ok"} aria-busy={connecting} onClick={onConnect}>
          {connecting ? t.connecting : broken ? t.connectAgain : t.connectHere}
        </Button>
      )}
    </SetupSheet>
  );
}

function WaiterBody({ t, locale, businessId, pageId }: { t: ArriveCopy; locale: Lang; businessId: string; pageId: string }) {
  const { share, address, picture } = useWaiterCode(businessId, pageId, true);
  if (address) return <WaiterCode locale={locale} address={address} picture={picture} />;
  return share ? <p className="text-sm">{t.waiterLater}</p> : <LoadingState />;
}

export function WaiterSheet({ t, locale, businessId, pageId, open, onClose }: {
  t: ArriveCopy; locale: Lang; businessId: string; pageId: string; open: boolean; onClose: () => void;
}) {
  return (
    <SetupSheet open={open} locale={locale} title={t.waiter} onClose={onClose}>
      <WaiterBody t={t} locale={locale} businessId={businessId} pageId={pageId} />
    </SetupSheet>
  );
}
