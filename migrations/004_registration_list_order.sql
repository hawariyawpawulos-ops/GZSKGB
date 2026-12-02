ALTER TABLE tax_kebeles
  ADD COLUMN IF NOT EXISTS sort_order INTEGER;

UPDATE tax_kebeles
SET sort_order = CASE name
  WHEN 'BOLA SAWLA' THEN 1
  WHEN 'ZIRKO' THEN 2
  WHEN 'KERA' THEN 3
  WHEN 'MEGENAGNA' THEN 4
  WHEN 'YOCHA' THEN 5
  ELSE 1000 + id::integer
END
WHERE sort_order IS NULL;

CREATE UNIQUE INDEX IF NOT EXISTS tax_kebeles_sort_order_idx
  ON tax_kebeles (sort_order);

ALTER TABLE tax_kebeles
  ALTER COLUMN sort_order SET NOT NULL;

ALTER TABLE tax_categories
  ADD COLUMN IF NOT EXISTS sort_order INTEGER;

UPDATE tax_categories
SET sort_order = CASE name
  WHEN 'Shopping' THEN 1
  WHEN 'Grocery' THEN 2
  WHEN 'Restaurant' THEN 3
  WHEN 'Hotel' THEN 4
  WHEN 'Café' THEN 5
  WHEN 'Clothing' THEN 6
  WHEN 'Electronics' THEN 7
  WHEN 'Pharmacy' THEN 8
  WHEN 'Construction Materials' THEN 9
  WHEN 'Beauty and Cosmetics' THEN 10
  WHEN 'Transport' THEN 11
  WHEN 'Barber Shop' THEN 12
  WHEN 'Bakery' THEN 13
  WHEN 'Butcher Shop' THEN 14
  WHEN 'Stationery' THEN 15
  WHEN 'Furniture' THEN 16
  WHEN 'Hardware' THEN 17
  WHEN 'Mobile Accessories' THEN 18
  WHEN 'Wholesale Trade' THEN 19
  WHEN 'Other Services' THEN 20
  ELSE 1000 + id::integer
END
WHERE sort_order IS NULL;

CREATE UNIQUE INDEX IF NOT EXISTS tax_categories_sort_order_idx
  ON tax_categories (sort_order);

ALTER TABLE tax_categories
  ALTER COLUMN sort_order SET NOT NULL;
