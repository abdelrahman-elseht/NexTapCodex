// Owns the one-line note above the preview that explains example content: in Edit, that parts marked Example are
// placeholders; in Customer view, which parts customers won't see yet, with a way back to add them.
// Excludes deciding which sections are examples (the Edit preview reports that) and opening editors (the screen does).
import { Button } from "@/apps/shared/components/ui/button";
import { listTitle } from "./editors/section-editor";
import { pick, type Locale } from "./copy";
import type { PreviewMode } from "./top-bar";

const NAMED = 3;

type Props = {
  locale: Locale;
  mode: PreviewMode;
  /** Section ids that show example content in Edit, in page order. */
  samples: ReadonlySet<string>;
  /** Opens the first missing section in Edit. */
  onAdd: (section: string) => void;
};

/** "Opening hours, About and Gallery", or "Opening hours, About, Gallery and 4 more". */
export function missingList(sections: readonly string[], locale: Locale): string {
  const names = sections.slice(0, NAMED).map((section) => listTitle(section, locale));
  const rest = sections.length - names.length;
  if (rest > 0) return pick(locale, `${names.join(", ")} and ${rest} more`, `${names.join("، ")} و${rest} أخرى`);
  if (names.length < 2) return names[0] ?? "";
  const last = names[names.length - 1];
  return pick(locale, `${names.slice(0, -1).join(", ")} and ${last}`, `${names.slice(0, -1).join("، ")} و${last}`);
}

export function SampleNote({ locale, mode, samples, onAdd }: Props) {
  const sections = [...samples];
  if (sections.length === 0) return null;
  const first = sections[0]!;
  return (
    <div
      role="note"
      data-testid="live-editor-sample-note"
      className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2 text-xs text-muted-foreground md:px-1"
    >
      {mode === "edit" ? (
        <p className="min-w-0 flex-1">
          {pick(locale,
            "Parts marked Example show sample content. Customers won't see them until you add your own.",
            "الأجزاء المعلّمة بكلمة «مثال» تعرض محتوى تجريبيًا، ولن يراها العملاء حتى تضيف محتواك.")}
        </p>
      ) : (
        <>
          <p className="min-w-0 flex-1">
            {pick(locale,
              `Customers won't see ${missingList(sections, locale)} until you add them. Edit shows examples there.`,
              `لن يرى العملاء ${missingList(sections, locale)} حتى تضيفها. وضع التعديل يعرض أمثلة مكانها.`)}
          </p>
          <Button type="button" variant="outline" size="sm" onClick={() => onAdd(first)}>
            {pick(locale, "Add in Edit", "أضف في التعديل")}
          </Button>
        </>
      )}
    </div>
  );
}
