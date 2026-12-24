// Owns the owner-facing catalog import flow: CSV template and preview, batched draft saves, and bulk photo matching with manual picks.
// Spreadsheet parsing, validation, and matching rules live in catalog-import.ts; the server only receives existing save/media requests.
import { useEffect, useRef, useState } from "react";
import { Download, Upload } from "lucide-react";
import { Button } from "@/apps/shared/components/ui/button";
import { Input } from "@/apps/shared/components/ui/input";
import { ownerPath, ownerRequest } from "@/apps/owner/api";
import { prepareOwnerPhoto } from "@/apps/owner/media-upload";
import {
  assignPhoto, attachPhotoAssets, categoriesWithImported, matchPhotos, parseCsvCells, previewImport, previewRead, rowsFromCells, saveImportBatches, searchProducts,
  templateCsv, templateRows, unattachedAddOns, type ImportPreviewRow, type MenuRead, type PhotoPick,
} from "./catalog-import";
import { FlavourMerge } from "./flavour-merge";
import { ImportPreview } from "./catalog-import-preview";
import { loadCatalog, saveCatalog, type CatalogState } from "./catalog-api";
import { MAX_XLSX_BYTES, readXlsxRows } from "./xlsx-reader";
import { buildXlsx } from "./xlsx-writer";
import { SpreadsheetReadError } from "./xlsx-zip";
import type { EditorContext } from "./photo-picker";
import { pick } from "../copy";
import { arCount, enCount } from "@/apps/shared/plural";

/**
 * `initialRead`: rows already read from menu photos, shown in the same preview as a chosen spreadsheet, with their sizes and options, unsure marks and the menu's add-on groups
 * (`initialCsv` is the fallback for rows that carry only text). `language`: the page's language, which a name or description must be given in (the other language is optional).
 * `cards`: one card per row instead of the table (the phone wizard). `onPending`: how many rows are in the list and not saved yet, each time that changes.
 */
type Props = { ctx: EditorContext; onSaved: () => void; onCancel: () => void; initialCsv?: string; initialRead?: MenuRead; language?: "en" | "ar"; cards?: boolean; onPending?: (rows: number) => void };
type PhotoItem = { file: File; name: string } & PhotoPick;

function downloadFile(file: Blob, name: string) {
  const url = URL.createObjectURL(file);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  URL.revokeObjectURL(url);
}

export function CatalogImportEditor({ ctx, onSaved, onCancel, initialCsv, initialRead, language, cards = false, onPending }: Props) {
  const input = useRef<HTMLInputElement>(null);
  const photoInput = useRef<HTMLInputElement>(null);
  const [catalog, setCatalog] = useState<CatalogState | null>(null);
  const [rows, setRows] = useState<ImportPreviewRow[]>([]);
  /** The menu reading the rows came from; a chosen spreadsheet replaces the rows and so drops it. */
  const [read, setRead] = useState<MenuRead | null>(initialRead ?? null);
  const [photos, setPhotos] = useState<PhotoItem[]>([]);
  const [chooserIndex, setChooserIndex] = useState<number | null>(null);
  const [photoQuery, setPhotoQuery] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    loadCatalog(ctx).then((loaded) => {
      setCatalog(loaded);
      if (initialRead?.rows.length) setRows(previewRead(initialRead, loaded, language));
      else if (initialCsv?.trim()) setRows(previewImport(rowsFromCells(parseCsvCells(initialCsv)), loaded, language));
    }).catch(() => setMessage(pick(ctx.locale, "The catalog could not be loaded.", "تعذر تحميل الكتالوج.")));
    // Load once per opened editor; each CSV read reloads the draft so its revision is current.
  }, []);
  // Reported once the list could be built (or after a first row), so a catalog that failed to load leaves the reader's own count in charge.
  useEffect(() => { if (catalog || rows.length) onPending?.(rows.length); }, [rows.length, catalog !== null]);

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
      setRead(null);
      setRows(previewImport(rowsFromCells(cells), current, language));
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
    const remaining = rows.filter((row) => !row.product || !savedIds.has(row.product.id));
    setRows(remaining);
    if (run.failure) {
      setMessage(pick(ctx.locale,
        `${enCount(run.saved.length, "product")} imported. ${enCount(run.pending.length, "row")} ${run.pending.length === 1 ? "was not saved and stays" : "were not saved and stay"} in the list: ${run.failure}`,
        `تم استيراد ${arCount(run.saved.length, ["منتج واحد", "منتجين", "منتجات", "منتجًا"])}. لم يتم حفظ ${arCount(run.pending.length, ["صف واحد", "صفين", "صفوف", "صفًا"])}، وما زالت في القائمة: ${run.failure}`));
      return;
    }
    // Rows that were not valid stay in the list, so the owner sees what was left out instead of moving on without it.
    if (remaining.length) {
      setMessage(pick(ctx.locale,
        `${enCount(run.saved.length, "product")} imported. ${enCount(remaining.length, "row")} ${remaining.length === 1 ? "needs fixing and was" : "need fixing and were"} not imported.`,
        `تم استيراد ${arCount(run.saved.length, ["منتج واحد", "منتجين", "منتجات", "منتجًا"])}. لم يتم استيراد ${arCount(remaining.length, ["صف واحد", "صفين", "صفوف", "صفًا"])} لحاجتها إلى إصلاح.`));
      return;
    }
    setMessage(pick(ctx.locale, `${enCount(run.saved.length, "product")} imported.`, `تم استيراد ${arCount(run.saved.length, ["منتج واحد", "منتجين", "منتجات", "منتجًا"])}.`));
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
        uploads.length ? pick(ctx.locale, `${enCount(uploads.length, "product photo")} added.`, `تمت إضافة ${arCount(uploads.length, ["صورة منتج واحدة", "صورتي منتج", "صور منتجات", "صورة منتج"])}.`) : "",
        failed.length ? pick(ctx.locale, `Could not upload: ${failed.join(", ")}. Try them again.`, `تعذر رفع: ${failed.join("، ")}. حاول مرة أخرى.`) : "",
        unassigned ? pick(ctx.locale, `${enCount(unassigned, "photo")} still ${unassigned === 1 ? "needs" : "need"} a product.`, `${arCount(unassigned, ["صورة واحدة", "صورتان", "صور", "صورة"])} دون منتج بعد.`) : "",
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
  const addOnsNote = () => {
    if (!read?.addOns?.length || !rows.length) return "";
    const items = rows.reduce((sum, row) => sum + (row.addOnsAttached > 0 ? 1 : 0), 0);
    const left = unattachedAddOns(rows, read.addOns).length;
    return [
      items ? pick(ctx.locale, `${enCount(read.addOns.length - left, "add-on group")} from the menu's extras ${read.addOns.length - left === 1 ? "goes" : "go"} on ${enCount(items, "item")}.`, `سيتم إضافة ${arCount(read.addOns.length - left, ["مجموعة إضافات واحدة", "مجموعتي إضافات", "مجموعات إضافات", "مجموعة إضافات"])} من قسم الإضافات إلى ${arCount(items, ["صنف واحد", "صنفين", "أصناف", "صنفًا"])}.`) : "",
      left ? pick(ctx.locale, `${enCount(left, "add-on group")} ${left === 1 ? "matches no item and is" : "match no item and are"} left out.`, `سيتم ترك ${arCount(left, ["مجموعة إضافات واحدة", "مجموعتي إضافات", "مجموعات إضافات", "مجموعة إضافات"])} لعدم مطابقتها أي صنف.`) : "",
    ].filter(Boolean).join(" ");
  };
  const addOnNote = addOnsNote();
  const assignedCount = photos.filter((photo) => photo.productId !== null).length;
  return <div className="grid min-h-0 flex-1 gap-4 overflow-y-auto px-4 py-4">
    <div className="flex flex-wrap gap-2">
      <Button type="button" variant="outline" onClick={() => void downloadTemplate("xlsx")}><Download /><span>{pick(ctx.locale, "Template", "النموذج")} <bdi dir="ltr">(.xlsx)</bdi></span></Button>
      <Button type="button" variant="outline" onClick={() => void downloadTemplate("csv")}><Download /><span>{pick(ctx.locale, "Template", "النموذج")} <bdi dir="ltr">(.csv)</bdi></span></Button>
      <Button type="button" variant="outline" disabled={busy} onClick={() => input.current?.click()}><Upload />{pick(ctx.locale, "Choose spreadsheet", "اختيار ملف الجدول")}</Button>
      <Input ref={input} className="hidden" type="file" accept=".xlsx,.csv,.xls,text/csv" onChange={(event) => {
        const file = event.currentTarget.files?.[0];
        event.currentTarget.value = "";
        if (file) void readSheet(file);
      }} />
    </div>

    {cards && <FlavourMerge rows={rows} language={language ?? ctx.locale} locale={ctx.locale} onRows={setRows} />}
    <ImportPreview rows={rows} locale={ctx.locale} cards={cards} />
    {addOnNote && <p role="status" className="text-sm text-muted-foreground">{addOnNote}</p>}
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
          {pick(ctx.locale, `Upload ${enCount(assignedCount, "photo")}`, `رفع ${arCount(assignedCount, ["صورة واحدة", "صورتين", "صور", "صورة"])}`)}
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
