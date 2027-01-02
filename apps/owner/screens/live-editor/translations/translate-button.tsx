// Owns the "Arabic text" / "English text" button at the top of a section editor and the morph window it opens from.
// Shown only when guests can see the language the page is not written in (both languages on, or the owner chose the other
// one) and the section has text to translate. The panel and
// its word lists load only when the button is first pressed (translate-panel.tsx), so editing stays as light as before.
// Excludes the panel itself and which fields a section has (translation-fields.ts).
import { lazy, Suspense, useRef, useState } from "react";
import { Languages } from "lucide-react";
import { cn } from "@/apps/shared/utils";
import type { PreviewRect } from "../bridge-messages";
import { TourButton } from "@/apps/owner/ui";
import { pick } from "../copy";
import type { EditorProps } from "../editors/types";
import { MorphDialog } from "../morph-dialog";
import { missingCount, otherLanguage, secondTextShown, translatableFields } from "./translation-fields";

/** The "?" of the window, which the Language screen opens too. */
export const TRANSLATE_TOUR = <TourButton sub="page-translate" />;

const TranslatePanel = lazy(() => import("./translate-panel"));

/** "Arabic text" or "English text", in the owner's own language. */
export const languageTextLabel = (language: "en" | "ar", locale: "en" | "ar") =>
  language === "ar" ? pick(locale, "Arabic text", "النص العربي") : pick(locale, "English text", "النص الإنجليزي");

/** `label`: the second language's boxes are already on screen, so the button only offers the suggestions. */
export function TranslateButton({ section, ctx, model, index, onChange, label: named }: EditorProps & { section: string; label?: string }) {
  const { locale } = ctx;
  const buttonRef = useRef<HTMLButtonElement>(null);
  const [origin, setOrigin] = useState<PreviewRect | null>(null);
  const [open, setOpen] = useState(false);
  const [mounted, setMounted] = useState(false);
  if (!secondTextShown(model)) return null;
  const fields = translatableFields(model, section, index);
  if (!fields.length) return null;
  const target = otherLanguage(model.language);
  const missing = missingCount(model, fields, target);
  const label = named ?? languageTextLabel(target, locale);
  const status = missing
    ? pick(locale, `${missing} to write`, `${missing} متبقي`)
    : pick(locale, "Done", "مكتمل");

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        onClick={() => {
          const box = buttonRef.current?.getBoundingClientRect();
          setOrigin(box ? { x: box.left, y: box.top, width: box.width, height: box.height } : null);
          setMounted(true);
          setOpen(true);
        }}
        className="mb-4 flex min-h-11 w-full items-center gap-3 rounded-xl border bg-muted/40 px-3 text-start text-sm outline-none transition-colors hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50"
      >
        <Languages aria-hidden="true" className="size-5 shrink-0 text-primary" />
        <span className="flex-1 font-medium">{label}</span>
        {!named && <span className={cn("rounded-full px-2 py-0.5 text-xs", missing ? "bg-primary/10 text-primary" : "text-muted-foreground")}>{status}</span>}
      </button>
      {mounted && (
        <MorphDialog
          open={open}
          origin={origin}
          title={label}
          tour={TRANSLATE_TOUR}
          locale={locale}
          onRequestClose={() => setOpen(false)}
          onClosed={() => { setMounted(false); buttonRef.current?.focus(); }}
        >
          <Suspense fallback={<div className="min-h-40 flex-1" />}>
            <TranslatePanel section={section} ctx={ctx} model={model} index={index} onChange={onChange} onDone={() => setOpen(false)} />
          </Suspense>
        </MorphDialog>
      )}
    </>
  );
}
