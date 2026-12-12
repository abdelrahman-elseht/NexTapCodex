// Owner "Share & QR" screen for one page (the main page or one branch): the page's own /b/ address, its QR in the look
// NexTap staff set for the business, and Share, Copy, Print, PNG and SVG. Each branch has its own screen; the branch list
// comes from the owner's discovery, so only pages this person can open are offered. On the owner's phone the code forms
// with the Wi-Fi QR's gold animation, then the exact printed QR takes its place. Owners cannot change the look here.
import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { Copy, Download, Printer, Share2 } from "lucide-react";
import { Button } from "@/apps/shared/components/ui/button";
import { ErrorState, LoadingState } from "@/apps/shared/data-state";
import { renderBrandedQrSvg, type QrLogoImage } from "@/apps/shared/qr/branded-qr";
import { absoluteProfileUrl, downloadFile, logoForQr, printQrSheet, qrFileName, svgBlob, svgToPng } from "@/apps/shared/qr/profile-qr-files";
import type { QrStyle } from "@/workers/phase1-foundation/src/domain/qr-style";
import { ownerGet, ownerRaw } from "../../api";
import { asError, Frame, PageHeader, pathFor } from "../../ui";
import type { DiscoveryPage } from "../../types";
import { playSwarm, swarmFits } from "./gold-swarm";

type ShareDetails = {
  businessName: string;
  style: QrStyle;
  logoFile: string | null;
  page: { pageId: string; pageKind: string; title: string; slug: string; url: string | null; live: boolean };
};

const QR_SIZE = 240;

export default function ShareScreen({ businessId, pageId, locale, pages }: { businessId: string; pageId: string; locale: "en" | "ar"; pages: DiscoveryPage[] }) {
  const en = locale === "en";
  const [details, setDetails] = useState<ShareDetails | null>(null);
  const [svg, setSvg] = useState<string | null>(null);
  const [error, setError] = useState<Error | null>(null);
  const [status, setStatus] = useState("");
  const [attempt, setAttempt] = useState(0);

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
      if (!share.page.url) return;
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

  async function share() {
    if (!address) return;
    if (navigator.share) {
      // The person closing the share sheet is not an error.
      await navigator.share({ title, url: address }).catch(() => undefined);
      return;
    }
    await copy();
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

  return (
    <div data-testid="owner-main" data-page="owner-share">
      <PageHeader
        title={en ? "Share & QR code" : "المشاركة ورمز QR"}
        description={en ? "Your page's link and QR code to share, print or download. Each branch has its own." : "رابط صفحتك ورمز QR للمشاركة أو الطباعة أو التنزيل. لكل فرع رمزه الخاص."}
      />
      {otherPages.length > 0 && (
        <nav aria-label={en ? "Branches" : "الفروع"} className="mb-4 flex flex-wrap gap-2">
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
            <div className="mx-auto rounded-xl border bg-white p-2" style={{ width: QR_SIZE + 18 }}>
              {address && svg ? <QrPicture svg={svg} address={address} style={details.style} label={en ? "QR code for " + title : "رمز QR لـ " + title} />
                : <div style={{ width: QR_SIZE, height: QR_SIZE }} className="grid place-items-center text-center text-xs text-muted-foreground">
                  {address ? (en ? "Drawing…" : "جارٍ الرسم…") : (en ? "No public address yet" : "لا يوجد عنوان عام بعد")}
                </div>}
            </div>
            <div className="grid min-w-0 gap-3">
              {address ? <p dir="ltr" className="break-all rounded-md bg-muted px-3 py-2 text-sm">{address}</p>
                : <p className="text-sm text-muted-foreground">{en ? "This environment has no public page address set up yet, so there is no link or code to share." : "لا يوجد عنوان عام للصفحات في هذه البيئة بعد، لذلك لا يوجد رابط أو رمز للمشاركة."}</p>}
              {address && !details.page.live && (
                <p className="text-sm text-amber-700 dark:text-amber-400">{en ? "This page isn't live yet. The link and code will open it once it's published." : "هذه الصفحة غير منشورة بعد. سيفتحها الرابط والرمز بعد نشرها."}</p>
              )}
              <div className="flex flex-wrap gap-2">
                <Button type="button" size="touch" disabled={!address} onClick={() => void share()}><Share2 aria-hidden="true" />{en ? "Share" : "مشاركة"}</Button>
                <Button type="button" size="touch" variant="outline" disabled={!address} onClick={() => void copy()}><Copy aria-hidden="true" />{en ? "Copy link" : "نسخ الرابط"}</Button>
                <Button type="button" size="touch" variant="outline" disabled={!svg || !address} onClick={() => svg && address && printQrSheet(svg, title, address, en ? "ltr" : "rtl")}><Printer aria-hidden="true" />{en ? "Print QR" : "طباعة QR"}</Button>
                <Button type="button" size="touch" variant="outline" disabled={!svg} onClick={() => void png()}><Download aria-hidden="true" />PNG</Button>
                <Button type="button" size="touch" variant="outline" disabled={!svg} onClick={() => svg && downloadFile(qrFileName(details.page.slug, "svg"), svgBlob(svg))}><Download aria-hidden="true" />SVG</Button>
              </div>
              {status && <p role="status" className="text-sm text-muted-foreground">{status}</p>}
            </div>
          </div>
        </Frame>
      )}
    </div>
  );
}

/** The gold animation once per code where it fits, then the exact QR that prints and downloads. */
function QrPicture({ svg, address, style, label }: { svg: string; address: string; style: QrStyle; label: string }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [animate, setAnimate] = useState(() => swarmFits(style));
  const [settled, setSettled] = useState(false);
  const [src, setSrc] = useState("");
  useEffect(() => {
    const url = URL.createObjectURL(svgBlob(svg));
    setSrc(url);
    return () => URL.revokeObjectURL(url);
  }, [svg]);
  useEffect(() => {
    if (!animate || !canvas.current) return;
    let handle: { destroy?: () => void } | null = null;
    let live = true;
    playSwarm(canvas.current, address, QR_SIZE, style, "#ffffff", label, () => { if (live) setSettled(true); })
      .then((value) => { if (live) handle = value; else value.destroy?.(); }, () => { if (live) setAnimate(false); });
    return () => { live = false; handle?.destroy?.(); };
  }, [animate, address, style, label]);
  const showStatic = !animate || settled;
  return (
    <div className="relative" style={{ width: QR_SIZE, height: QR_SIZE }}>
      {animate && <canvas ref={canvas} aria-hidden="true" className="absolute inset-0 transition-opacity duration-500" style={{ opacity: settled ? 0 : 1 }} />}
      {src && <img src={src} alt={label} width={QR_SIZE} height={QR_SIZE} className="absolute inset-0 transition-opacity duration-500" style={{ opacity: showStatic ? 1 : 0 }} />}
    </div>
  );
}
