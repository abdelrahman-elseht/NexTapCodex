// Covers the menu's category colours (catalog.js): a page never wears the colour of the door at its end, a door never the
// colour of the door beside it, for any number of categories and with empty ones left out of the doors, and a page's last
// door goes down to the page's end. Runs catalog.js on a stand-in page and reads that door's rule in site-overlay.css.
// Excludes what they look like, which needs a browser.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { loadMenu } from "./site-menu-load";

const toneIn = (className: string) => /tone-(\w+)/.exec(className)![1]!;

/** Each page's colour, then its doors' colours from the top down. */
function colours(menu: number[][]) {
  const { page } = loadMenu(menu);
  return Array.from({ length: menu.length + 1 }, (_, i) => {
    const section = page(i);
    return { tone: toneIn(section.className), doors: section.kids.filter((kid) => String(kid.className).startsWith("door ")).map((door) => toneIn(door.className)) };
  });
}

const full = (categories: number) => Array.from({ length: categories }, () => [1000]);
function clashes(menu: number[][]) {
  return colours(menu).flatMap(({ tone, doors }, i) => [tone, ...doors].flatMap((colour, n, all) => (n && colour === all[n - 1] ? [`page ${i}: ${all.join(" ")}`] : [])));
}

describe("category colours", () => {
  it("never puts two of the same colour together, for 2 to 12 chips", () => {
    for (let chips = 2; chips <= 12; chips += 1) expect(clashes(full(chips - 1)), `${chips} chips`).toEqual([]);
  });

  it("never does with any categories empty, for up to 8 chips", () => {
    for (let categories = 2; categories <= 7; categories += 1) {
      for (let empty = 0; empty < 2 ** categories - 1; empty += 1) {
        const menu = full(categories).map((list, i) => (empty & (1 << i) ? [] : list));
        expect(clashes(menu), `${categories} categories, empty mask ${empty}`).toEqual([]);
      }
    }
  });

  it("keeps the first four chips' colours and changes only what would clash", () => {
    expect(colours(full(3)).map((page) => page.tone)).toEqual(["cream", "gold", "wine", "light"]);
    // the fifth chip was cream, the same as All, which its page's door leads to
    expect(colours(full(4)).map((page) => page.tone)).toEqual(["cream", "gold", "wine", "light", "gold"]);
    expect(colours(full(4))[4]!.doors).toEqual(["cream"]);
  });
});

// A page with one or two items is shorter than its least height: its own colour showed under its last door (owner, Dec 30).
it("grows each page's last door down to the page's end, its colour going on below", () => {
  const { page } = loadMenu(full(3));
  for (let i = 0; i < 4; i += 1) expect(String(page(i).kids.at(-1)!.className), `page ${i}`).toMatch(/^door /);
  const css = readFileSync("workers/phase1-foundation/public/profile-assets/site/site-overlay.css", "utf8");
  const line = (start: string) => css.split("\n").find((l) => l.startsWith(start));
  expect(line(".section {")).toContain("display: flex; flex-direction: column;");
  const last = line(".section > .door:last-child {");
  expect(last).toContain("flex-grow: 1");
  expect(last).toContain("box-shadow: 0 999px 0 999px var(--tone)");
});
