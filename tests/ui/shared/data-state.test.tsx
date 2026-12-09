/** Verifies the shared async-region contract without a browser runtime. */

import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { buttonVariants } from "@/apps/shared/components/ui/button";
import { AsyncRegion } from "@/apps/shared/data-state";

describe("AsyncRegion", () => {
  it("renders loading feedback while data is pending", () => {
    const markup = renderToStaticMarkup(
      <AsyncRegion
        state={{ status: "loading" }}
        onRetry={() => undefined}
        empty={<p>Nothing here</p>}
      >
        {(items: readonly string[]) => <p>{items.join(", ")}</p>}
      </AsyncRegion>,
    );

    expect(markup).toContain('role="status"');
    expect(markup).toContain("Loading");
  });

  it("renders the supplied actionable empty state", () => {
    const markup = renderToStaticMarkup(
      <AsyncRegion
        state={{ status: "success", data: [] }}
        onRetry={() => undefined}
        empty={<button type="button">Add a record</button>}
      >
        {(items: readonly string[]) => <p>{items.join(", ")}</p>}
      </AsyncRegion>,
    );

    expect(markup).toContain("Add a record");
    expect(markup).not.toContain('role="status"');
  });

  it("renders retry feedback and calls retry only when activated by the consumer", () => {
    const onRetry = vi.fn();
    const markup = renderToStaticMarkup(
      <AsyncRegion
        state={{
          status: "error",
          error: { code: "offline", message: "Could not load records." },
        }}
        onRetry={onRetry}
        empty={<p>Nothing here</p>}
      >
        {(items: readonly string[]) => <p>{items.join(", ")}</p>}
      </AsyncRegion>,
    );

    expect(markup).toContain('role="alert"');
    expect(markup).toContain("Could not load records.");
    expect(markup).toContain("Retry");
    expect(onRetry).not.toHaveBeenCalled();
  });
});

describe("shared button touch sizes", () => {
  it("provides 44px touch targets without changing existing compact sizes", () => {
    expect(buttonVariants({ size: "touch" })).toContain("h-11");
    expect(buttonVariants({ size: "touch-icon" })).toContain("size-11");
    expect(buttonVariants({ size: "default" })).toContain("h-8");
    expect(buttonVariants({ size: "lg" })).toContain("h-9");
    expect(buttonVariants({ size: "icon" })).toContain("size-8");
  });
});
