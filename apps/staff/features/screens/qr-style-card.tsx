// Staff "Profile QR" card in a business's settings: the look of every page's QR (gradient colours and direction, the centre
// logo, its size and shape) with a live preview, plus plain downloads of each page's QR (SVG, PNG) and a ZIP of all SVGs
// with a CSV. No animation and nothing heavy: the QR is drawn in the browser and the ZIP library loads on its button.
// Owners see this look in their Share screen but cannot change it. Rules: domain/qr-style.ts; routes: routes/staff-qr.ts.
import { useEffect, useMemo, useState } from "react";
import { Download } from "lucide-react";
import { Button } from "@/apps/shared/components/ui/button";
import { EmptyState } from "@/apps/shared/data-state";
import { renderBrandedQrSvg, type QrLogoImage } from "@/apps/shared/qr/branded-qr";
import { absoluteProfileUrl, downloadFile, logoForQr, qrFileName, svgBlob, svgToPng } from "@/apps/shared/qr/profile-qr-files";
import { DEFAULT_QR_STYLE, isDefaultQrStyle, QR_LOGO_SIZE_STEPS, qrColorsMayNotScan, type QrStyle } from "@/workers/phase1-foundation/src/domain/qr-style";
import { quoteCsvCell } from "@/workers/phase1-foundation/src/routes/csv";
import { staffApi, type StaffQrShare } from "../staff-api";
import { AsyncRegion as Region, failed, useRequest } from "../staff-state";
import { NoRight, useAllowed } from "../staff-rights";

const SAMPLE_URL = "https://nextap.example/b/sample-page";

export default function QrStyleCard({ businessId, locale }: { businessId: string; locale: "en" | "ar" }) {
  const ar = locale === "ar";
  const share = useRequest((signal) => staffApi.qr(businessId, signal), `qr:${businessId}`);
  return <Region state={share.state} retry={share.reload} empty={<EmptyState title={ar ? "تعذر تحميل رمز QR" : "QR settings unavailable"} description={ar ? "لم تصل إعدادات رمز QR." : "No QR settings were returned."} />}>
    {(data) => <QrStyleEditor key={data.revision} businessId={businessId} value={data} locale={locale} onSaved={share.reload} />}
  </Region>;
}

function QrStyleEditor({ businessId, value, locale, onSaved }: { businessId: string; value: StaffQrShare; locale: "en" | "ar"; onSaved: () => void }) {
  const canEdit = useAllowed("edit");
  const ar = locale === "ar";
  const [draft, setDraft] = useState<QrStyle>(value.style);
  const [logo, setLogo] = useState<QrLogoImage | null>(null);
  const [status, setStatus] = useState("");
  const [pending, setPending] = useState(false);
  const wantsLogo = (draft.logo === "business" || value.style.logo === "business") && value.logoFile !== null;
  useEffect(() => {
    if (!wantsLogo || logo) return;
    let live = true;
    staffApi.brandLogo(businessId).then((file) => (file ? logoForQr(file) : null)).then((image) => { if (live) setLogo(image); }, () => undefined);
    return () => { live = false; };
  }, [businessId, wantsLogo, logo]);

  const sampleUrl = value.pages.find((page) => page.url)?.url;
  const preview = useMemo(() => renderBrandedQrSvg(sampleUrl ? absoluteProfileUrl(sampleUrl) : SAMPLE_URL, draft, logo), [sampleUrl, draft, logo]);
  const previewSrc = useMemo(() => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(preview)}`, [preview]);
  const changed = JSON.stringify(draft) !== JSON.stringify(value.style);
  const set = (patch: Partial<QrStyle>) => setDraft((current) => ({ ...current, ...patch }));
  const setColor = (index: 0 | 1 | 2, color: string) => setDraft((current) => {
    const colors: QrStyle["colors"] = [...current.colors];
    colors[index] = color.toUpperCase();
    return { ...current, colors };
  });

  async function save() {
    setPending(true);
    setStatus("");
    try {
      await staffApi.saveQrStyle(businessId, { expectedRevision: value.revision, qrStyle: isDefaultQrStyle(draft) ? null : draft });
      setStatus(ar ? "تم حفظ شكل رمز QR." : "QR look saved.");
      onSaved();
    } catch (error) {
      setStatus(failed(error).message);
    } finally {
      setPending(false);
    }
  }

  // Downloads always use the saved look, so they match what owners print.
  const pageSvg = (url: string) => renderBrandedQrSvg(absoluteProfileUrl(url), value.style, value.style.logo === "business" ? logo : null);
  async function downloadAll() {
    const { strToU8, zipSync } = await import("fflate");
    const files: Record<string, Uint8Array> = {};
    const rows = [["page", "kind", "slug", "url", "live", "file"].map(quoteCsvCell).join(",")];
    for (const page of value.pages) {
      if (!page.url) continue;
      const name = qrFileName(page.slug, "svg");
      files[name] = strToU8(pageSvg(page.url));
      rows.push([page.title, page.pageKind, page.slug, absoluteProfileUrl(page.url), page.live ? "yes" : "no", name].map(quoteCsvCell).join(","));
    }
    files["qr-codes.csv"] = strToU8(`\uFEFF${rows.join("\r\n")}\r\n`);
    downloadFile(qrFileName(value.businessName, "svg").replace(/-qr\.svg$/, "-qr-codes.zip"), new Blob([zipSync(files, { level: 6 })], { type: "application/zip" }));
  }

  const field = "grid gap-1.5 text-sm font-medium";
  const select = "h-11 rounded-md border bg-background px-3 text-sm font-normal";
  return <div className="grid gap-6">
    <div className="grid gap-5 md:grid-cols-[auto_1fr]">
      <img src={previewSrc} alt={ar ? "معاينة رمز QR" : "QR preview"} width={200} height={200} className="mx-auto rounded-lg border bg-white" />
      <div className="grid gap-4 sm:grid-cols-2">
        <fieldset className="grid gap-1.5 sm:col-span-2"><legend className="mb-1.5 text-sm font-medium">{ar ? "ألوان التدرج" : "Gradient colours"}</legend>
          <div className="flex flex-wrap gap-3">
            {([0, 1, 2] as const).map((index) => <label key={index} className="flex items-center gap-2 text-xs text-muted-foreground">
              <input type="color" className="h-11 w-14 rounded-md border bg-background" value={draft.colors[index]} onChange={(event) => setColor(index, event.target.value)} />
              {[ar ? "البداية" : "Start", ar ? "الوسط" : "Middle", ar ? "النهاية" : "End"][index]}
            </label>)}
          </div>
        </fieldset>
        <label className={field}>{ar ? "اتجاه التدرج" : "Gradient direction"}
          <select className={select} value={draft.direction} onChange={(event) => set({ direction: event.target.value as QrStyle["direction"] })}>
            <option value="diagonal">{ar ? "قطري" : "Diagonal"}</option>
            <option value="horizontal">{ar ? "أفقي" : "Left to right"}</option>
            <option value="vertical">{ar ? "رأسي" : "Top to bottom"}</option>
          </select>
        </label>
        <label className={field}>{ar ? "الشعار في المنتصف" : "Centre logo"}
          <select className={select} value={draft.logo} onChange={(event) => set({ logo: event.target.value as QrStyle["logo"] })}>
            <option value="nextap">{ar ? "شعار NexTap" : "NexTap N"}</option>
            <option value="business" disabled={!value.logoFile}>{ar ? "شعار النشاط" : "Business logo"}{value.logoFile ? "" : ar ? " (لا يوجد شعار)" : " (no logo set)"}</option>
            <option value="none">{ar ? "بدون شعار" : "No logo"}</option>
          </select>
        </label>
        <label className={field}>{ar ? "حجم الشعار" : "Logo size"} <span className="text-xs font-normal text-muted-foreground">{draft.logoSize} / {QR_LOGO_SIZE_STEPS.length}</span>
          <input type="range" min={1} max={QR_LOGO_SIZE_STEPS.length} step={1} value={draft.logoSize} disabled={draft.logo === "none"} onChange={(event) => set({ logoSize: Number(event.target.value) })} />
        </label>
        <label className={field}>{ar ? "شكل الشعار" : "Logo shape"}
          <select className={select} value={draft.logoShape} disabled={draft.logo === "none"} onChange={(event) => set({ logoShape: event.target.value as QrStyle["logoShape"] })}>
            <option value="square">{ar ? "مربع" : "Square"}</option>
            <option value="circle">{ar ? "دائرة" : "Circle"}</option>
          </select>
        </label>
      </div>
    </div>
    <p className="text-xs text-muted-foreground">{ar ? "حجم الشعار يصغر تلقائيًا في الروابط الطويلة حتى يبقى الرمز قابلًا للقراءة. الروابط الطويلة جدًا تظهر بدون شعار." : "The logo shrinks by itself on longer links so the code still scans. Very long links show no logo."}</p>
    {qrColorsMayNotScan(draft.colors) && <p className="text-sm text-amber-700 dark:text-amber-400">{ar ? "هذه الألوان فاتحة على الأبيض، وقد لا تقرأها بعض الكاميرات. جرّبها بهاتف قبل الطباعة." : "These colours are light on white, so some cameras may not read them. Scan it with a phone before printing."}</p>}
    <div className="flex flex-wrap items-center gap-3">
      <Button type="button" disabled={!canEdit || pending || !changed} onClick={() => void save()}>{pending ? (ar ? "جارٍ الحفظ…" : "Saving…") : ar ? "حفظ شكل QR" : "Save QR look"}</Button>
      <Button type="button" variant="outline" disabled={pending || isDefaultQrStyle(draft)} onClick={() => setDraft(DEFAULT_QR_STYLE)}>{ar ? "الرجوع للشكل الافتراضي" : "Back to default look"}</Button>
      {status && <p role="status" className="text-sm text-muted-foreground">{status}</p>}
    </div>
    <NoRight right="edit" does={["change the QR look", "بتغيير شكل رمز QR"]} locale={locale} />
    <div className="grid gap-3 border-t pt-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-semibold">{ar ? "تنزيل رموز الصفحات" : "Page QR downloads"}</h3>
        <Button type="button" variant="outline" disabled={!value.pages.some((page) => page.url)} onClick={() => void downloadAll().catch((error: unknown) => setStatus(failed(error).message))}><Download aria-hidden="true" />{ar ? "تنزيل الكل (ZIP + CSV)" : "Download all (ZIP + CSV)"}</Button>
      </div>
      {changed && <p className="text-xs text-muted-foreground">{ar ? "التنزيلات تستخدم الشكل المحفوظ." : "Downloads use the saved look."}</p>}
      <ul className="grid gap-2">
        {value.pages.map((page) => <li key={page.pageId} className="flex flex-wrap items-center justify-between gap-2 rounded-md border px-3 py-2">
          <div className="min-w-0"><p className="truncate text-sm font-medium">{page.title}</p><p dir="ltr" className="truncate text-xs text-muted-foreground">{page.url ? absoluteProfileUrl(page.url) : ar ? "لا يوجد عنوان عام في هذه البيئة" : "No public address in this environment"}{page.url && !page.live ? (ar ? " · غير منشورة" : " · not live yet") : ""}</p></div>
          <div className="flex gap-2">
            <Button type="button" size="sm" variant="outline" disabled={!page.url} onClick={() => page.url && downloadFile(qrFileName(page.slug, "svg"), svgBlob(pageSvg(page.url)))}>SVG</Button>
            <Button type="button" size="sm" variant="outline" disabled={!page.url} onClick={() => page.url && void svgToPng(pageSvg(page.url)).then((png) => downloadFile(qrFileName(page.slug, "png"), png), (error: unknown) => setStatus(failed(error).message))}>PNG</Button>
          </div>
        </li>)}
      </ul>
    </div>
  </div>;
}
