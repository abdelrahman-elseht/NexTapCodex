// Bundles cashier-gift-harness.tsx for a browser, with the order and the preview the tests use.
import path from "node:path";
import { build } from "esbuild";
import type { PagerOrder } from "@/apps/owner/screens/pager-order";

export const ID = "00000000-0000-4000-8000-000000000001";
export const PREVIEW = { usable: true, gift: { en: "Free coffee", ar: "قهوة مجانية" }, totalMinor: 20000, withGiftMinor: 17000, offMinor: 3000, currency: "EGP" };

export const giftOrder = (): PagerOrder => ({ id: ID, table: "4", name: "Mona", items: [{ n: "Latte", q: 2, p: 20000 }], note: "", truncated: 0, receivedAt: Date.now() - 60_000,
  card: { stamps: 0, needed: 8, ready: 1, taken: 0 },
  prices: { subtotal: 20000, service: 0, tax: 0, delivery: 0, total: 20000, currency: "EGP" } });

export async function buildGiftHarness(): Promise<string> {
  const bundle = await build({ entryPoints: [path.resolve("tests/ui/owner/cashier-gift-harness.tsx")], bundle: true, write: false, format: "iife", jsx: "automatic",
    outdir: "out", loader: { ".css": "empty" }, alias: { "@": path.resolve(process.cwd()) },
    define: { "import.meta.env.DEV": "false", "import.meta.env.PROD": "false", "import.meta.env": "{}", "process.env.NODE_ENV": '"production"' } });
  return bundle.outputFiles.find((file) => file.path.endsWith(".js"))!.text;
}
