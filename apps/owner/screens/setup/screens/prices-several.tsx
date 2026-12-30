// Owns "Choose several" on the "prices" screen: tick items, then move them, give them one price, hide or show them, or
// delete them. It fills the phone, over the list. Excludes what each does to the menu (prices-model.ts) and the Undo line.
import { useState } from "react";
import { Coins, Eye, EyeOff, FolderInput, Trash2, type LucideIcon } from "lucide-react";
import { Button } from "@/apps/shared/components/ui/button";
import { Sheet, SheetContent, SheetTitle } from "@/apps/shared/components/ui/sheet";
import { cn } from "@/apps/shared/utils";
import { arCount, enCount } from "@/apps/shared/plural";
import { needsMainPrice, type CatalogDraft } from "@/apps/owner/screens/catalog/catalog-model";
import { ProductThumb } from "@/apps/owner/screens/catalog/product-row";
import { useSetup } from "../step";
import { Chips, PriceBox, priceWords, readPrice, Tick } from "./menu-fields";
import { say } from "./menu-model";
import { highestPrice, itemsOf, tooHigh, type Bulk } from "./prices-model";
import { Tabs, type Tab } from "./prices-row";

type Props = {
  menu: CatalogDraft; currency: string; tabs: Tab[]; section: string; onSection: (id: string) => void;
  /** Does it, and closes. */
  onDo: (ids: Set<string>, action: Bulk) => void;
  onClose: () => void;
};

export function SeveralSheet({ menu, currency, tabs, section, onSection, onDo, onClose }: Props) {
  const { businessId, pageId, locale } = useSetup();
  const t = (en: string, ar: string) => (locale === "en" ? en : ar);
  const [picked, setPicked] = useState<ReadonlySet<string>>(new Set());
  const [asking, setAsking] = useState<"move" | "price" | "delete" | null>(null);
  const [price, setPrice] = useState("");
  const [wrong, setWrong] = useState(false);
  const ids = new Set(menu.products.filter((product) => picked.has(product.id)).map((product) => product.id));
  const count = ids.size;
  const allHidden = count > 0 && menu.products.every((product) => !ids.has(product.id) || !product.visible);
  const items = (n: number) => (locale === "en" ? enCount(n, "item") : arCount(n, ["صنف واحد", "صنفين", "أصناف", "صنفًا"]));
  const toggle = (id: string) => { setAsking(null); setPicked((now) => { const next = new Set(now); if (next.has(id)) next.delete(id); else next.add(id); return next; }); };
  const done = (action: Bulk) => { onDo(ids, action); onClose(); };

  const action = (key: string, Icon: LucideIcon, label: string, press: () => void) => (
    <button key={key} type="button" data-action={key} disabled={!count} aria-pressed={asking === key} onClick={press}
      className={cn("grid justify-items-center gap-1 rounded-xl px-1 py-2.5 text-sm font-semibold outline-none transition-transform focus-visible:ring-3 focus-visible:ring-ring/50 active:scale-[0.97] disabled:opacity-40",
        asking === key ? "bg-foreground text-background" : "bg-muted")}>
      <Icon aria-hidden="true" className="size-5" />{label}
    </button>
  );

  function setOne() {
    const minor = readPrice(price);
    if (minor === null || minor === undefined || tooHigh(price)) { setWrong(true); return; }
    done({ kind: "price", priceMinor: minor });
  }

  return (
    <Sheet open onOpenChange={(next) => { if (!next) onClose(); }}>
      <SheetContent side="bottom" showCloseButton={false} aria-describedby={undefined} dir={locale === "ar" ? "rtl" : "ltr"} lang={locale} className="mx-auto h-dvh max-h-dvh w-full max-w-xl gap-0 p-0" data-several>
        <div className="flex h-full min-h-0 flex-col">
          <div className="grid gap-3 px-4 pt-4 pb-2">
            <SheetTitle className="text-2xl font-semibold">{t("Choose several", "اختر عدة أصناف")}</SheetTitle>
            <Tabs label={t("Sections", "الأقسام")} tabs={tabs} chosen={section} onChoose={onSection} />
          </div>
          <ul className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4">
            {itemsOf(menu, section).map((product) => (
              <li key={product.id}>
                <button type="button" role="checkbox" aria-checked={picked.has(product.id)} data-pick={product.id} onClick={() => toggle(product.id)}
                  className="flex min-h-[54px] w-full items-center gap-3 border-b py-1 text-start outline-none focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:ring-inset">
                  <Tick on={picked.has(product.id)} />
                  <ProductThumb businessId={businessId} pageId={pageId} locale={locale} product={product} className="size-10 rounded-xl" />
                  <span className="grid min-w-0 flex-1"><span className="font-semibold break-words"><bdi>{say(product.title, locale)}</bdi></span>
                    {!product.visible && <span className="text-xs text-muted-foreground">{t("Hidden from guests", "مخفي عن العملاء")}</span>}</span>
                  <span className="shrink-0 text-sm text-muted-foreground tabular-nums">{product.priceMinor === null ? (needsMainPrice(product) ? t("No main price", "بلا سعر أساسي") : t("No price", "بلا سعر")) : `${priceWords(product.priceMinor)} ${currency}`}</span>
                </button>
              </li>
            ))}
          </ul>
          <div className="grid gap-2 border-t px-4 pt-2.5 pb-[calc(0.5rem+env(safe-area-inset-bottom))]">
            <p role="status" className="text-center text-sm font-semibold">{count ? t(`${count} chosen`, `اخترت ${count}`) : t("Tick the items", "علّم الأصناف")}</p>
            {asking === "move" && count > 0 && (
              <div className="grid max-h-40 gap-2 overflow-y-auto">
                <span className="text-sm font-medium">{t("Move to", "انقل إلى")}</span>
                <Chips label={t("Move to", "انقل إلى")} chosen={null} onChoose={(to) => done({ kind: "move", to, from: section })}
                  list={menu.categories.filter((each) => each.id !== section).map((each) => ({ id: each.id, name: say(each.title, locale) }))} />
                {menu.categories.every((each) => each.id === section) && <p className="text-sm text-muted-foreground">{t("There is no other section.", "لا يوجد قسم آخر.")}</p>}
              </div>
            )}
            {asking === "price" && count > 0 && (
              <div className="grid gap-1">
                <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-2">
                  <PriceBox label={t(`New price (${currency})`, `السعر الجديد (${currency})`)} value={price} wrong={wrong} className="h-12" onChange={(next) => { setWrong(false); setPrice(next); }} />
                  <Button type="button" size="touch" className="h-12 rounded-xl font-semibold" data-set-price onClick={setOne}>{t(`Set for ${items(count)}`, `طبّق على ${items(count)}`)}</Button>
                </div>
                {wrong && <p role="alert" className="text-sm text-destructive">{tooHigh(price) ? highestPrice(locale) : t("Type a price such as 75 or 12.50.", "اكتب سعرًا مثل 75 أو 12.50.")}</p>}
              </div>
            )}
            {asking === "delete" && count > 0 && (
              <Button type="button" variant="destructive" size="touch" className="h-12 rounded-xl font-semibold" data-delete-yes onClick={() => done({ kind: "delete" })}>{t(`Delete ${items(count)}`, `احذف ${items(count)}`)}</Button>
            )}
            <div className="grid grid-cols-4 gap-2">
              {action("move", FolderInput, t("Move", "انقل"), () => setAsking(asking === "move" ? null : "move"))}
              {action("price", Coins, t("Price", "السعر"), () => setAsking(asking === "price" ? null : "price"))}
              {allHidden ? action("show", Eye, t("Show", "أظهر"), () => done({ kind: "visible", on: true }))
                : action("hide", EyeOff, t("Hide", "أخفِ"), () => done({ kind: "visible", on: false }))}
              {action("delete", Trash2, t("Delete", "احذف"), () => setAsking(asking === "delete" ? null : "delete"))}
            </div>
            <button type="button" data-cancel onClick={onClose} className="min-h-11 text-sm text-muted-foreground underline-offset-4 hover:underline">{t("Cancel", "إلغاء")}</button>
          </div>
        </div>
      </SheetContent>
    </Sheet>
  );
}
