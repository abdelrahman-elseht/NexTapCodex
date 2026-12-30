// Owns the one notice before the owner's Publish that starts ordering times ("Orders will follow your hours"), for the
// page editor's Publish and the setup wizard's. It is asked for only before a page's first
// publish (a live page follows the times already) and when publishing would block something. Publish goes on, "Change the times" and Cancel publish nothing. When the check itself
// fails nothing is published either. Excludes publishing (publish.ts) and the order types window.
import { useRef, useState } from "react";
import { ownerGet } from "@/apps/owner/api";
import type { OwnerOrderModes } from "@/workers/phase1-foundation/src/domain/order-modes";
import { ConfirmSheet, type ConfirmAction } from "../onboarding/confirm-sheet";
import { pick, type Locale } from "./copy";
import { publishStartsTimes } from "./editors/order-times-model";

export function noticeContent(locale: Locale, failed: boolean, on: { publish: () => void; change: () => void; cancel: () => void }): { title: string; body: string; actions: ConfirmAction[]; help?: string } {
  const cancel: ConfirmAction = { label: pick(locale, "Cancel", "إلغاء"), variant: "ghost", onPress: on.cancel };
  if (failed) {
    return {
      title: pick(locale, "Nothing was published", "لم يُنشر شيء"),
      body: pick(locale, "We could not check your order times. Check your connection and try again.", "لم نتمكن من مراجعة مواعيد الطلبات. تحقق من الاتصال بالإنترنت وحاول مرة أخرى."),
      actions: [{ label: pick(locale, "Try again", "حاول مرة أخرى"), onPress: on.publish }, cancel],
    };
  }
  return {
    help: "pages.publish-times",
    title: pick(locale, "Orders will follow your hours", "ستتبع الطلبات مواعيدك"),
    body: pick(locale, "After you publish, guests can send orders only at each order type's times. Unless you changed them, those are your opening hours.",
      "بعد النشر، يستطيع العملاء إرسال الطلبات في مواعيد كل نوع طلب فقط. وإذا لم تغيّرها فهي مواعيد العمل."),
    actions: [{ label: pick(locale, "Publish", "نشر"), onPress: on.publish }, { label: pick(locale, "Change the times", "غيّر المواعيد"), variant: "outline", onPress: on.change }, cancel],
  };
}

/** Publishes at once when no notice is due; otherwise hands `publish` to `ask`. `failed` when the check could not be read. */
export async function publishAfterNotice(read: () => Promise<OwnerOrderModes>, publish: () => void, ask: (failed: boolean) => void, now = new Date()): Promise<void> {
  let due: boolean;
  try { due = publishStartsTimes(await read(), now); } catch { return ask(true); }
  if (due) ask(false); else publish();
}

type Asked = { publish: () => void; failed: boolean; retry: () => void };

export function useOrderTimesNotice({ businessId, pageId, locale, flush, onChangeTimes }: {
  businessId: string; pageId: string; locale: Locale; flush: () => Promise<void>; onChangeTimes: () => void;
}) {
  const [asked, setAsked] = useState<Asked | null>(null);
  const running = useRef(false);
  // the screen shows its Publish as busy while the check runs, so a press is never silent
  const [checking, setChecking] = useState(false);

  /** `publish` as the screen would have called it; `beforeAsk` closes what the notice would sit on. */
  async function guard(publish: () => void, beforeAsk?: () => void): Promise<void> {
    if (running.current) return;
    running.current = true;
    setChecking(true);
    try {
      // The notice reads the saved draft, so what is still being saved goes first.
      await publishAfterNotice(async () => { await flush(); return ownerGet<OwnerOrderModes>(businessId, pageId, "/order-modes"); }, publish,
        (failed) => { beforeAsk?.(); setAsked({ publish, failed, retry: () => void guard(publish, beforeAsk) }); });
    } finally {
      running.current = false;
      setChecking(false);
    }
  }

  const close = () => setAsked(null);
  const content = noticeContent(locale, asked?.failed ?? false, {
    publish: () => { close(); if (asked?.failed) asked.retry(); else asked?.publish(); },
    change: () => { close(); onChangeTimes(); },
    cancel: close,
  });
  return { guard, checking, sheet: <ConfirmSheet open={asked !== null} onClose={close} {...content} /> };
}
