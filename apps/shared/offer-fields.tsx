// Owns controlled offer editing and validation shared by owner and staff schedule screens.
import { Input } from "@/apps/shared/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/apps/shared/components/ui/select";
import { isOneProductOffer } from "@/workers/phase1-foundation/src/domain/offer-kind";

/** "price" is a new price or a bundle, made in Offers or on the product. It holds more than these boxes (titles, photos,
 *  choices), so it is shown as it is and saved back unchanged; only its dates are changed here. */
export type OfferDraft = { productIds: string[]; discount: { type: "percent" | "fixed" | "price"; value: number }; badge?: "hot" | "new" | "limited" | "bestseller"; title?: string; titleAr?: string };
type ErrorKey = "products_required" | "products_limit" | "products_invalid" | "discount_type" | "discount_value";
export function validateOfferDraft(value: unknown): ErrorKey[] {
  if (!value || typeof value !== "object") return ["products_required", "discount_type", "discount_value"];
  const draft = value as Partial<OfferDraft>;
  const errors: ErrorKey[] = [];
  if (!Array.isArray(draft.productIds) || !draft.productIds.length) errors.push("products_required");
  else if (draft.productIds.length > 50) errors.push("products_limit");
  else if (draft.productIds.some((id) => typeof id !== "string") || new Set(draft.productIds).size !== draft.productIds.length) errors.push("products_invalid");
  if (!draft.discount || !["percent", "fixed", "price"].includes(draft.discount.type)) errors.push("discount_type");
  else if (!Number.isInteger(draft.discount.value) || (draft.discount.type === "percent" ? draft.discount.value < 1 || draft.discount.value > 90 : draft.discount.value < 1)) errors.push("discount_value");
  return errors;
}
/** A new price or a bundle: its items and price, to read. */
function PriceOffer({ value, products, locale }: { value: OfferDraft; products: Array<{ id: string; title: string }>; locale: "en" | "ar" }) {
  const ar = locale === "ar";
  const ids = value.productIds ?? [];
  const kind = isOneProductOffer(value) ? (ar ? "سعر جديد" : "New price") : (ar ? "مجموعة بسعر واحد" : "Bundle price");
  const title = (ar ? value.titleAr || value.title : value.title || value.titleAr) ?? "";
  const names = ids.map((id) => products.find((product) => product.id === id)?.title).filter(Boolean).join(ar ? "، " : ", ");
  return <div className="grid gap-1 rounded-md border p-3 text-sm" dir={ar ? "rtl" : undefined}>
    <p className="font-medium">{kind}: <bdi>{(value.discount.value / 100).toFixed(2)}</bdi> {ar ? "ج.م" : "EGP"}</p>
    {title && <p dir="auto">{title}</p>}
    {names && <p className="text-muted-foreground" dir="auto">{names}</p>}
    <p className="text-xs text-muted-foreground">{ar ? "يمكنك تغيير تواريخه هنا. تبقى منتجاته وسعره كما هي." : "You can change its dates here. Its items and price stay as they are."}</p>
  </div>;
}
export function OfferFields(props: { value: OfferDraft; onChange: (value: OfferDraft) => void; products: Array<{ id: string; title: string }>; locale: "en" | "ar"; disabled?: boolean }) {
  return props.value.discount?.type === "price" ? <PriceOffer value={props.value} products={props.products} locale={props.locale} /> : <DiscountFields {...props} />;
}
function DiscountFields({ value, onChange, products, locale, disabled = false }: { value: OfferDraft; onChange: (value: OfferDraft) => void; products: Array<{ id: string; title: string }>; locale: "en" | "ar"; disabled?: boolean }) {
  const ar = locale === "ar";
  // Switching the type keeps the number typed: 30 stays 30, as a percent or as pounds (stored in piastres).
  const [type, setType] = [value.discount?.type === "fixed" ? "fixed" as const : "percent" as const, (next: "percent" | "fixed") => {
    const current = value.discount?.value ?? 0;
    if (next !== value.discount?.type) onChange({ ...value, discount: { type: next, value: next === "fixed" ? current * 100 : current / 100 } });
  }] as const;
  const errors = validateOfferDraft(value);
  const messages: Record<ErrorKey, string> = ar ? { products_required: "اختر منتجًا واحدًا على الأقل.", products_limit: "اختر 50 منتجًا كحد أقصى.", products_invalid: "يجب أن تكون المنتجات فريدة وصالحة.", discount_type: "اختر نوع الخصم.", discount_value: type === "percent" ? "أدخل نسبة صحيحة من 1 إلى 90." : "أدخل مبلغًا موجبًا بالجنيه المصري." } : { products_required: "Select at least one product.", products_limit: "Select no more than 50 products.", products_invalid: "Products must be valid and unique.", discount_type: "Choose a discount type.", discount_value: type === "percent" ? "Enter a whole percent from 1 to 90." : "Enter a positive amount in EGP." };
  const toggle = (id: string) => { const ids = value.productIds ?? []; onChange({ ...value, productIds: ids.includes(id) ? ids.filter((item) => item !== id) : [...ids, id] }); };
  const typeLabels = { percent: ar ? "خصم بالنسبة" : "Percent off", fixed: ar ? "خصم بمبلغ (ج.م)" : "Amount off (EGP)" };
  const badgeLabels: Record<string, string> = { automatic: ar ? "تلقائي (حسب الخصم)" : "Automatic (from discount)", hot: ar ? "عرض ساخن" : "Hot deal", new: ar ? "جديد" : "New", limited: ar ? "لفترة محدودة" : "Limited time", bestseller: ar ? "الأكثر مبيعًا" : "Best seller" };
  const amount = type === "fixed" ? String((value.discount?.value ?? 0) / 100) : String(value.discount?.value ?? "");
  return <div className="grid gap-3" dir={ar ? "rtl" : undefined}>
    {products.length === 0 ? <p className="text-sm text-muted-foreground">{ar ? "أضف منتجات إلى القائمة أولاً." : "Add products to your catalog first."}</p> : <fieldset className="grid gap-2"><legend className="text-sm font-medium">{ar ? "المنتجات" : "Products"}</legend>{products.length > 8 && <Input aria-label={ar ? "ابحث عن منتج" : "Search products"} placeholder={ar ? "ابحث عن منتج" : "Search products"} onChange={(event) => { const list = event.currentTarget.parentElement?.querySelectorAll<HTMLElement>("[data-product]"); list?.forEach((row) => { row.hidden = !row.dataset.product?.toLocaleLowerCase().includes(event.target.value.toLocaleLowerCase()); }); }} />}<div className="grid max-h-56 gap-1 overflow-auto">{products.map((product) => <label key={product.id} data-product={product.title} className="flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" disabled={disabled} checked={(value.productIds ?? []).includes(product.id)} onChange={() => toggle(product.id)} />{product.title}</label>)}</div></fieldset>}
    {errors.filter((error) => error.startsWith("products_")).map((error) => <p key={error} role="alert" className="text-sm text-destructive">{messages[error]}</p>)}
    <label className="grid gap-1.5 text-sm font-medium">{ar ? "نوع الخصم" : "Discount type"}<Select value={type} onValueChange={(next) => { if (next === "percent" || next === "fixed") setType(next); }} disabled={disabled}><SelectTrigger className="h-11 w-full"><SelectValue>{(picked: string) => typeLabels[picked as "percent" | "fixed"]}</SelectValue></SelectTrigger><SelectContent><SelectItem value="percent">{typeLabels.percent}</SelectItem><SelectItem value="fixed">{typeLabels.fixed}</SelectItem></SelectContent></Select></label>
    <label className="grid gap-1.5 text-sm font-medium">{ar ? "قيمة الخصم" : "Discount value"}<Input className="h-11" type="number" min={type === "percent" ? 1 : 0.01} max={type === "percent" ? 90 : undefined} step={type === "percent" ? 1 : 0.01} disabled={disabled} value={amount} onChange={(event) => { const raw = event.target.value; const parsed = Number(raw); const minor = type === "fixed" ? Math.round(parsed * 100) : parsed; onChange({ ...value, discount: { type, value: Number.isFinite(minor) ? minor : 0 } }); }} /></label>
    {errors.includes("discount_value") && <p role="alert" className="text-sm text-destructive">{messages.discount_value}</p>}
    <p className="text-xs text-muted-foreground">{ar ? "كل منتج تختاره يحصل على هذا الخصم، ويراه العملاء على المنتج في القائمة." : "Each product you pick gets this discount. Guests see it on the product in the menu."}</p>
    <label className="grid gap-1.5 text-sm font-medium">{ar ? "شارة العرض" : "Offer badge"}<Select value={value.badge ?? "automatic"} onValueChange={(next) => { if (next === "automatic") { const withoutBadge = { ...value }; delete withoutBadge.badge; onChange(withoutBadge); } else if (next && ["hot", "new", "limited", "bestseller"].includes(next)) onChange({ ...value, badge: next as NonNullable<OfferDraft["badge"]> }); }} disabled={disabled}><SelectTrigger className="h-11 w-full"><SelectValue>{(picked: string) => badgeLabels[picked]}</SelectValue></SelectTrigger><SelectContent>{Object.entries(badgeLabels).map(([key, label]) => <SelectItem key={key} value={key}>{label}</SelectItem>)}</SelectContent></Select></label>
  </div>;
}
