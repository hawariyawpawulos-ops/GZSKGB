ALTER TABLE taxpayers
  ADD COLUMN IF NOT EXISTS daily_income_law_source_id BIGINT
    REFERENCES public_announcements(id) ON DELETE SET NULL;
