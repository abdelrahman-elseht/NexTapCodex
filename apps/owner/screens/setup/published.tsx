// Owns what follows a checkpoint's publish: the page's QR code and link (the Share screen's own drawing, in the look set
// for the business), what comes next in setup, or, at the end, the way to the page. Excludes publishing (checkpoint.tsx)
// and the lesson rows (screens/live-lessons.tsx).
import { useContext, useEffect, useState } from "react";
import { Check, Copy, Printer, Share2 } from "lucide-react";
import { Button } from "@/apps/shared/components/ui/button";
import { renderBrandedQrSvg, type QrLogoImage } from "@/apps/shared/qr/branded-qr";
import { absoluteProfileUrl, logoForQr, printQrSheet } from "@/apps/shared/qr/profile-qr-files";
import type { QrStyle } from "@/workers/phase1-foundation/src/domain/qr-style";
import { ownerGet, ownerRaw } from "@/apps/owner/api";
import { setupCopy } from "./copy";
import { partsFor, type SetupPart } from "./flow";
import { LiveLessons } from "./screens/live-lessons";
import { StepsContext, useSetup, useStepFrame } from "./step";

type ShareDetails = { style: QrStyle; logoFile: string | null; page: { title: string; url: string | null } };

/** `following` is the part after the one just published; none at the end. */
export function Published({ part, following }: { part: SetupPart; following: SetupPart | undefined }) {
  const setup = useSetup();
  const { locale, position, plan, businessId, pageId, model } = setup;
  const t = setupCopy(locale).live;
  const words = setupCopy(locale);
  const { leave } = useContext(StepsContext);
  const [share, setShare] = useState<{ address: string; title: string; svg: string } | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let current = true;
    void (async () => {
      const details = await ownerGet<ShareDetails>(businessId, pageId, "/share");
      if (!details.page.url) return;
      // A missing or unreadable logo leaves the code without one; it still scans.
      const image: QrLogoImage | null = details.style.logo === "business" && details.logoFile
        ? await ownerRaw(businessId, pageId, `/preview/media/${encodeURIComponent(details.logoFile)}`).then(logoForQr).catch(() => null) : null;
      const address = absoluteProfileUrl(details.page.url);
      if (current) setShare({ address, title: details.page.title, svg: renderBrandedQrSvg(address, details.style, image) });
    })().catch(() => undefined); // the page is published either way; the Share screen shows the code too
    return () => { current = false; };
  }, [businessId, pageId]);

  async function copy() {
    if (!share) return;
    await navigator.clipboard?.writeText(share.address).then(() => { setCopied(true); window.setTimeout(() => setCopied(false), 2000); }, () => undefined);
  }
  async function send() {
    if (!share) return;
    if (typeof navigator.share !== "function") return copy();
    await navigator.share({ title: share.title, url: share.address }).catch(() => undefined);
  }

  const next = following === "menu" || following === "orders" ? following : null;
  useStepFrame({
    title: model.businessName,
    bare: true,
    noBack: true,
    primary: next ? t.nextButton[next] : t.open,
    skip: next ? words.leave : t.home,
    onSkip: leave,
    onPrimary: () => {
      if (next) { setup.next(position.at); return false; }
      if (share) window.open(share.address, "_blank", "noopener");
      return false;
    },
  });

  return (
    <div className="grid justify-items-center gap-3 text-center" data-published={part}>
      <h1 className="text-2xl font-semibold">{t.title[next ? part as "page" | "menu" : "last"]}</h1>
      <p className="text-sm text-muted-foreground">{t.note}</p>
      {share && (
        <>
          <div role="img" data-help="tour.setup.live.qr" aria-label={t.qr} data-qr className="w-52 overflow-hidden rounded-xl bg-white p-2 [&>svg]:h-auto [&>svg]:w-full" dangerouslySetInnerHTML={{ __html: share.svg }} />
          <p data-help="tour.setup.live.link" className="flex max-w-full gap-2 rounded-[10px] border px-3 py-2 text-sm"><span className="shrink-0 text-muted-foreground">{t.link}</span><bdi dir="ltr" data-testid="page-link" className="min-w-0 truncate font-medium">{share.address.replace(/^https?:\/\//, "")}</bdi></p>
        </>
      )}
      <div data-help="tour.setup.live.share" className="grid w-full grid-cols-3 gap-2">
        <Button type="button" variant="secondary" className="h-14 flex-col gap-1 text-xs" disabled={!share} onClick={() => void send()}><Share2 aria-hidden="true" />{t.share}</Button>
        <Button type="button" variant="secondary" className="h-14 flex-col gap-1 text-xs" disabled={!share} onClick={() => void copy()}>{copied ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}{copied ? t.copied : t.copy}</Button>
        <Button type="button" variant="secondary" className="h-14 flex-col gap-1 text-xs" disabled={!share} onClick={() => share && printQrSheet(share.svg, share.title, share.address, locale === "ar" ? "rtl" : "ltr")}><Printer aria-hidden="true" />{t.print}</Button>
      </div>
      {next ? <SetupList done={part} parts={partsFor(plan)} /> : <LiveLessons />}
    </div>
  );
}

function SetupList({ done, parts }: { done: SetupPart; parts: SetupPart[] }) {
  const { locale } = useSetup();
  const t = setupCopy(locale);
  const at = parts.indexOf(done);
  return (
    <div className="grid w-full gap-1 text-start">
      <h2 className="text-xs font-semibold text-muted-foreground">{t.live.setup}</h2>
      <ul className="grid">
        {parts.map((part, index) => (
          <li key={part} className="flex min-h-12 items-center gap-3 border-b">
            <span aria-hidden="true" className={index <= at ? "flex size-5 items-center justify-center rounded-full bg-foreground text-background" : "size-5 rounded-full border"}>{index <= at && <Check className="size-3" />}</span>
            <span className="grid"><span className="text-sm font-medium">{t.parts[part]}</span><span className="text-xs text-muted-foreground">{index <= at ? t.live.isLive : index === at + 1 ? t.live.next : t.live.then}</span></span>
          </li>
        ))}
      </ul>
    </div>
  );
}
