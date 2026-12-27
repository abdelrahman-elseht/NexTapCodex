// Owner "Share & QR" screen for one page (the main page or one branch): the page's own /b/ address, its QR in the look
// NexTap staff set for the business, and Share, Copy, Print, PNG and SVG. Each branch has its own screen; the branch list
// comes from the owner's discovery, so only pages this person can open are offered. On the owner's phone the code forms
// with the Wi-Fi QR's gold animation and the settled animation stays as the code (no swap). Share sends the QR as a PNG
// with the link where the phone can share files, else the link alone. Owners cannot change the look here.
// A page that is not live has no code to print or send, only the way to publish it and Copy link (TASKS.md H-10).
import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { Copy, Download, Lock, Printer, Share2 } from "lucide-react";
import { Button } from "@/apps/shared/components/ui/button";
import { ErrorState, LoadingState } from "@/apps/shared/data-state";
import { qrSymbol, renderBrandedQrSvg, type QrLogoImage } from "@/apps/shared/qr/branded-qr";
import { absoluteProfileUrl, downloadFile, logoForQr, printQrSheet, qrFileName, svgBlob, svgToPng } from "@/apps/shared/qr/profile-qr-files";
import type { QrStyle } from "@/workers/phase1-foundation/src/domain/qr-style";
import { ownerGet, ownerRaw } from "../../api";
import { contactName, contactUrl } from "../../contact";
import { asError, Frame, PageHeader, pathFor } from "../../ui";
import type { DiscoveryPage } from "../../types";
import { playSwarm, swarmFits } from "./gold-swarm";

type ShareDetails = {
  businessName: string;
  style: QrStyle;
  logoFile: string | null;
  page: { pageId: string; pageKind: string; title: string; slug: string; url: string | null; live: boolean; turnedOff?: boolean };
};

const QR_SIZE = 240;

/** `mayEdit` false (a team member who cannot change the page) offers no Publish button, as on Home. */
export default function ShareScreen({ businessId, pageId, locale, pages, mayEdit = true }: { businessId: string; pageId: string; locale: "en" | "ar"; pages: DiscoveryPage[]; mayEdit?: boolean }) {
  const en = locale === "en";
  const [details, setDetails] = useState<ShareDetails | null>(null);
  const [svg, setSvg] = useState<string | null>(null);
  const [error, setError] = useState<Error | null>(null);
  const [status, setStatus] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [sharePng, setSharePng] = useState<File | null>(null);

  useEffect(() => {
    let current = true;
    setDetails(null);
    setSvg(null);
    setError(null);
    setStatus("");
    (async () => {
      const share = await ownerGet<ShareDetails>(businessId, pageId, "/share");
      if (!current) return;
      setDetails(share);
      // Not live: nothing is drawn, so there is nothing to print, share or download.
      if (!share.page.url || share.page.live === false) return;
      let image: QrLogoImage | null = null;
      if (share.style.logo === "business" && share.logoFile) {
        // A missing or unreadable logo leaves the code without one; it still scans.
        image = await ownerRaw(businessId, pageId, `/preview/media/${encodeURIComponent(share.logoFile)}`).then(logoForQr).catch(() => null);
      }
      if (current) setSvg(renderBrandedQrSvg(absoluteProfileUrl(share.page.url), share.style, image));
    })().catch((reason: unknown) => { if (current) setError(asError(reason)); });
    return () => { current = false; };
  }, [businessId, pageId, attempt]);

  const address = details?.page.url ? absoluteProfileUrl(details.page.url) : null;
  const title = details?.page.title ?? "";
  const otherPages = pages.length > 1 ? pages : [];
  const slug = details?.page.slug ?? "";
  // Only the server's plain "not live" locks the code; a live page never loses it, also while loading or offline.
  const locked = details?.page.live === false;

  // The PNG is made ahead, when the phone is idle, only where the phone can share files: iPhones only open the share sheet
  // straight from the tap, so there is no time to draw it then.
  useEffect(() => {
    setSharePng(null);
    if (!svg || typeof navigator.canShare !== "function") return;
    let live = true;
    const make = () => {
      svgToPng(svg, 1024).then((blob) => {
        const file = new File([blob], qrFileName(slug || "nextap", "png"), { type: "image/png" });
        if (live && navigator.canShare({ files: [file] })) setSharePng(file);
      }, () => undefined);
    };
    // Safari has no requestIdleCallback; a short delay keeps the drawing clear of the animation's start there.
    const idle = typeof window.requestIdleCallback === "function";
    const timer = idle ? window.requestIdleCallback(make, { timeout: 2500 }) : window.setTimeout(make, 1600);
    return () => {
      live = false;
      if (idle) window.cancelIdleCallback(timer); else window.clearTimeout(timer);
    };
  }, [svg, slug]);

  async function share() {
    if (!address) return;
    if (!navigator.share) {
      await copy();
      return;
    }
    try {
      // With a picture, many apps keep only the text beside it and drop a separate url, so the link goes in the text.
      await navigator.share(sharePng ? { title, text: `${title}\n${address}`, files: [sharePng] } : { title, url: address });
    } catch (reason) {
      // Closing the share sheet is not an error. Some apps refuse a file; the link alone still goes.
      if (sharePng && (reason as Error)?.name !== "AbortError") await navigator.share({ title, url: address }).catch(() => undefined);
    }
  }
  async function copy() {
    if (!address) return;
    try {
      await navigator.clipboard.writeText(address);
      setStatus(en ? "Link copied." : "تم نسخ الرابط.");
    } catch {
      setStatus(en ? "Copy didn't work here. Press and hold the link to copy it." : "تعذر النسخ هنا. اضغط مطولًا على الرابط لنسخه.");
    }
  }
  async function png() {
    if (!svg) return;
    try {
      downloadFile(qrFileName(details?.page.slug ?? title, "png"), await svgToPng(svg, 1024));
    } catch {
      setStatus(en ? "The PNG couldn't be made on this device. The SVG works everywhere." : "تعذر إنشاء ملف PNG على هذا الجهاز. ملف SVG يعمل في كل مكان.");
    }
  }

  const copyButton = <Button type="button" size="touch" variant="outline" data-help="share.copy" disabled={!address} onClick={() => void copy()}><Copy aria-hidden="true" />{en ? "Copy link" : "نسخ الرابط"}</Button>;

  return (
    <div data-testid="owner-main" data-page="owner-share">
      <PageHeader
        title={en ? "Share & QR code" : "المشاركة ورمز QR"}
        help={{ topic: "share", locale: en ? "en" : "ar" }}
        description={en ? "Your page's link and QR code to share, print or download. Each branch has its own." : "رابط صفحتك ورمز QR للمشاركة أو الطباعة أو التنزيل. لكل فرع رمزه الخاص."}
      />
      {otherPages.length > 0 && (
        <nav data-help="tour.share.branches" aria-label={en ? "Branches" : "الفروع"} className="mb-4 flex flex-wrap gap-2">
          {otherPages.map((page) => (
            <Button key={page.pageId} size="touch" variant={page.pageId === pageId ? "default" : "outline"} nativeButton={false}
              aria-current={page.pageId === pageId ? "page" : undefined}
              render={<Link to={pathFor(businessId, page.pageId, "share")} />}>
              {page.title}
            </Button>
          ))}
        </nav>
      )}
      {error ? (
        <ErrorState error={{ code: "owner_load_failed", message: error.message }} onRetry={() => setAttempt((value) => value + 1)} />
      ) : !details ? (
        <LoadingState label={en ? "Loading your QR code" : "جارٍ تحميل رمز QR"} />
      ) : (
        <Frame title={title}>
          <div className="grid gap-5 sm:grid-cols-[auto_1fr] sm:items-start">
            <div data-help="share.qr" className="mx-auto rounded-xl border bg-white p-2" style={{ width: QR_SIZE + 18 }}>
              {locked ? <NoCode turnedOff={details.page.turnedOff === true} en={en} />
                : address && svg ? <QrPicture svg={svg} address={address} style={details.style} label={en ? "QR code for " + title : "رمز QR لـ " + title} />
                : <div style={{ width: QR_SIZE, height: QR_SIZE }} className="grid place-items-center text-center text-xs text-muted-foreground">
                  {address ? (en ? "Drawing…" : "جارٍ الرسم…") : (en ? "No public address yet" : "لا يوجد عنوان عام بعد")}
                </div>}
            </div>
            <div className="grid min-w-0 gap-3">
              {address ? <p dir="ltr" data-help="tour.share.link" className="break-all rounded-md bg-muted px-3 py-2 text-sm">{address}</p>
                : <p className="text-sm text-muted-foreground">{en ? "This environment has no public page address set up yet, so there is no link or code to share." : "لا يوجد عنوان عام للصفحات في هذه البيئة بعد، لذلك لا يوجد رابط أو رمز للمشاركة."}</p>}
              <div data-help="share.actions" className="flex flex-wrap gap-2">
                {locked ? <>
                  {details.page.turnedOff ? (
                    <Button size="touch-lg" className="w-full text-base" nativeButton={false} render={<a href={contactUrl("help", locale)} target="_blank" rel="noreferrer" />}>{contactName[locale]}</Button>
                  ) : mayEdit && (
                    <Button size="touch-lg" className="w-full text-base" data-help="share.publish" nativeButton={false} render={<Link to={pathFor(businessId, pageId, "pages")} />}>{en ? "Publish your page" : "انشر صفحتك"}</Button>
                  )}
                  {copyButton}
                </> : <>
                  <Button type="button" size="touch" data-help="share.share" disabled={!address} onClick={() => void share()}><Share2 aria-hidden="true" />{en ? "Share" : "مشاركة"}</Button>
                  {copyButton}
                  <Button type="button" size="touch" variant="outline" data-help="share.print" disabled={!svg || !address} onClick={() => svg && address && printQrSheet(svg, title, address, en ? "ltr" : "rtl")}><Printer aria-hidden="true" />{en ? "Print QR" : "طباعة QR"}</Button>
                  <Button type="button" size="touch" variant="outline" data-help="share.png" disabled={!svg} onClick={() => void png()}><Download aria-hidden="true" />PNG</Button>
                  <Button type="button" size="touch" variant="outline" data-help="share.svg" disabled={!svg} onClick={() => svg && downloadFile(qrFileName(details.page.slug, "svg"), svgBlob(svg))}><Download aria-hidden="true" />SVG</Button>
                </>}
              </div>
              {status && <p role="status" className="text-sm text-muted-foreground">{status}</p>}
            </div>
          </div>
        </Frame>
      )}
    </div>
  );
}

/** What stands where the code would be while the page is not live. */
function NoCode({ turnedOff, en }: { turnedOff: boolean; en: boolean }) {
  return (
    <div data-testid="share-no-code" data-help={turnedOff ? "share.off" : "share.locked"} style={{ width: QR_SIZE, height: QR_SIZE }} className="grid content-center justify-items-center gap-2 rounded-lg bg-muted p-4 text-center">
      <Lock aria-hidden="true" className="size-8 text-foreground" />
      <p className="font-semibold text-foreground">{turnedOff ? (en ? "Your page is turned off" : "صفحتك متوقفة") : en ? "No QR code yet" : "لا يوجد رمز QR بعد"}</p>
      <p className="text-xs text-muted-foreground">{turnedOff
        ? (en ? "Customers cannot open it. Contact NexTap." : "لا يمكن للعملاء فتحها. تواصل مع NexTap.")
        : en ? "Your page is not live. Publish it, then print or download the code." : "صفحتك غير منشورة. انشرها ثم اطبع الرمز أو نزّله."}</p>
    </div>
  );
}

/** The gold animation once per code where it fits; the settled animation stays as the code. Elsewhere the static QR. */
function QrPicture({ svg, address, style, label }: { svg: string; address: string; style: QrStyle; label: string }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const symbol = useMemo(() => qrSymbol(address, style), [address, style]);
  const smallest = useMemo(() => qrSymbol(address, { ...style, logo: "none" }).version, [address, style]);
  const [animate, setAnimate] = useState(() => swarmFits(style, address, symbol, smallest));
  const [src, setSrc] = useState("");
  useEffect(() => { setAnimate(swarmFits(style, address, symbol, smallest)); }, [style, address, symbol, smallest]);
  useEffect(() => {
    if (animate) return;
    const url = URL.createObjectURL(svgBlob(svg));
    setSrc(url);
    return () => URL.revokeObjectURL(url);
  }, [svg, animate]);
  useEffect(() => {
    if (!animate || !canvas.current) return;
    let handle: { destroy?: () => void } | null = null;
    let live = true;
    playSwarm(canvas.current, address, QR_SIZE, style, symbol, "#ffffff", label, () => undefined)
      .then((value) => { if (live) handle = value; else value.destroy?.(); }, () => { if (live) setAnimate(false); });
    return () => { live = false; handle?.destroy?.(); };
  }, [animate, address, style, symbol, label]);
  return (
    <div className="relative" style={{ width: QR_SIZE, height: QR_SIZE }}>
      {animate ? <canvas ref={canvas} className="absolute inset-0" />
        : src && <img src={src} alt={label} width={QR_SIZE} height={QR_SIZE} className="absolute inset-0" />}
    </div>
  );
}
