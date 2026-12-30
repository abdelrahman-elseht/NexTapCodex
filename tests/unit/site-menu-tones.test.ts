// Covers the menu's category colours (catalog.js): a page never wears the colour of the door at its end, a door never the
// colour of the door beside it, for any number of categories and with empty ones left out of the doors. Runs catalog.js on a
// stand-in page. Excludes what the colours look like (site-overlay.css).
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
