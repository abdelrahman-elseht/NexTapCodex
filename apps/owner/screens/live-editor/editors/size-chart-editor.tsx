// Owns the size chart builder in the catalog product editor (owner, Dec 17 2026): start from a ready-made chart (tops,
// trousers, shoes, kids), then change the numbers, add or remove a size or a measurement, pick cm or inches, and choose
// whether the same chart goes on the other products in the product's categories. Kept easy on purpose: no blank table to
// design. Excludes the chart rules and templates (workers/.../domain/size-chart.ts), saving (catalog-products-editor.tsx)
// and how customers see it (public/profile-assets/site/catalog.js).
import { X } from "lucide-react";
import { Input } from "@/apps/shared/components/ui/input";
import { Button } from "@/apps/shared/components/ui/button";
import { SIZE_CHART_LIMITS, SIZE_CHART_TEMPLATES, validateSizeChart, type SizeChart } from "@/workers/phase1-foundation/src/domain/size-chart";
import { pick, type Locale } from "../copy";
import { Segmented, SwitchRow } from "./controls";

type Props = {
  locale: Locale;
  chart: SizeChart | null;
  onChange: (chart: SizeChart | null) => void;
  /** Use the same chart on every product that shares one of this product's categories. */
  shared: boolean;
  onShared: (next: boolean) => void;
};

const cell = "h-10 min-w-0 px-2 text-center text-sm tabular-nums";

/** One sentence when the chart can't be saved yet (an empty box), else null. */
export function sizeChartProblem(chart: SizeChart | null, locale: Locale): string | null {
  if (!chart) return null;
  try {
    validateSizeChart(chart);
    return null;
  } catch {
    return pick(locale, "Size chart: fill every box, or remove the empty size or measurement.", "جدول المقاسات: املأ كل الخانات، أو احذف المقاس أو القياس الفارغ.");
  }
}

export function SizeChartEditor({ locale, chart, onChange, shared, onShared }: Props) {
  const other = locale === "en" ? "ar" : "en";
  if (!chart) {
    return (
      <section className="grid gap-3" aria-labelledby="size-chart-title">
        <h3 id="size-chart-title" className="text-sm font-semibold">{pick(locale, "Size chart", "جدول المقاسات")}</h3>
        <p className="text-sm text-muted-foreground">{pick(locale, "Optional. Pick the closest one, then change the numbers.", "اختياري. اختر الأقرب، ثم غيّر الأرقام.")}</p>
        <div className="flex flex-wrap gap-2">
          {SIZE_CHART_TEMPLATES.map((template) => (
            <Button key={template.id} type="button" variant="outline" className="min-h-11" onClick={() => onChange(structuredClone(template.chart))}>
              {template.name[locale]}
            </Button>
          ))}
        </div>
      </section>
    );
  }

  const columns = chart.columns.length;
  const setColumn = (index: number, text: string) => onChange({ ...chart, columns: chart.columns.map((column, i) => {
    if (i !== index) return column;
    // the other language follows until the owner translates it (the Translate button covers the rest of the page)
    const follows = column[other] === column[locale];
    return { ...column, [locale]: text, ...(follows ? { [other]: text } : {}) };
  }) });
  const setSize = (row: number, text: string) => onChange({ ...chart, rows: chart.rows.map((entry, i) => (i === row ? { ...entry, size: text } : entry)) });
  const setValue = (row: number, column: number, text: string) => onChange({ ...chart, rows: chart.rows.map((entry, i) =>
    (i === row ? { ...entry, values: entry.values.map((value, j) => (j === column ? text : value)) } : entry)) });
  const addRow = () => onChange({ ...chart, rows: [...chart.rows, { size: "", values: Array.from({ length: columns }, () => "") }] });
  const removeRow = (row: number) => onChange(chart.rows.length > 1 ? { ...chart, rows: chart.rows.filter((_, i) => i !== row) } : null);
  const addColumn = () => onChange({ ...chart, columns: [...chart.columns, { en: "", ar: "" }], rows: chart.rows.map((entry) => ({ ...entry, values: [...entry.values, ""] })) });
  const removeColumn = (column: number) => onChange(columns > 1
    ? { ...chart, columns: chart.columns.filter((_, i) => i !== column), rows: chart.rows.map((entry) => ({ ...entry, values: entry.values.filter((_, j) => j !== column) })) }
    : null);
  const grid = { gridTemplateColumns: `minmax(3.5rem, 4.5rem) repeat(${columns}, minmax(3.5rem, 1fr)) 2.75rem` };
  const removeLabel = (name: string) => pick(locale, `Remove ${name || "this"}`, `احذف ${name || "هذا"}`);

  return (
    <section className="grid gap-3" aria-labelledby="size-chart-title">
      <div className="flex items-center justify-between gap-2">
        <h3 id="size-chart-title" className="text-sm font-semibold">{pick(locale, "Size chart", "جدول المقاسات")}</h3>
        <Button type="button" variant="ghost" className="min-h-11" onClick={() => onChange(null)}>{pick(locale, "Remove chart", "احذف الجدول")}</Button>
      </div>
      <Segmented label={pick(locale, "Measured in", "القياس بـ")} value={chart.unit}
        options={[{ value: "cm", label: pick(locale, "cm", "سم") }, { value: "in", label: pick(locale, "inches", "بوصة") }]}
        onChange={(unit) => onChange({ ...chart, unit })} />
      <div className="grid gap-2 overflow-x-auto" role="group" aria-label={pick(locale, "Size chart table", "جدول المقاسات")}>
        <div className="grid items-center gap-1" style={grid}>
          <span className="text-xs font-medium text-muted-foreground">{pick(locale, "Size", "المقاس")}</span>
          {chart.columns.map((column, index) => (
            <div key={index} className="grid gap-1">
              <Input aria-label={pick(locale, `Measurement ${index + 1}`, `القياس ${index + 1}`)} value={column[locale]} maxLength={SIZE_CHART_LIMITS.columnName}
                placeholder={pick(locale, "Chest", "الصدر")} className={cell} onChange={(event) => setColumn(index, event.target.value)} />
              <Button type="button" variant="ghost" size="touch" className="px-1 text-xs" onClick={() => removeColumn(index)}>{removeLabel(column[locale])}</Button>
            </div>
          ))}
          <span />
        </div>
        {chart.rows.map((row, rowIndex) => (
          <div key={rowIndex} className="grid items-center gap-1" style={grid}>
            <Input aria-label={pick(locale, `Size ${rowIndex + 1}`, `المقاس ${rowIndex + 1}`)} value={row.size} maxLength={SIZE_CHART_LIMITS.size}
              placeholder="M" className={`${cell} font-semibold`} onChange={(event) => setSize(rowIndex, event.target.value)} />
            {row.values.map((value, columnIndex) => (
              <Input key={columnIndex} inputMode="decimal" aria-label={`${row.size || pick(locale, "Size", "المقاس")} ${chart.columns[columnIndex]?.[locale] ?? ""}`}
                value={value} maxLength={SIZE_CHART_LIMITS.value} className={cell} onChange={(event) => setValue(rowIndex, columnIndex, event.target.value)} />
            ))}
            <Button type="button" variant="ghost" size="icon" className="size-11" aria-label={removeLabel(row.size)} onClick={() => removeRow(rowIndex)}><X aria-hidden="true" /></Button>
          </div>
        ))}
      </div>
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="outline" className="min-h-11" disabled={chart.rows.length >= SIZE_CHART_LIMITS.rows} onClick={addRow}>{pick(locale, "Add a size", "أضف مقاسًا")}</Button>
        <Button type="button" variant="outline" className="min-h-11" disabled={columns >= SIZE_CHART_LIMITS.columns} onClick={addColumn}>{pick(locale, "Add a measurement", "أضف قياسًا")}</Button>
      </div>
      <SwitchRow checked={shared} onCheckedChange={onShared}
        label={pick(locale, "Use this chart on all products in the same categories", "استخدم هذا الجدول لكل المنتجات في نفس الفئات")} />
    </section>
  );
}
