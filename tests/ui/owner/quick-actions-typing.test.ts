// Covers hiding the floating + button while a text field has focus (Job 8 B item 5): which elements count as typing fields,
// and that the button state follows focusin and focusout on the document. Excludes the menu entries (quick-actions.test.ts).
import { describe, expect, it } from "vitest";
import { isTypingField, watchTyping } from "@/apps/owner/quick-actions";

const field = (tagName: string, type?: string) => ({ tagName, ...(type ? { type } : {}) });

describe("floating quick actions button while typing", () => {
  it("counts text inputs, text areas and selects as typing, and buttons, checkboxes and the page as not", () => {
    for (const typing of [field("INPUT"), field("INPUT", "text"), field("INPUT", "email"), field("INPUT", "tel"), field("INPUT", "number"), field("TEXTAREA"), field("SELECT"), { tagName: "DIV", isContentEditable: true }]) {
      expect(isTypingField(typing)).toBe(true);
    }
    for (const other of [field("INPUT", "checkbox"), field("INPUT", "radio"), field("INPUT", "submit"), field("INPUT", "file"), field("BUTTON"), field("DIV"), null]) {
      expect(isTypingField(other)).toBe(false);
    }
  });

  it("hides on focus into a field, stays hidden when focus moves to another field, and shows again on blur", () => {
    const listeners = new Map<string, (event: Event) => void>();
    const doc = { addEventListener: (name: string, handler: (event: Event) => void) => { listeners.set(name, handler); }, removeEventListener: (name: string) => { listeners.delete(name); } };
    const states: boolean[] = [];
    const stop = watchTyping(doc as unknown as Document, (typing) => states.push(typing));
    const fire = (name: string, event: Record<string, unknown>) => listeners.get(name)!(event as unknown as Event);
    const input = field("INPUT", "text"), area = field("TEXTAREA"), button = field("BUTTON");
    fire("focusin", { target: input });
    fire("focusout", { target: input, relatedTarget: area });
    fire("focusin", { target: area });
    fire("focusout", { target: area, relatedTarget: null });
    fire("focusin", { target: button });
    expect(states).toEqual([true, true, true, false, false]);
    stop();
    expect(listeners.size).toBe(0);
  });
});
