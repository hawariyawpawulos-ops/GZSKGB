WITH defaults(name, sort_order) AS (
  VALUES
    ('Main Market', 1),
    ('Main Roadside', 2),
    ('Inner Market', 3),
    ('City Center', 4),
    ('Residential Area', 5),
    ('Peripheral Area', 6)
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
  'Added the requested taxpayer-registration business-area choices.'
FROM inserted;

WITH deactivated AS (
  UPDATE business_areas
  SET is_active = FALSE
  WHERE name = 'Inner Area'
    AND is_active
  RETURNING id, kebele_id, name
)
INSERT INTO configuration_audit_history (
  entity_type, entity_id, action, previous_value, new_value, reason
)
SELECT
  'business_area',
  id,
  'deactivated_by_taxonomy_migration',
  jsonb_build_object('kebele_id', kebele_id, 'name', name, 'is_active', TRUE),
  jsonb_build_object('kebele_id', kebele_id, 'name', name, 'is_active', FALSE),
  'Replaced the legacy Inner Area choice with the requested Inner Market and City Center options; existing references are retained.'
FROM deactivated;
