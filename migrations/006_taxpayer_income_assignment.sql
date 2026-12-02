ALTER TABLE taxpayers
  ADD COLUMN IF NOT EXISTS daily_income_law_reference VARCHAR(255),
  ADD COLUMN IF NOT EXISTS daily_income_assigned_by BIGINT
    REFERENCES admin_accounts(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS daily_income_assigned_at TIMESTAMPTZ;
