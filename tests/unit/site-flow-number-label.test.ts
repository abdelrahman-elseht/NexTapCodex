// Runs flow-number.js in a vm context with a small fake DOM. The spoken value (aria-label) must follow every new value,
// even while the number is off-screen and its digits wait to be drawn. The cart summary's Taxes and Total once kept
// reading "0.00" to screen readers because the label was only refreshed by a draw.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { createContext, runInContext } from "node:vm";
import { describe, expect, it, vi } from "vitest";

const source = readFileSync(resolve("workers/phase1-foundation/public/profile-assets/site/flow-number.js"), "utf8");

class FakeNode {
  children: FakeNode[] = [];
  className = "";
  style: Record<string, string> = {};
  readonly classes = new Set<string>();
  classList = { add: (name: string) => this.classes.add(name), remove: (name: string) => this.classes.delete(name) };
  offsetHeight = 0;
  _p?: number;
  private ownText = "";
  get firstChild(): FakeNode | null { return this.children[0] ?? null; }
  get lastChild(): FakeNode | null { return this.children.at(-1) ?? null; }
  get textContent() { return this.ownText + this.children.map((child) => child.textContent).join(""); }
  set textContent(value: string) { this.ownText = value; this.children = []; }
  appendChild(child: FakeNode) {
    if (child instanceof FakeFragment) { this.children.push(...child.children); child.children = []; } else this.children.push(child);
    return child;
  }
}
class FakeFragment extends FakeNode {}

type Flow = FakeNode & {
  num: number;
  format: Record<string, unknown>;
  _vis: boolean;
  setAttribute(name: string, value: string): void;
  getAttribute(name: string): string | null;
  connectedCallback(): void;
  attributeChangedCallback(name: string, oldValue: string | null, newValue: string): void;
};

function loadFlowNumber() {
  const defined: Record<string, new () => Flow> = {};
  class HTMLElement extends FakeNode {
    attributes = new Map<string, string>();
    isConnected = true;
    attachShadow() { return Object.assign(new FakeNode(), { adoptedStyleSheets: [] as unknown[] }); }
    getAttribute(name: string) { return this.attributes.get(name) ?? null; }
    setAttribute(name: string, value: string) {
      const old = this.getAttribute(name);
      this.attributes.set(name, value);
      const self = this as unknown as Flow;
      if (name === "value" || name === "trend") self.attributeChangedCallback?.(name, old, value);
    }
  }
  const context = createContext({
    HTMLElement,
    CSSStyleSheet: class { replaceSync() { return undefined; } },
    IntersectionObserver: class { observe() { return undefined; } unobserve() { return undefined; } },
    customElements: { define: (name: string, ctor: new () => Flow) => { defined[name] = ctor; } },
    document: { hidden: false, createElement: () => new FakeNode(), createDocumentFragment: () => new FakeFragment() },
    Intl, Number, Object, Set, String, Math, setTimeout, clearTimeout,
    requestAnimationFrame: (fn: () => void) => fn(),
  });
  runInContext(source, context);
  const Ctor = defined["flow-number"];
  if (!Ctor) throw new Error("flow-number was not defined");
  return () => new Ctor();
}

describe("flow-number spoken value", () => {
  it("updates the label for a new value while the number is off-screen", () => {
    const make = loadFlowNumber();
    const flow = make();
    flow.setAttribute("value", "0");
    flow.connectedCallback();
    flow.format = { minimumFractionDigits: 2, maximumFractionDigits: 2 };
    expect(flow.getAttribute("aria-label")).toBe("0.00");

    // Not yet seen by the observer: the digits wait, the spoken value does not.
    expect(flow._vis).toBe(false);
    flow.setAttribute("value", "12.5");
    expect(flow.getAttribute("aria-label")).toBe("12.50");
    flow.setAttribute("value", "137.08");
    expect(flow.getAttribute("aria-label")).toBe("137.08");
  });

  it("keeps the label right when the number is on screen", () => {
    const make = loadFlowNumber();
    const flow = make();
    flow.setAttribute("value", "3");
    flow.connectedCallback();
    flow._vis = true;
    flow.setAttribute("value", "4");
    expect(flow.getAttribute("aria-label")).toBe("4");
  });

  it("draws the rolling reels only while it rolls, and rests on plain digits", () => {
    vi.useFakeTimers();
    try {
      const flow = loadFlowNumber()() as Flow & { wrap: FakeNode };
      flow.setAttribute("value", "3");
      flow.connectedCallback();
      flow._vis = true;
      expect([...flow.wrap.classes]).toEqual([]);
      flow.setAttribute("value", "4");
      vi.advanceTimersByTime(400);
      flow.setAttribute("value", "5");   // a change while it rolls keeps it rolling to its end
      vi.advanceTimersByTime(400);
      expect([...flow.wrap.classes]).toEqual(["roll"]);
      vi.advanceTimersByTime(400);
      expect([...flow.wrap.classes]).toEqual([]);
      expect(flow.wrap.children.map((slot) => slot.lastChild?.textContent)).toEqual(["5"]);
    } finally { vi.useRealTimers(); }
  });
});
