// A stand-in page for running the guest menu's own scripts (catalog.js, quick-add.js) in a vm: every element answers any
// property, keeps what is appended to it and the listeners put on it. Excludes layout and drawing (the e2e journeys).
export type FakeElement = Record<string, unknown> & {
  className: string; kids: FakeElement[]; listeners: Record<string, Array<(event: unknown) => void>>; children: FakeElement[];
  onclick?: () => void;
};

// Known DOM state is kept; anything else is another element, which can also be called as a method returning an element.
export function fakeElement(): FakeElement {
  const byQuery = new Map<string, FakeElement>();
  let children: FakeElement[] | undefined;
  const target = Object.assign(() => fakeElement(), {
    listeners: {} as FakeElement["listeners"], kids: [] as FakeElement[], textContent: "", hidden: false, value: "",
    style: { setProperty() {} }, dataset: {}, offsetWidth: 0, offsetHeight: 100, scrollHeight: 0, clientWidth: 0, clientHeight: 800,
    classList: { add() {}, remove() {}, toggle() {}, contains: () => false },
    addEventListener(type: string, fn: (event: unknown) => void) { (target.listeners[type] ??= []).push(fn); },
    append(...nodes: FakeElement[]) { target.kids.push(...nodes); },
    querySelector(selector: string) { if (!byQuery.has(selector)) byQuery.set(selector, fakeElement()); return byQuery.get(selector); },
    querySelectorAll: () => [],
    getBoundingClientRect: () => ({ top: 0, left: 0, width: 0, height: 0, right: 0, bottom: 0 }),
  }) as unknown as FakeElement;
  return new Proxy(target, {
    get(object, key) {
      // as many children as a destructuring asks for, the same ones each time
      if (key === "children") return (children ??= [fakeElement(), fakeElement(), fakeElement()]);
      if (key in object || typeof key === "symbol") return Reflect.get(object, key);
      return fakeElement();
    },
  });
}
