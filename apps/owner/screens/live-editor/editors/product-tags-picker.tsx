// Owns the product tag picker in the catalog product editor: suggested tag chips, the selected tags in tap order, and the add-your-own fields.
// Excludes the tag rules (product-tags.ts), saving (catalog-api.ts), and the product form around it.
import { useState, type KeyboardEvent } from "react";
import { X } from "lucide-react";
import { Input } from "@/apps/shared/components/ui/input";
import { Button } from "@/apps/shared/components/ui/button";
import { cn } from "@/apps/shared/utils";
import { pick, type Locale } from "../copy";
import { Field } from "./controls";
import {
  PRODUCT_TAG_LIMIT, PRODUCT_TAG_MAX_LENGTH, PRODUCT_TAG_SUGGESTIONS, addCustomProductTag, customProductTagProblem,
  isProductTagSelected, productTagLabel, toggleProductTag, type ProductTag, type ProductTagProblem,
} from "./product-tags";

type Props = { locale: Locale; tags: ProductTag[]; onChange: (tags: ProductTag[]) => void };

function problemText(problem: ProductTagProblem, locale: Locale): string {
  switch (problem) {
    case "empty": return pick(locale, "Type a tag name.", "اكتب اسم الوسم.");
    case "too_long": return pick(locale, `Use ${PRODUCT_TAG_MAX_LENGTH} characters or fewer.`, `استخدم ${PRODUCT_TAG_MAX_LENGTH} حرفًا أو أقل.`);
    case "suggested": return pick(locale, "That tag is in the suggestions. Tap it instead.", "هذا الوسم في الاقتراحات. اضغط عليه.");
    case "duplicate": return pick(locale, "This tag is already selected.", "هذا الوسم مختار بالفعل.");
    case "limit": return pick(locale, `Up to ${PRODUCT_TAG_LIMIT} tags. Remove one to add another.`, `حتى ${PRODUCT_TAG_LIMIT} وسوم. أزل واحدًا لإضافة غيره.`);
  }
}

const chipClass = "min-h-11 rounded-full border px-4 text-sm outline-none focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-50";

export function ProductTagsPicker({ locale, tags, onChange }: Props) {
  const [english, setEnglish] = useState("");
  const [arabic, setArabic] = useState("");
  const [problem, setProblem] = useState<ProductTagProblem | null>(null);
  const full = tags.length >= PRODUCT_TAG_LIMIT;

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
  }

  function submitOnEnter(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key !== "Enter") return;
    event.preventDefault();
    addOwn();
  }

  return (
    <Field
      id="product-tags"
      label={pick(locale, "Tags", "الوسوم")}
      hint={pick(locale, `Tap to add or remove, up to ${PRODUCT_TAG_LIMIT}. Tags appear in the order you tap them.`, `اضغط للإضافة أو الإزالة، حتى ${PRODUCT_TAG_LIMIT}. تظهر الوسوم بالترتيب الذي تضغط به.`)}
    >
      <div className="grid gap-3">
        {tags.length > 0 && (
          <ul aria-label={pick(locale, "Selected tags, in order", "الوسوم المختارة بالترتيب")} className="flex flex-wrap gap-2">
            {tags.map((tag) => (
              <li key={tag.en}>
                <button
                  type="button"
                  aria-label={pick(locale, `Remove ${productTagLabel(tag, "en")}`, `إزالة ${productTagLabel(tag, "ar")}`)}
                  onClick={() => tap(tag)}
                  className={cn(chipClass, "inline-flex items-center gap-1 border-primary bg-primary/10 font-medium text-foreground")}
                >
                  {productTagLabel(tag, locale)}
                  <X aria-hidden className="size-4" />
                </button>
              </li>
            ))}
          </ul>
        )}
        <div role="group" aria-label={pick(locale, "Suggested tags", "وسوم مقترحة")} className="flex flex-wrap gap-2">
          {PRODUCT_TAG_SUGGESTIONS.map((suggestion) => {
            const pressed = isProductTagSelected(tags, suggestion);
            return (
              <button
                key={suggestion.id}
                type="button"
                aria-pressed={pressed}
                disabled={!pressed && full}
                onClick={() => tap(suggestion)}
                className={cn(chipClass, pressed ? "border-primary bg-primary/10 font-medium text-foreground" : "text-muted-foreground hover:bg-muted")}
              >
                {productTagLabel(suggestion, locale)}
              </button>
            );
          })}
        </div>
        {full && !problem && <p role="status" className="text-sm text-muted-foreground">{problemText("limit", locale)}</p>}
        <div className="grid gap-2">
          <Input
            aria-label={pick(locale, "Your tag in English", "وسمك بالإنجليزية")}
            placeholder={pick(locale, "Add your own tag (English)", "أضف وسمًا خاصًا (إنجليزي)")}
            value={english}
            maxLength={PRODUCT_TAG_MAX_LENGTH}
            onChange={(event) => setEnglish(event.target.value)}
            onKeyDown={submitOnEnter}
            className="min-h-11"
          />
          <Input
            aria-label={pick(locale, "Your tag in Arabic (optional)", "وسمك بالعربية (اختياري)")}
            placeholder={pick(locale, "Arabic (optional, English is used if empty)", "بالعربية (اختياري، يُستخدم الإنجليزي إن تُرك فارغًا)")}
            value={arabic}
            maxLength={PRODUCT_TAG_MAX_LENGTH}
            onChange={(event) => setArabic(event.target.value)}
            onKeyDown={submitOnEnter}
            className="min-h-11"
          />
          <Button type="button" variant="outline" className="min-h-11 justify-self-start" onClick={addOwn}>
            {pick(locale, "Add tag", "إضافة وسم")}
          </Button>
        </div>
        {problem && <p role="alert" className="text-sm text-destructive">{problemText(problem, locale)}</p>}
      </div>
    </Field>
  );
}
