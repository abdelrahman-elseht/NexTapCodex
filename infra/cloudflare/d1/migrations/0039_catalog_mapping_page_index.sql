-- Loading a page's catalog reads every product-to-category link of that page in order.
-- Without this index D1 scans the whole link table for every page and sorts the result.
CREATE INDEX catalog_product_categories_page_idx ON catalog_product_categories(page_id, position);
