// The markup of one product's page (screens/catalog/product-page.tsx), for tests that only read what it shows.
import { renderToStaticMarkup } from "react-dom/server";
import { ProductPage } from "@/apps/owner/screens/catalog/product-page";
import type { CatalogProduct, Locale } from "@/apps/owner/screens/catalog/catalog-model";

const nothing = () => {};

export const productPageHtml = (product: CatalogProduct, locale: Locale = "en") => renderToStaticMarkup(<ProductPage businessId="b1" pageId="p1" locale={locale}
  pageLanguage={undefined} currency="EGP" product={product} products={[product]} categories={[]} fields={[]} optionGroups={[]} errors={{}} saving={false}
  onChange={nothing} onEdit={nothing} onEditGroup={nothing} boxes={{}} onBoxes={nothing} place={{ at: 0, count: 1 }} onMove={nothing} onDuplicate={nothing}
  onDelete={nothing} onBadNumber={nothing} offer={null} schedule={null} offerPays={null} onOffer={nothing} unseenByGuests={false} offerNote={undefined} />);
