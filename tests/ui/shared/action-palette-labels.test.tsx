import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

// The real dialog renders in a portal, which server rendering skips, so the command parts are stubbed to print the
// screen-reader labels they receive.
vi.mock("@/apps/shared/components/ui/command", () => {
  const Pass = ({ children }: { children?: ReactNode }) => <>{children}</>;
  return {
    CommandDialog: ({ title, description, children }: { title?: string; description?: string; children?: ReactNode }) => (
      <div data-title={title} data-description={description}>{children}</div>
    ),
    CommandList: ({ label, children }: { label?: string; children?: ReactNode }) => <div data-list-label={label}>{children}</div>,
    Command: Pass,
    CommandEmpty: Pass,
    CommandGroup: Pass,
    CommandInput: () => null,
    CommandItem: Pass,
  };
});

const { default: ActionPaletteDialog } = await import("@/apps/shared/action-palette-dialog");
const { LocaleProvider } = await import("@/apps/shared/locale");

function render(locale: "en" | "ar") {
  return renderToStaticMarkup(
    <LocaleProvider locale={locale}>
      <ActionPaletteDialog actions={[]} open onOpenChange={() => {}} onActionDone={() => {}} />
    </LocaleProvider>,
  );
}

describe("action palette screen-reader labels", () => {
  it("speaks Arabic in Arabic, with no English left", () => {
    const html = render("ar");
    expect(html).toContain('data-title="قائمة الإجراءات"');
    expect(html).toContain('data-description="ابحث عن إجراء لتشغيله."');
    expect(html).toContain('data-list-label="الإجراءات المقترحة"');
    expect(html).not.toContain("Command Palette");
    expect(html).not.toContain("Suggestions");
  });

  it("uses plain English in English", () => {
    const html = render("en");
    expect(html).toContain('data-title="Actions"');
    expect(html).toContain('data-list-label="Suggested actions"');
  });
});
