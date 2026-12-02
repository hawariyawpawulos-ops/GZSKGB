ALTER TABLE taxpayers
  ADD COLUMN IF NOT EXISTS daily_income_rule_document VARCHAR(255),
  ADD COLUMN IF NOT EXISTS daily_income_official_reference VARCHAR(255);
