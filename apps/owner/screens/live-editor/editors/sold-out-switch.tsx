// Owns the "Sold out today" switch shared by the item window and the Catalog screen: it saves at once (PUT
// /catalog/products/:id/sold-out), which republishes the live page, and says in one line what guests now see.
// Excludes the catalog draft: the switch is live state, so it never waits for Done, Save or Publish.
import { useState } from "react";
import { ownerPost, ownerPut } from "@/apps/owner/api";
import { asError } from "@/apps/owner/ui";
import { pick, type Locale } from "../copy";
import { SwitchRow } from "./controls";

export type SoldOutResult = { soldOutUntilUtc: string | null; live: boolean; publishError?: string };

/** Whether a product the server marked sold out is still sold out (it turns itself off at 04:00 branch time). */
export function isSoldOutNow(until: string | null | undefined, now = Date.now()): boolean {
  return typeof until === "string" && Date.parse(until) > now;
}

export function setSoldOut(businessId: string, pageId: string, productId: string, soldOut: boolean): Promise<SoldOutResult> {
  return ownerPut<SoldOutResult>(businessId, pageId, `/catalog/products/${encodeURIComponent(productId)}/sold-out`,
    { soldOut, idempotencyKey: crypto.randomUUID() });
}

/** "Sell all again": these items back on sale with one request and one republish. */
export function sellAllAgain(businessId: string, pageId: string, productIds: string[]): Promise<SoldOutResult> {
  return ownerPost<SoldOutResult>(businessId, pageId, "/catalog/sold-out/clear", { productIds, idempotencyKey: crypto.randomUUID() });
}

/** What a lesson is told: live for guests; kept until the page is published (never published); kept, but the page could
 *  not be updated. The last two are never called live. */
export const soldOutState = (result: SoldOutResult) => (result.live ? "published" : result.publishError ? "saved" : "offline");

/** The line under the switch after a change. */
export function soldOutNote(result: SoldOutResult, locale: Locale): string {
  if (!result.live) {
    return result.publishError
      ? pick(locale, "Saved. Guests see it after you publish the page again.", "تم الحفظ. سيظهر للعملاء بعد نشر الصفحة مرة أخرى.")
      : pick(locale, "Saved. Guests see it once the page is published.", "تم الحفظ. سيظهر للعملاء عند نشر الصفحة.");
  }
  return result.soldOutUntilUtc
    ? pick(locale, "Guests now see it as sold out. It comes back by itself at 4 AM.", "يرى العملاء الآن أنه نفد. سيعود تلقائيًا الساعة 4 صباحًا.")
    : pick(locale, "Guests can order it again.", "يمكن للعملاء طلبه مرة أخرى.");
}

/** The switch's state and what to say about it, for the switch beside a product and the one on the Products list. */
export function useSoldOut({ businessId, pageId, productId, until, locale, onChange }: {
  businessId: string; pageId: string; productId: string; until: string | null | undefined; locale: Locale;
  onChange?: ((until: string | null) => void) | undefined;
}) {
  // What this switch last set, until the product it is given says something newer.
  const [set, setSet] = useState<{ soldOut: boolean; over: string | null | undefined } | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const [failed, setFailed] = useState(false);
  const [state, setState] = useState<string>("idle");
  const soldOut = set && (busy || set.over === until) ? set.soldOut : isSoldOutNow(until);

  async function toggle(next: boolean) {
    if (busy) return;
    setBusy(true); setSet({ soldOut: next, over: until }); setNote(""); setFailed(false); setState("saving");
    try {
      const result = await setSoldOut(businessId, pageId, productId, next);
      setSet({ soldOut: isSoldOutNow(result.soldOutUntilUtc), over: onChange ? result.soldOutUntilUtc : until });
      setNote(soldOutNote(result, locale));
      setState(soldOutState(result));
      onChange?.(result.soldOutUntilUtc);
    } catch (reason) {
      setSet({ soldOut: !next, over: until });
      setFailed(true);
      setState("failed");
      const code = (reason as { code?: unknown } | null)?.code;
      setNote(code === "catalog_product_not_found"
        ? pick(locale, "Save the item first, then mark it sold out.", "احفظ المنتج أولًا ثم اجعله نافدًا.")
        : asError(reason).message || pick(locale, "It could not be changed. Try again.", "تعذر التغيير. حاول مرة أخرى."));
    } finally {
      setBusy(false);
    }
  }

  // The line speaks of what this switch last did: once the product says otherwise ("Sell all again"), it is dropped.
  const said = set && !busy && set.over !== until ? "" : note;

  return { soldOut, busy, note: said, failed, state, toggle };
}

export function SoldOutSwitch(props: {
  businessId: string; pageId: string; productId: string; until: string | null | undefined; locale: Locale;
  onChange?: (until: string | null) => void;
  /** Says nothing until the switch is on or has just answered, where room matters. */
  brief?: boolean;
}) {
  const { locale } = props;
  const { soldOut, busy, note, failed, state, toggle } = useSoldOut(props);
  return (
    <div className="grid gap-1" aria-busy={busy} data-help="catalog.product.sold-out" data-help-state={state}>
      <SwitchRow checked={soldOut} onCheckedChange={(next) => void toggle(next)} label={pick(locale, "Sold out today", "نفد اليوم")} />
      <p role={failed ? "alert" : "status"} hidden={props.brief && !note && !soldOut} className={failed ? "text-sm text-destructive" : "text-sm text-muted-foreground"}>
        {note || pick(locale, "Guests see it as sold out and can't order it. It comes back by itself at 4 AM.", "يراه العملاء نافدًا ولا يمكنهم طلبه. يعود تلقائيًا الساعة 4 صباحًا.")}
      </p>
    </div>
  );
}
