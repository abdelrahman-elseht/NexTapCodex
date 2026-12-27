// "Waiter page" on the Pager devices screen (X-8, docs/specs/ui-refactor/WAITER_SCREEN.md): the page a waiter opens on
// their own phone to scan a customer's order code, as a QR to scan from the owner's phone and a link to send. One line,
// opening in place, shown only where that page exists (GET share?waiter). The QR code is drawn here, only once opened.
import { useEffect, useState } from "react";
import { Copy, Share2 } from "lucide-react";
import { Button } from "@/apps/shared/components/ui/button";
import { absoluteProfileUrl } from "@/apps/shared/qr/profile-qr-files";
import { isDefaultQrStyle, type QrStyle } from "@/workers/phase1-foundation/src/domain/qr-style";
import { ownerGet } from "../api";
import { SettingLine, type LineState } from "../setting-line";

type Share = { style: QrStyle; waiterUrl?: string | null };
const DEEP_GOLD: QrStyle["colors"] = ["#76551D", "#8A6524", "#76551D"];

/** Where the waiter page is, and its QR code once `open`: `share` is null until read, and `address` when there is none. */
export function useWaiterCode(businessId: string, pageId: string, open: boolean) {
  const [share, setShare] = useState<Share | null>(null);
  const [picture, setPicture] = useState("");

  useEffect(() => {
    let current = true;
    setShare(null);
    setPicture("");
    // a failed read leaves the line out: the screen's own work is the phones
    ownerGet<Share>(businessId, pageId, "/share?waiter").then((value) => { if (current) setShare(value); }, () => undefined);
    return () => { current = false; };
  }, [businessId, pageId]);

  const address = share?.waiterUrl ? absoluteProfileUrl(share.waiterUrl) : null;
  useEffect(() => {
    if (!open || !address || picture) return;
    let current = true;
    void import("@/apps/shared/qr/branded-qr").then(({ renderBrandedQrSvg }) => {
      // The café's colours; NexTap's own pale gold becomes the waiter page's deep gold, which cameras read far better on
      // white (WAITER_SCREEN.md). A logo photo stays off this code, so nothing more is read.
      const own = share!.style, colors = isDefaultQrStyle(own) ? DEEP_GOLD : own.colors;
      const style = { ...own, colors, logo: own.logo === "business" ? "none" as const : own.logo };
      if (current) setPicture(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(renderBrandedQrSvg(address, style))}`);
    }, () => undefined);
    return () => { current = false; };
  }, [open, address]);

  return { share, address, picture };
}

/** The waiter page's code, address, and the ways to send it. */
export function WaiterCode({ locale, address, picture }: { locale: "en" | "ar"; address: string; picture: string }) {
  const tr = (en: string, ar: string) => (locale === "ar" ? ar : en);
  const [status, setStatus] = useState("");
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(address);
      setStatus(tr("Link copied.", "تم نسخ الرابط."));
    } catch {
      setStatus(tr("Copy didn't work here. Press and hold the link to copy it.", "تعذر النسخ هنا. اضغط مطولًا على الرابط لنسخه."));
    }
  };
  // closing the phone's share window is not an error
  const send = () => void navigator.share({ title: tr("Waiter page", "صفحة النادل"), url: address }).catch(() => undefined);

  return (
    <div className="grid justify-items-center gap-3 text-center">
      <p className="text-sm">{tr("The waiter scans this with their phone. The page opens, and there they scan the customer's order code.",
        "يمسح النادل هذا الرمز بهاتفه فتفتح الصفحة، ومنها يمسح كود طلب العميل.")}</p>
      <div className="rounded-xl border bg-white p-2" style={{ width: 238, height: 238 }} data-help="pager.waiter-qr">
        {picture && <img src={picture} width={220} height={220} alt={tr("QR code for the waiter page", "رمز QR لصفحة النادل")} />}
      </div>
      <p dir="ltr" className="w-full break-all rounded-md bg-muted px-3 py-2 text-sm">{address}</p>
      <div className="flex flex-wrap justify-center gap-2" data-help="pager.waiter-send">
        {typeof navigator.share === "function" && <Button type="button" size="touch" variant="outline" onClick={send}><Share2 aria-hidden="true" />{tr("Send the link", "إرسال الرابط")}</Button>}
        <Button type="button" size="touch" variant="outline" onClick={() => void copy()}><Copy aria-hidden="true" />{tr("Copy link", "نسخ الرابط")}</Button>
      </div>
      {status && <p role="status" className="text-sm text-muted-foreground">{status}</p>}
    </div>
  );
}

export function WaiterLink({ businessId, pageId, locale, open, onToggle }: LineState & { businessId: string; pageId: string; locale: "en" | "ar" }) {
  const tr = (en: string, ar: string) => (locale === "ar" ? ar : en);
  const { share, address, picture } = useWaiterCode(businessId, pageId, open);

  // read, and there is none: the lesson says why (nothing is drawn)
  if (!address) return share && <span className="sr-only" data-help="pager.waiter-none" />;

  return (
    <div className="border-t" data-testid="waiter-link">
      <SettingLine id="waiter" data-help="pager.waiter" name={tr("Waiter page", "صفحة النادل")} value={tr("Link and QR code", "رابط ورمز QR")} open={open} onToggle={onToggle}>
        <WaiterCode key={address} locale={locale} address={address} picture={picture} />
      </SettingLine>
    </div>
  );
}
