// Covers the switch with words beside it (Sold out today, Ask visitors for details): a lesson tells owners to tap the
// words, so they must be part of the switch's label. Excludes what each switch saves.
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { SwitchRow } from "@/apps/owner/screens/live-editor/editors/controls";

describe("a switch with its words beside it", () => {
  it("puts the words and the switch inside one label, so tapping the words presses the switch", () => {
    const html = renderToStaticMarkup(<SwitchRow checked={false} onCheckedChange={vi.fn()} label="Sold out today" />);
    expect(html).toMatch(/^<label[^>]*><span[^>]*>Sold out today<\/span><button[^>]*role="switch"/);
    expect(html).toMatch(/<\/label>$/);
  });
});
