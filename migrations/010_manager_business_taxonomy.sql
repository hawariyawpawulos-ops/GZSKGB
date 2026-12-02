INSERT INTO tax_categories (name, sort_order)
SELECT 'Service', COALESCE(MAX(sort_order), 0) + 1
FROM tax_categories
HAVING NOT EXISTS (
  SELECT 1 FROM tax_categories WHERE name = 'Service'
);

WITH changed AS (
  UPDATE tax_categories
  SET is_active = TRUE
  WHERE name IN ('Trade', 'Food and Beverage', 'Manufacturing', 'Service')
    AND NOT is_active
  RETURNING id, name
)
INSERT INTO configuration_audit_history (
  entity_type, entity_id, action, previous_value, new_value, reason
)
SELECT
  'tax_category',
  id,
  'activated_by_taxonomy_migration',
  jsonb_build_object('name', name, 'is_active', FALSE),
  jsonb_build_object('name', name, 'is_active', TRUE),
  'Activated the requested business-type groups; existing records are retained.'
FROM changed;

WITH defaults(name, legacy_name, sort_order) AS (
  VALUES
    ('High', 'HIGHER AREA', 1),
    ('Medium', 'MEDIUM AREA', 2),
    ('Low', 'LOW AREA', 3)
)
INSERT INTO configuration_audit_history (
  entity_type, entity_id, action, previous_value, new_value, reason
)
SELECT
  'business_condition',
  condition.id,
  'renamed_by_taxonomy_migration',
  jsonb_build_object('name', condition.name, 'is_active', condition.is_active),
  jsonb_build_object('name', defaults.name, 'is_active', condition.is_active),
  'Standardized business condition labels to High, Medium, and Low; existing relationships are retained.'
FROM business_conditions condition
JOIN defaults ON condition.name = defaults.legacy_name
WHERE NOT EXISTS (
  SELECT 1
  FROM business_conditions existing
  WHERE existing.name = defaults.name
    AND existing.id <> condition.id
);

WITH defaults(name, legacy_name, sort_order) AS (
  VALUES
    ('High', 'HIGHER AREA', 1),
    ('Medium', 'MEDIUM AREA', 2),
    ('Low', 'LOW AREA', 3)
)
UPDATE business_conditions condition
SET name = defaults.name
FROM defaults
WHERE condition.name = defaults.legacy_name
  AND NOT EXISTS (
    SELECT 1
    FROM business_conditions existing
    WHERE existing.name = defaults.name
      AND existing.id <> condition.id
  );

WITH defaults(name, legacy_name, sort_order) AS (
  VALUES
    ('High', 'HIGHER AREA', 1),
    ('Medium', 'MEDIUM AREA', 2),
    ('Low', 'LOW AREA', 3)
),
deactivated AS (
  UPDATE business_conditions condition
  SET is_active = FALSE
  FROM defaults
  WHERE condition.name = defaults.legacy_name
    AND condition.is_active
    AND EXISTS (
      SELECT 1
      FROM business_conditions current
      WHERE current.name = defaults.name
        AND current.id <> condition.id
    )
  RETURNING condition.id, condition.name
)
INSERT INTO configuration_audit_history (
  entity_type, entity_id, action, previous_value, new_value, reason
)
SELECT
  'business_condition',
  id,
  'deactivated_by_taxonomy_migration',
  jsonb_build_object('name', name, 'is_active', TRUE),
  jsonb_build_object('name', name, 'is_active', FALSE),
  'Replaced a legacy condition label with the requested standard label; existing relationships are retained.'
FROM deactivated;

WITH defaults(name, legacy_name, sort_order) AS (
  VALUES
    ('High', 'HIGHER AREA', 1),
    ('Medium', 'MEDIUM AREA', 2),
    ('Low', 'LOW AREA', 3)
),
missing AS (
  SELECT defaults.name, defaults.sort_order
  FROM defaults
  WHERE NOT EXISTS (
    SELECT 1 FROM business_conditions condition WHERE condition.name = defaults.name
  )
),
inserted AS (
  INSERT INTO business_conditions (name, sort_order)
  SELECT
    missing.name,
    (SELECT COALESCE(MAX(sort_order), 0) FROM business_conditions)
      + ROW_NUMBER() OVER (ORDER BY missing.sort_order)
  FROM missing
  RETURNING id, name, is_active
)
INSERT INTO configuration_audit_history (
  entity_type, entity_id, action, previous_value, new_value, reason
)
SELECT
  'business_condition',
  id,
  'created_by_taxonomy_migration',
  NULL,
  jsonb_build_object('name', name, 'is_active', is_active),
  'Added a requested business condition.'
FROM inserted;

WITH defaults(name) AS (
  VALUES
    ('Main Market'),
    ('Main Roadside'),
    ('Inner Market'),
    ('City Center'),
    ('Residential Area'),
    ('Peripheral Area')
),
inserted AS (
  INSERT INTO business_areas (kebele_id, name)
  SELECT kebele.id, defaults.name
  FROM tax_kebeles kebele
  CROSS JOIN defaults
  ON CONFLICT (kebele_id, name) DO NOTHING
  RETURNING id, kebele_id, name, is_active
)
INSERT INTO configuration_audit_history (
  entity_type, entity_id, action, previous_value, new_value, reason
)
SELECT
  'business_area',
  id,
  'created_by_taxonomy_migration',
  NULL,
  jsonb_build_object('kebele_id', kebele_id, 'name', name, 'is_active', is_active),
  'Added a requested business area under each kebele.'
FROM inserted;

WITH defaults(category_name, name) AS (
  VALUES
    ('Trade', 'Grocery Shop'),
    ('Trade', 'Clothing Shop'),
    ('Trade', 'Shoe Shop'),
    ('Trade', 'Electronics Shop'),
    ('Trade', 'Building Materials Shop'),
    ('Trade', 'Hardware Shop'),
    ('Trade', 'Wholesale Shop'),
    ('Trade', 'Retail Shop'),
    ('Trade', 'Cosmetics Shop'),
    ('Trade', 'Stationery Shop'),
    ('Food and Beverage', 'Restaurant'),
    ('Food and Beverage', 'Café'),
    ('Food and Beverage', 'Bar'),
    ('Food and Beverage', 'Hotel'),
    ('Food and Beverage', 'Bakery'),
    ('Service', 'Barber Shop'),
    ('Service', 'Beauty Salon'),
    ('Service', 'Tailoring Shop'),
    ('Service', 'Garage'),
    ('Service', 'Car Wash'),
    ('Service', 'Internet Café'),
    ('Service', 'Pharmacy'),
    ('Service', 'Clinic'),
    ('Service', 'Printing Service'),
    ('Service', 'Transport Service'),
    ('Manufacturing', 'Furniture Production'),
    ('Manufacturing', 'Metal Workshop'),
    ('Manufacturing', 'Food Processing'),
    ('Manufacturing', 'Garment Production')
),
inserted AS (
  INSERT INTO business_types (tax_category_id, name)
  SELECT category.id, defaults.name
  FROM defaults
  JOIN tax_categories category
    ON category.name = defaults.category_name
   AND category.is_active
  ON CONFLICT (tax_category_id, name) DO NOTHING
  RETURNING id, tax_category_id, name, is_active
)
INSERT INTO configuration_audit_history (
  entity_type, entity_id, action, previous_value, new_value, reason
)
SELECT
  'business_type',
  inserted.id,
  'created_by_taxonomy_migration',
  NULL,
  jsonb_build_object(
    'tax_category_id', inserted.tax_category_id,
    'name', inserted.name,
    'is_active', inserted.is_active
  ),
  'Added a requested business type to the matching business-type group.'
FROM inserted;
