// An owner address that names no screen opens Home, in one step and at any depth. A relative redirect there kept
// appending to the address until React gave up ("Maximum update depth exceeded"), leaving a blank page.
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { OwnerApplication } from "@/apps/owner/workspace";

const redirects = vi.hoisted(() => [] as string[]);
vi.mock("react-router-dom", async (original) => ({
  ...await original<typeof import("react-router-dom")>(),
  Navigate: ({ to }: { to: string }) => { redirects.push(to); return null; },
}));

describe("an unknown owner address", () => {
  beforeEach(() => { redirects.length = 0; });

  it.each(["url-requests", "overview/extra", "a/b/c/d"])("goes to Home from %s", (rest) => {
    renderToStaticMarkup(<MemoryRouter initialEntries={[`/owner/businesses/biz%201/pages/page-1/${rest}`]}><OwnerApplication /></MemoryRouter>);
    // A full address: a relative one is resolved under the unknown one and never leaves it.
    expect(redirects).toEqual(["/owner/businesses/biz%201/pages/page-1/overview"]);
  });
});
