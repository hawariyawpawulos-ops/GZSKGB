WITH deactivated AS (
  UPDATE business_types
  SET is_active = FALSE
  WHERE name = 'Bakery Production'
    AND is_active
    AND tax_category_id = (
      SELECT id FROM tax_categories WHERE name = 'Manufacturing'
    )
  RETURNING id, tax_category_id, name
)
INSERT INTO configuration_audit_history (
  entity_type, entity_id, action, previous_value, new_value, reason
)
SELECT
  'business_type',
  id,
  'deactivated_by_taxonomy_migration',
  jsonb_build_object(
    'tax_category_id', tax_category_id,
    'name', name,
    'is_active', TRUE
  ),
  jsonb_build_object(
    'tax_category_id', tax_category_id,
    'name', name,
    'is_active', FALSE
  ),
  'Updated the active business-type list to the requested 29 entries; existing references are retained.'
FROM deactivated;
