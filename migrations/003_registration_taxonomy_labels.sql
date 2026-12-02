INSERT INTO configuration_audit_history (
  entity_type, entity_id, action, previous_value, new_value, reason
)
SELECT
  'tax_kebele',
  id,
  'renamed_by_taxonomy_migration',
  jsonb_build_object('name', name),
  jsonb_build_object(
    'name',
    CASE LOWER(name)
      WHEN 'bola sawla' THEN 'BOLA SAWLA'
      WHEN 'zerko' THEN 'ZIRKO'
      WHEN 'kera' THEN 'KERA'
      WHEN 'megenagn' THEN 'MEGENAGNA'
      WHEN 'yocha' THEN 'YOCHA'
    END
  ),
  'Standardized registration kebele labels; existing relationships and records are retained.'
FROM tax_kebeles
WHERE LOWER(name) IN ('bola sawla', 'zerko', 'kera', 'megenagn', 'yocha')
  AND name <> CASE LOWER(name)
    WHEN 'bola sawla' THEN 'BOLA SAWLA'
    WHEN 'zerko' THEN 'ZIRKO'
    WHEN 'kera' THEN 'KERA'
    WHEN 'megenagn' THEN 'MEGENAGNA'
    WHEN 'yocha' THEN 'YOCHA'
  END;

UPDATE tax_kebeles
SET name = CASE LOWER(name)
  WHEN 'bola sawla' THEN 'BOLA SAWLA'
  WHEN 'zerko' THEN 'ZIRKO'
  WHEN 'kera' THEN 'KERA'
  WHEN 'megenagn' THEN 'MEGENAGNA'
  WHEN 'yocha' THEN 'YOCHA'
END
WHERE LOWER(name) IN ('bola sawla', 'zerko', 'kera', 'megenagn', 'yocha')
  AND name <> CASE LOWER(name)
    WHEN 'bola sawla' THEN 'BOLA SAWLA'
    WHEN 'zerko' THEN 'ZIRKO'
    WHEN 'kera' THEN 'KERA'
    WHEN 'megenagn' THEN 'MEGENAGNA'
    WHEN 'yocha' THEN 'YOCHA'
  END;

INSERT INTO configuration_audit_history (
  entity_type, entity_id, action, previous_value, new_value, reason
)
SELECT
  'business_condition',
  id,
  'renamed_by_taxonomy_migration',
  jsonb_build_object('name', name),
  jsonb_build_object(
    'name',
    CASE LOWER(name)
      WHEN 'high' THEN 'HIGHER AREA'
      WHEN 'medium' THEN 'MEDIUM AREA'
      WHEN 'low' THEN 'LOW AREA'
    END
  ),
  'Standardized registration business-condition labels; existing relationships and records are retained.'
FROM business_conditions
WHERE LOWER(name) IN ('high', 'medium', 'low')
  AND name <> CASE LOWER(name)
    WHEN 'high' THEN 'HIGHER AREA'
    WHEN 'medium' THEN 'MEDIUM AREA'
    WHEN 'low' THEN 'LOW AREA'
  END;

UPDATE business_conditions
SET name = CASE LOWER(name)
  WHEN 'high' THEN 'HIGHER AREA'
  WHEN 'medium' THEN 'MEDIUM AREA'
  WHEN 'low' THEN 'LOW AREA'
END
WHERE LOWER(name) IN ('high', 'medium', 'low')
  AND name <> CASE LOWER(name)
    WHEN 'high' THEN 'HIGHER AREA'
    WHEN 'medium' THEN 'MEDIUM AREA'
    WHEN 'low' THEN 'LOW AREA'
  END;

WITH inserted_categories AS (
  INSERT INTO tax_categories (name)
  VALUES
    ('Shopping'),
    ('Grocery'),
    ('Restaurant'),
    ('Hotel'),
    ('Café'),
    ('Clothing'),
    ('Electronics'),
    ('Pharmacy'),
    ('Construction Materials'),
    ('Beauty and Cosmetics'),
    ('Transport'),
    ('Barber Shop'),
    ('Bakery'),
    ('Butcher Shop'),
    ('Stationery'),
    ('Furniture'),
    ('Hardware'),
    ('Mobile Accessories'),
    ('Wholesale Trade'),
    ('Other Services')
  ON CONFLICT (name) DO NOTHING
  RETURNING id, name
)
INSERT INTO configuration_audit_history (
  entity_type, entity_id, action, previous_value, new_value, reason
)
SELECT
  'tax_category',
  id,
  'created_by_taxonomy_migration',
  NULL,
  jsonb_build_object('name', name, 'is_active', TRUE),
  'Added the manager-requested registration category.'
FROM inserted_categories;

INSERT INTO configuration_audit_history (
  entity_type, entity_id, action, previous_value, new_value, reason
)
SELECT
  'tax_category',
  id,
  'deactivated_by_taxonomy_migration',
  jsonb_build_object('name', name, 'is_active', is_active),
  jsonb_build_object('name', name, 'is_active', FALSE),
  'Replaced legacy generic registration choices with the manager-requested category list; existing taxpayer and payment records are retained.'
FROM tax_categories
WHERE LOWER(name) IN (
  'business income tax',
  'trade',
  'food and beverage',
  'services',
  'manufacturing',
  'other'
)
  AND is_active;

UPDATE tax_categories
SET is_active = FALSE
WHERE LOWER(name) IN (
  'business income tax',
  'trade',
  'food and beverage',
  'services',
  'manufacturing',
  'other'
)
  AND is_active;
