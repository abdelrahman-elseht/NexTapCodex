// Owns the one-line note above the Customer view naming the parts customers won't see yet (they have nothing in them),
// with a way to add them.
// Excludes deciding which parts are empty (the Edit preview reports that) and opening editors (the screen does).
import { Button } from "@/apps/shared/components/ui/button";
import { listTitle } from "./editors/section-editor";
import { pick, type Locale } from "./copy";

const NAMED = 3;

type Props = {
  locale: Locale;
  /** Section ids with nothing of the owner's in them, in page order. */
  samples: ReadonlySet<string>;
  /** Opens the first missing section. */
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

export function SampleNote({ locale, samples, onAdd }: Props) {
  const sections = [...samples];
  if (sections.length === 0) return null;
  const first = sections[0]!;
  return (
    <div
      role="note"
      data-testid="live-editor-sample-note"
      className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2 text-xs text-muted-foreground md:px-1"
    >
      <p className="min-w-0 flex-1">
        {pick(locale,
          `Customers won't see ${missingList(sections, locale)} until you add them.`,
          `لن يرى العملاء ${missingList(sections, locale)} حتى تضيفها.`)}
      </p>
      <Button type="button" variant="outline" size="sm" onClick={() => onAdd(first)}>
        {pick(locale, "Add", "أضف")}
      </Button>
    </div>
  );
}
