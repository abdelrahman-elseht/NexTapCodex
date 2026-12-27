// Owns the product tag picker in the catalog product editor: one wrap of small chips (the ready ones, then the item's own),
// chosen ones dark, and the add-your-own fields behind one chip. The tags keep the order they were tapped in.
// Excludes the tag rules (product-tags.ts), saving (catalog-api.ts), and the product form around it.
import { useState, type KeyboardEvent } from "react";
import { Input } from "@/apps/shared/components/ui/input";
import { Button } from "@/apps/shared/components/ui/button";
import { cn } from "@/apps/shared/utils";
import { pick, type Locale } from "../copy";
import { Field } from "./controls";
import {
  PRODUCT_TAG_LIMIT, PRODUCT_TAG_MAX_LENGTH, PRODUCT_TAG_SUGGESTIONS, addCustomProductTag, customProductTagProblem,
  isProductTagSelected, productTagLabel, toggleProductTag, type ProductTag, type ProductTagProblem,
} from "./product-tags";

/** titled false: the place around it already says "Tags". */
type Props = { locale: Locale; tags: ProductTag[]; onChange: (tags: ProductTag[]) => void; titled?: boolean };

function problemText(problem: ProductTagProblem, locale: Locale): string {
  switch (problem) {
    case "empty": return pick(locale, "Type it in English.", "اكتبها بالإنجليزية.");
    case "too_long": return pick(locale, `Use ${PRODUCT_TAG_MAX_LENGTH} characters or fewer.`, `استخدم ${PRODUCT_TAG_MAX_LENGTH} حرفًا أو أقل.`);
    case "suggested": return pick(locale, "That tag is already above. Tap it.", "هذه العلامة موجودة بالأعلى. اضغط عليها.");
    case "duplicate": return pick(locale, "This tag is already selected.", "هذه العلامة مختارة بالفعل.");
    case "limit": return pick(locale, `Up to ${PRODUCT_TAG_LIMIT} tags. Remove one to add another.`, `حتى ${PRODUCT_TAG_LIMIT} علامات. أزل واحدة لإضافة غيرها.`);
  }
}

// The button keeps a 44 px touch height; the pill inside it is smaller, so ten tags take three rows and not the screen.
const chipButton = "flex min-h-11 max-w-full items-center rounded-full outline-none focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-40";
const chipPill = "max-w-full break-words rounded-full border px-3 py-1 text-sm leading-6";

export function ProductTagsPicker({ locale, tags, onChange, titled = true }: Props) {
  const [english, setEnglish] = useState("");
  const [arabic, setArabic] = useState("");
  const [problem, setProblem] = useState<ProductTagProblem | null>(null);
  const [adding, setAdding] = useState(false);
  const full = tags.length >= PRODUCT_TAG_LIMIT;
  const suggested = (tag: ProductTag) => PRODUCT_TAG_SUGGESTIONS.some((suggestion) => isProductTagSelected([tag], suggestion));
  const chips: ProductTag[] = [...PRODUCT_TAG_SUGGESTIONS, ...tags.filter((tag) => !suggested(tag))];

  function tap(tag: ProductTag) {
    setProblem(null);
    onChange(toggleProductTag(tags, tag));
  }

  function addOwn() {
    const next = customProductTagProblem(tags, english, arabic);
    if (next) return setProblem(next);
    onChange(addCustomProductTag(tags, english, arabic));
    setEnglish("");
    setArabic("");
    setProblem(null);
    setAdding(false);
  }

  function submitOnEnter(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key !== "Enter") return;
    event.preventDefault();
    addOwn();
  }

  const body = (
    <div className="grid gap-2">
      <div role="group" aria-label={pick(locale, "Tags", "العلامات")} className="flex flex-wrap gap-x-1.5">
        {chips.map((tag) => {
          const pressed = isProductTagSelected(tags, tag);
          return (
            <button key={tag.en} type="button" aria-pressed={pressed} disabled={!pressed && full} onClick={() => tap(tag)} className={chipButton}>
              <span className={cn(chipPill, pressed ? "border-foreground bg-foreground font-medium text-background" : "text-muted-foreground")}>{productTagLabel(tag, locale)}</span>
            </button>
          );
        })}
        {!full && !adding && (
          <button type="button" className={chipButton} onClick={() => setAdding(true)}>
            <span className={cn(chipPill, "border-dashed font-medium")}>{pick(locale, "+ Your own", "+ من عندك")}</span>
          </button>
        )}
      </div>
      {full && <p role="status" className="text-sm text-muted-foreground">{problemText("limit", locale)}</p>}
      {adding && !full && (
        <div className="grid gap-2">
          <div className="grid grid-cols-2 gap-2">
            <Input aria-label={pick(locale, "Your tag in English", "علامتك بالإنجليزية")} placeholder={pick(locale, "In English", "بالإنجليزية")}
              value={english} maxLength={PRODUCT_TAG_MAX_LENGTH} onChange={(event) => setEnglish(event.target.value)} onKeyDown={submitOnEnter} className="h-11 min-w-0" />
            <Input dir="rtl" aria-label={pick(locale, "Your tag in Arabic (optional)", "علامتك بالعربية (اختياري)")} placeholder={pick(locale, "In Arabic", "بالعربية")}
              value={arabic} maxLength={PRODUCT_TAG_MAX_LENGTH} onChange={(event) => setArabic(event.target.value)} onKeyDown={submitOnEnter} className="h-11 min-w-0" />
          </div>
          <Button type="button" variant="outline" size="touch" className="justify-self-start" onClick={addOwn}>{pick(locale, "Add tag", "إضافة علامة")}</Button>
          {problem && <p role="alert" className="text-sm text-destructive">{problemText(problem, locale)}</p>}
        </div>
      )}
    </div>
  );

  if (!titled) return body;
  return (
    <Field id="product-tags" label={pick(locale, "Tags", "العلامات")} hint={pick(locale, `Tap to choose, up to ${PRODUCT_TAG_LIMIT}.`, `اضغط للاختيار، حتى ${PRODUCT_TAG_LIMIT}.`)}>
      {body}
    </Field>
  );
}
