// Owns the routing of self-saving editors (catalog, offers, Wi-Fi) that persist through their own APIs, not the profile draft.
// Excludes profile section editors (section-editor.tsx) and the dialog frame (morph-dialog.tsx). Each editor brings its own footer.
import type { SelectContext } from "../bridge-messages";
import type { EditorContext } from "./photo-picker";
import { CatalogCategoriesEditor } from "./catalog-categories-editor";
import { CatalogProductsEditor } from "./catalog-products-editor";
import { OffersEditor } from "./offers-editor";
import { WifiFormEditor } from "./wifi-form-editor";
import { OrderModesEditor, type OrderModesPatch } from "./order-modes-editor";
import { CatalogImportEditor } from "./catalog-import-editor";
import { Button } from "@/apps/shared/components/ui/button";
import { useState } from "react";

export const EXTERNAL_SECTIONS = ["catalog-products", "catalog-categories", "catalog-offers", "catalog-import", "wifi", "order-modes"] as const;
export type ExternalSection = (typeof EXTERNAL_SECTIONS)[number];

export function isExternalSection(section: string): section is ExternalSection {
  return (EXTERNAL_SECTIONS as readonly string[]).includes(section);
}

type Props = {
  section: ExternalSection;
  ctx: EditorContext;
  item: string | null;
  context: SelectContext | null;
  /** Receives the profile draft revision when the editor moved it (order types, Wi-Fi network). */
  onDraftRevision: (revision: number, patch?: OrderModesPatch) => void;
  /** Opens another part of the page from inside an editor (order times to the opening hours). */
  onOpenSection?: (section: string) => void;
  onSaved: () => void;
  /** Offers only: saved with the window left open, and its link to the Publish button. */
  onChanged: () => void;
  onShowPublish: () => void;
  onCancel: () => void;
  /** Offers only: an offer's card was left, so nothing typed there waits to be saved. */
  onLeftCard?: () => void;
};

export function ExternalEditor({ section, ctx, item, context, onDraftRevision, onOpenSection, onSaved, onChanged, onShowPublish, onCancel, onLeftCard }: Props) {
  const [importing, setImporting] = useState(false);
  if (section === "catalog-products" && importing) return <CatalogImportEditor ctx={ctx} onSaved={() => { setImporting(false); onSaved(); }} onCancel={() => setImporting(false)} />;
  switch (section) {
    case "catalog-products": return <div className="grid min-h-0 flex-1"><div className="flex justify-end border-b px-4 py-2"><Button type="button" variant="outline" onClick={() => setImporting(true)}>{ctx.locale === "ar" ? "استيراد الكتالوج" : "Import catalog"}</Button></div><CatalogProductsEditor ctx={ctx} item={item} context={context} onSaved={onSaved} onCancel={onCancel} /></div>;
    case "catalog-categories": return <CatalogCategoriesEditor ctx={ctx} onSaved={onSaved} onCancel={onCancel} />;
    case "catalog-offers": return <OffersEditor ctx={ctx} onSaved={onSaved} onChanged={onChanged} onShowPublish={onShowPublish} onCancel={onCancel} onLeftCard={onLeftCard} />;
    case "catalog-import": return <CatalogImportEditor ctx={ctx} onSaved={onSaved} onCancel={onCancel} />;
    case "wifi": return <WifiFormEditor ctx={ctx} onDraftRevision={onDraftRevision} onSaved={onSaved} onCancel={onCancel} />;
    case "order-modes": return <OrderModesEditor ctx={ctx} onDraftRevision={onDraftRevision} onSaved={onSaved} onCancel={onCancel} onOpenHours={onOpenSection && (() => onOpenSection("opening-hours"))} />;
  }
}
