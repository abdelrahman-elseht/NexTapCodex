// Owns how the importer's rows are shown before saving: a table (every column, for the catalog screen) or, with `cards`, one short card per row that
// reads on a phone (the owner wizard): name, price, section, options, then the row's errors (red, block the row) and warnings (yellow, never block it).
// Excludes parsing, validation and saving (catalog-import.ts, catalog-import-editor.tsx).
import type { ImportCellError, ImportColumn, ImportPreviewRow } from "./catalog-import";
import { pick, type Locale } from "../copy";

type Props = { rows: readonly ImportPreviewRow[]; locale: Locale; /** One card per row instead of the table. */ cards?: boolean };

const status = (row: ImportPreviewRow, locale: Locale) => (row.errors.length ? pick(locale, "Fix row", "أصلح الصف") : pick(locale, "Ready", "جاهز"));
const message = (entry: ImportCellError, locale: Locale) => pick(locale, entry.message.en, entry.message.ar);
/** Same yellow as an empty wizard field (field-row.tsx): a real doubt or a missing cell. */
const YELLOW = "bg-yellow-50 text-yellow-900";
/** "Translated by AI": a calm tint, so the yellow cells are only the owner's real doubts. */
const AI = "bg-sky-50 text-sky-900";
const toneOf = (entry: ImportCellError | undefined) => (entry?.kind === "ai" ? AI : YELLOW);

export function ImportPreview({ rows, locale, cards = false }: Props) {
  if (!rows.length) return null;
  return cards ? <CardList rows={rows} locale={locale} /> : <Table rows={rows} locale={locale} />;
}

function Table({ rows, locale }: { rows: readonly ImportPreviewRow[]; locale: Locale }) {
  const columns = Object.keys(rows[0]!.values) as ImportColumn[];
  return <div className="overflow-x-auto rounded-lg border">
    <table className="w-full text-sm">
      <thead><tr>{["#", ...columns, pick(locale, "Status", "الحالة")].map((head) => <th className="border-b px-2 py-2 text-start" key={head}>{head}</th>)}</tr></thead>
      <tbody>{rows.map((row) => <tr key={row.row}>
        <td className="px-2 py-2">{row.row}</td>
        {columns.map((key) => {
          const error = row.errors.find((entry) => entry.column === key);
          const warning = row.warnings.find((entry) => entry.column === key);
          return <td className={`px-2 py-2 ${warning && !error ? toneOf(warning) : ""}`} data-mark={error ? "error" : warning ? "warning" : undefined} key={key}>{row.values[key]}
            {error && <span className="block text-xs text-destructive">{message(error, locale)}</span>}
            {warning && !error && <span className="block text-xs">{message(warning, locale)}</span>}
          </td>;
        })}
        <td className="px-2 py-2">{status(row, locale)}</td>
      </tr>)}</tbody>
    </table>
  </div>;
}

/** A row's own text first in the page the owner reads: the owner's language, else whichever name was read. */
const nameOf = (row: ImportPreviewRow, locale: Locale) => (locale === "ar" ? row.values["name AR"] || row.values["name EN"] : row.values["name EN"] || row.values["name AR"]);

function CardList({ rows, locale }: { rows: readonly ImportPreviewRow[]; locale: Locale }) {
  return <ul className="grid gap-2" aria-label={pick(locale, "Items read", "الأصناف المقروءة")}>{rows.map((row) => {
    const options = (row.product?.options ?? []).map((group) => group.title[locale] || group.title.en || group.title.ar || "").filter(Boolean);
    const marked = (column: ImportColumn) => row.warnings.some((entry) => entry.column === column && entry.kind !== "ai");
    const description = locale === "ar" ? row.values["description AR"] || row.values["description EN"] : row.values["description EN"] || row.values["description AR"];
    return <li key={row.row} data-row={row.row} data-ready={row.errors.length ? "no" : "yes"} className="grid gap-1 rounded-lg border p-3 text-sm">
      <div className="flex items-baseline justify-between gap-3">
        <span dir="auto" className={`min-w-0 break-words font-semibold ${marked("name EN") || marked("name AR") ? `rounded px-1 ${YELLOW}` : ""}`}>{nameOf(row, locale) || "—"}</span>
        <span className={`shrink-0 tabular-nums ${marked("price") ? `rounded px-1 ${YELLOW}` : ""}`} dir="ltr">{row.values.price || "—"}</span>
      </div>
      <div className="flex items-center justify-between gap-3 text-xs text-muted-foreground">
        <span dir="auto" className={`min-w-0 truncate ${marked("section") ? `rounded px-1 ${YELLOW}` : ""}`}>{row.values.section || "—"}</span>
        <span className={row.errors.length ? "font-semibold text-destructive" : ""}>{status(row, locale)}</span>
      </div>
      {description && <p dir="auto" className="truncate text-xs text-muted-foreground">{description}</p>}
      {options.length > 0 && <p dir="auto" className={`text-xs ${marked("option groups") ? `rounded px-1 ${YELLOW}` : "text-muted-foreground"}`}>{options.join("، ")}</p>}
      {row.errors.map((entry) => <p key={`e-${entry.column}`} className="text-xs text-destructive">{message(entry, locale)}</p>)}
      {row.warnings.map((entry) => <p key={`w-${entry.column}`} className={`rounded px-1 text-xs ${toneOf(entry)}`}>{message(entry, locale)}</p>)}
    </li>;
  })}</ul>;
}
