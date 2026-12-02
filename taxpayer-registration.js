function hasBusinessClassificationChanged(current, requested) {
  const fields = [
    ["kebele_id", "kebeleId"],
    ["business_area_id", "businessAreaId"],
    ["business_condition_id", "businessConditionId"],
    ["tax_category_id", "taxCategoryId"],
    ["business_type_id", "businessTypeId"],
  ];
  return fields.some(([storedField, requestedField]) =>
    String(current[storedField] || "") !== String(requested[requestedField] || ""));
}

module.exports = { hasBusinessClassificationChanged };
