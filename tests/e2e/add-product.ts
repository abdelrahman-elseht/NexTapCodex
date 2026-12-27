// The new-product window of the owner's Products screen (screens/catalog/add-product.tsx), as the browser tests use it. The
// product code is filled in for the owner, so there is none to type.
import type { Page } from "@playwright/test";

export const addProductWindow = (page: Page) => page.locator('[data-help="catalog.add-product"]');

/** Opens the window from the list's Add button and types one product. Press "Add and close" (or "Add and next") next. */
export async function typeNewProduct(page: Page, item: { en: string; ar: string; price?: string }) {
  await page.getByTestId("owner-main").getByRole("button", { name: "Add", exact: true }).click();
  const sheet = addProductWindow(page);
  await sheet.getByLabel("English title").fill(item.en);
  await sheet.getByLabel("Arabic title").fill(item.ar);
  if (item.price) await sheet.getByLabel("Price (optional)").fill(item.price);
  return sheet;
}
