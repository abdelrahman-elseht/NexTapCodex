// Owns the owner-facing catalog import flow: CSV template and preview, batched draft saves, and bulk photo matching with manual picks.
// Spreadsheet parsing, validation, and matching rules live in catalog-import.ts; the server only receives existing save/media requests.
import { useEffect, useRef, useState } from "react";
import { Download, Upload } from "lucide-react";
import { Button } from "@/apps/shared/components/ui/button";
import { Input } from "@/apps/shared/components/ui/input";
import { ownerPath, ownerRequest } from "@/apps/owner/api";
import { prepareOwnerPhoto } from "@/apps/owner/media-upload";
import {
  assignPhoto, attachPhotoAssets, categoriesWithImported, matchPhotos, parseCsvCells, previewImport, rowsFromCells, saveImportBatches, searchProducts,
  templateCsv, templateRows, type ImportPreviewRow, type PhotoPick,
} from "./catalog-import";
import { loadCatalog, saveCatalog, type CatalogState } from "./catalog-api";
import { MAX_XLSX_BYTES, readXlsxRows } from "./xlsx-reader";
import { buildXlsx } from "./xlsx-writer";
import { SpreadsheetReadError } from "./xlsx-zip";
import type { EditorContext } from "./photo-picker";
import { pick } from "../copy";

/** `initialCsv`: rows already read from menu photos, shown in the same preview as a chosen spreadsheet. */
type Props = { ctx: EditorContext; onSaved: () => void; onCancel: () => void; initialCsv?: string };
type PhotoItem = { file: File; name: string } & PhotoPick;

function downloadFile(file: Blob, name: string) {
  const url = URL.createObjectURL(file);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  URL.revokeObjectURL(url);
}

export function CatalogImportEditor({ ctx, onSaved, onCancel, initialCsv }: Props) {
  const input = useRef<HTMLInputElement>(null);
  const photoInput = useRef<HTMLInputElement>(null);
  const [catalog, setCatalog] = useState<CatalogState | null>(null);
  const [rows, setRows] = useState<ImportPreviewRow[]>([]);
  const [photos, setPhotos] = useState<PhotoItem[]>([]);
  const [chooserIndex, setChooserIndex] = useState<number | null>(null);
  const [photoQuery, setPhotoQuery] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    loadCatalog(ctx).then((loaded) => {
      setCatalog(loaded);
      if (initialCsv?.trim()) setRows(previewImport(rowsFromCells(parseCsvCells(initialCsv)), loaded));
    }).catch(() => setMessage(pick(ctx.locale, "The catalog could not be loaded.", "تعذر تحميل الكتالوج.")));
    // Load once per opened editor; each CSV read reloads the draft so its revision is current.
  }, []);

  async function readSheet(file: File) {
    setMessage("");
    const name = file.name.toLowerCase();
    if (!name.endsWith(".csv") && !name.endsWith(".xlsx")) {
      setMessage(pick(ctx.locale, "Choose a .csv or .xlsx file. Save an old .xls file as .xlsx first.", "اختر ملف .csv أو .xlsx. احفظ ملف .xls القديم بصيغة .xlsx أولًا."));
      return;
    }
    if (file.size > MAX_XLSX_BYTES) {
      setMessage(pick(ctx.locale, "This file is over 5 MB. Split the menu into smaller files.", "هذا الملف أكبر من 5 ميغابايت. قسّم القائمة إلى ملفات أصغر."));
      return;
    }
    try {
      const cells = name.endsWith(".xlsx")
        ? await readXlsxRows(new Uint8Array(await file.arrayBuffer()))
        : parseCsvCells(await file.text());
      const current = await loadCatalog(ctx);
      setCatalog(current);
      setRows(previewImport(rowsFromCells(cells), current));
    } catch (error) {
      if (error instanceof SpreadsheetReadError) setMessage(pick(ctx.locale, error.en, error.ar));
      else setMessage(pick(ctx.locale, "The file could not be read.", "تعذر قراءة الملف."));
    }
  }

  async function downloadTemplate(format: "csv" | "xlsx") {
    if (format === "csv") downloadFile(new Blob([templateCsv()], { type: "text/csv" }), "catalog-template.csv");
    else downloadFile(new Blob([await buildXlsx(templateRows())], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }), "catalog-template.xlsx");
  }

  async function importRows() {
    if (!catalog) return;
    const valid = rows.flatMap((row) => row.product ? [row.product] : []);
    if (!valid.length) { setMessage(pick(ctx.locale, "Fix the highlighted rows before importing.", "أصلح الصفوف المميزة قبل الاستيراد.")); return; }
    const sectionTitles = new Map(rows.flatMap((row) => row.product?.categoryIds?.[0] ? [[row.product.categoryIds[0], row.values.section] as const] : []));
    let current = catalog;
    setBusy(true); setMessage("");
    const run = await saveImportBatches(valid, async (batch) => {
      const categories = categoriesWithImported(current.categories, batch, sectionTitles);
      const products = [...current.products, ...batch];
      const revision = await saveCatalog(ctx, current, { categories, products });
      current = { ...current, categories, products, revision };
    }).finally(() => setBusy(false));
    const savedIds = new Set(run.saved.map((product) => product.id));
    setCatalog(current);
    setRows(rows.filter((row) => !row.product || !savedIds.has(row.product.id)));
    if (run.failure) {
      setMessage(pick(ctx.locale,
        `${run.saved.length} products imported. ${run.pending.length} rows were not saved and stay in the list: ${run.failure}`,
        `تم استيراد ${run.saved.length} منتج. لم يُحفظ ${run.pending.length} صف وما زال في القائمة: ${run.failure}`));
      return;
    }
    setMessage(pick(ctx.locale, `${run.saved.length} products imported.`, `تم استيراد ${run.saved.length} منتج.`));
    onSaved();
  }

  function addPhotos(files: FileList | null) {
    if (!catalog || !files?.length) return;
    const picked = Array.from(files, (file) => ({ file, name: file.name }));
    setPhotos((current) => [...current, ...matchPhotos(picked, catalog.products)]);
  }

  /** Uploads every assigned photo, then saves the catalog once. Photos stay listed unless their upload and the save succeed. */
  async function uploadPhotos() {
    if (!catalog) return;
    const assigned = photos.filter((photo): photo is PhotoItem & { productId: string } => photo.productId !== null);
    if (!assigned.length) return;
    setBusy(true); setMessage("");
    const uploads: Array<{ productId: string; assetId: string }> = [];
    const uploadedFiles = new Set<File>();
    const failed: string[] = [];
    const assetIds: Array<string | undefined> = [];
    let next = 0;
    await Promise.all(Array.from({ length: Math.min(importConcurrency(), assigned.length) }, async () => {
      while (next < assigned.length) {
        const index = next++;
        assetIds[index] = await uploadProductPhoto(assigned[index]!.file).catch(() => undefined);
      }
    }));
    assigned.forEach((photo, index) => {
      const assetId = assetIds[index];
      if (assetId) { uploads.push({ productId: photo.productId, assetId }); uploadedFiles.add(photo.file); } else failed.push(photo.name);
    });
    try {
      if (uploads.length) {
        const products = attachPhotoAssets(catalog.products, uploads);
        const revision = await saveCatalog(ctx, catalog, { categories: catalog.categories, products });
        setCatalog({ ...catalog, products, revision });
        setPhotos((current) => current.filter((photo) => !uploadedFiles.has(photo.file)));
      }
      const unassigned = photos.length - assigned.length;
      const parts = [
        uploads.length ? pick(ctx.locale, `${uploads.length} product photos added.`, `تمت إضافة ${uploads.length} صورة منتج.`) : "",
        failed.length ? pick(ctx.locale, `Could not upload: ${failed.join(", ")}. Try them again.`, `تعذر رفع: ${failed.join("، ")}. حاول مرة أخرى.`) : "",
        unassigned ? pick(ctx.locale, `${unassigned} photos still need a product.`, `${unassigned} صور ما زالت تحتاج إلى منتج.`) : "",
      ].filter(Boolean);
      setMessage(parts.join(" "));
    } catch (error) {
      setMessage(error instanceof Error ? error.message : pick(ctx.locale, "The photos could not be saved.", "تعذر حفظ الصور."));
    } finally {
      setBusy(false);
    }
  }

  async function uploadProductPhoto(file: File): Promise<string> {
    // Imported photos get no crop step: the card and the item window are cut around the centre of each photo.
    const prepared = await prepareOwnerPhoto(file, "catalog");
    const body = new FormData();
    body.set("slot", prepared.slot);
    body.set("photo", prepared.photo.blob, prepared.photo.fileName);
    if (prepared.photo.preview) body.set("preview", prepared.photo.preview);
    if (prepared.companion) body.set("companion", prepared.companion.blob, prepared.companion.fileName);
    const asset = await ownerRequest<{ id: string }>(ownerPath(ctx.businessId, ctx.pageId, "/media"), { method: "POST", body });
    return asset.id;
  }

  const productName = (productId: string | null) => {
    const product = catalog?.products.find((entry) => entry.id === productId);
    return product ? product.title[ctx.locale] : null;
  };
  const columns = rows[0] ? Object.keys(rows[0].values) : [];
  const assignedCount = photos.filter((photo) => photo.productId !== null).length;
  return <div className="grid min-h-0 flex-1 gap-4 overflow-y-auto px-4 py-4">
    <div className="flex flex-wrap gap-2">
      <Button type="button" variant="outline" onClick={() => void downloadTemplate("xlsx")}><Download />{pick(ctx.locale, "Template (.xlsx)", "النموذج (.xlsx)")}</Button>
      <Button type="button" variant="outline" onClick={() => void downloadTemplate("csv")}><Download />{pick(ctx.locale, "Template (.csv)", "النموذج (.csv)")}</Button>
      <Button type="button" variant="outline" disabled={busy} onClick={() => input.current?.click()}><Upload />{pick(ctx.locale, "Choose spreadsheet", "اختيار ملف الجدول")}</Button>
      <Input ref={input} className="hidden" type="file" accept=".xlsx,.csv,.xls,text/csv" onChange={(event) => {
        const file = event.currentTarget.files?.[0];
        event.currentTarget.value = "";
        if (file) void readSheet(file);
      }} />
    </div>

    {rows.length > 0 && <div className="overflow-x-auto rounded-lg border">
      <table className="w-full text-sm">
        <thead><tr>{["#", ...columns, pick(ctx.locale, "Status", "الحالة")].map((head) => <th className="border-b px-2 py-2 text-start" key={head}>{head}</th>)}</tr></thead>
        <tbody>{rows.map((row) => <tr key={row.row}>
          <td className="px-2 py-2">{row.row}</td>
          {columns.map((key) => {
            const error = row.errors.find((entry) => entry.column === key);
            return <td className="px-2 py-2" key={key}>{row.values[key as keyof typeof row.values]}
              {error && <span className="block text-xs text-destructive">{pick(ctx.locale, error.message.en, error.message.ar)}</span>}
            </td>;
          })}
          <td className="px-2 py-2">{row.errors.length ? pick(ctx.locale, "Fix row", "أصلح الصف") : pick(ctx.locale, "Ready", "جاهز")}</td>
        </tr>)}</tbody>
      </table>
    </div>}
    {rows.length > 0 && <div className="flex justify-end gap-2">
      <Button type="button" disabled={busy || !rows.some((row) => row.product)} onClick={() => void importRows()}>{pick(ctx.locale, "Import valid rows", "استيراد الصفوف الصحيحة")}</Button>
    </div>}

    <section className="grid gap-2 border-t pt-4">
      <span className="text-sm">{pick(ctx.locale, "Product photos (named after the product)", "صور المنتجات (باسم المنتج)")}</span>
      <Input ref={photoInput} className="hidden" type="file" accept="image/png,image/jpeg,image/webp,image/avif,image/gif" multiple disabled={busy || !catalog} onChange={(event) => {
        addPhotos(event.currentTarget.files);
        event.currentTarget.value = "";
      }} />
      <Button type="button" variant="outline" size="touch" disabled={busy || !catalog} onClick={() => photoInput.current?.click()}><Upload />{pick(ctx.locale, "Choose photos", "اختيار الصور")}</Button>
      {photos.length > 0 && <ul className="grid gap-2">{photos.map((photo, index) => <li className="grid gap-2 rounded-md border p-2 text-sm" key={`${photo.name}-${index}`}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="font-medium">{photo.name}</span>
          <span className="text-muted-foreground">{photo.productId
            ? pick(ctx.locale, `${photo.auto ? "Matched" : "Assigned"}: ${productName(photo.productId)}`, `${photo.auto ? "مطابقة" : "مُعيّنة"}: ${productName(photo.productId)}`)
            : pick(ctx.locale, "No product yet", "لا يوجد منتج بعد")}</span>
          <div className="flex gap-2">
            <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => { setChooserIndex(chooserIndex === index ? null : index); setPhotoQuery(""); }}>
              {photo.productId ? pick(ctx.locale, "Change product", "تغيير المنتج") : pick(ctx.locale, "Choose product", "اختيار المنتج")}
            </Button>
            <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={() => { setPhotos((current) => current.filter((_, position) => position !== index)); setChooserIndex(null); }}>
              {pick(ctx.locale, "Remove", "إزالة")}
            </Button>
          </div>
        </div>
        {chooserIndex === index && catalog && <div className="grid gap-2">
          <Input type="search" value={photoQuery} placeholder={pick(ctx.locale, "Search by English or Arabic name", "ابحث بالاسم بالإنجليزية أو العربية")} onChange={(event) => setPhotoQuery(event.currentTarget.value)} />
          <div className="flex flex-wrap gap-2">{searchProducts(catalog.products, photoQuery).map((product) => <Button key={product.id} type="button" size="sm" variant="outline"
            onClick={() => { setPhotos((current) => assignPhoto(current, index, product.id)); setChooserIndex(null); }}>{product.title[ctx.locale]}</Button>)}</div>
        </div>}
      </li>)}</ul>}
      {photos.length > 0 && <div className="flex justify-end">
        <Button type="button" disabled={busy || assignedCount === 0} onClick={() => void uploadPhotos()}>
          {pick(ctx.locale, `Upload ${assignedCount} photos`, `رفع ${assignedCount} صور`)}
        </Button>
      </div>}
    </section>

    {message && <p role="status" className="text-sm text-muted-foreground">{message}</p>}
    <div className="grid gap-2">
      <Button type="button" variant="outline" size="touch" onClick={onCancel}>{pick(ctx.locale, "Cancel", "إلغاء")}</Button>
    </div>
  </div>;
}

/** Photos prepared at once by the bulk import. Each photo already runs two workers (card and item window), about 120 MB
 * each plus the decoded photo, so two photos at once (about 700 MB at peak) only on a device that reports 8 GB of memory
 * (the most a browser reports) and at least 4 cores. One at a time otherwise, including on a browser that does not
 * report its memory. */
export function importConcurrency(device: { deviceMemory?: number; hardwareConcurrency?: number } = globalThis.navigator ?? {}): number {
  return (device.deviceMemory ?? 0) >= 8 && (device.hardwareConcurrency ?? 0) >= 4 ? 2 : 1;
}
