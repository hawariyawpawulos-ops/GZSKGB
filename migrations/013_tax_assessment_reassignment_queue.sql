CREATE TABLE IF NOT EXISTS taxpayer_income_reassignment_requests (
  id BIGSERIAL PRIMARY KEY,
  taxpayer_id BIGINT NOT NULL REFERENCES taxpayers(id) ON DELETE CASCADE,
  requested_by BIGINT NOT NULL REFERENCES admin_accounts(id),
  previous_daily_income NUMERIC(14,2),
  previous_classification JSONB NOT NULL,
  new_classification JSONB NOT NULL,
  status VARCHAR(16) NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'completed', 'superseded')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  completed_by BIGINT REFERENCES admin_accounts(id),
  completed_at TIMESTAMPTZ,
  completed_assessment_id BIGINT REFERENCES tax_assessments(id)
);

CREATE UNIQUE INDEX IF NOT EXISTS one_pending_income_reassignment_per_taxpayer
  ON taxpayer_income_reassignment_requests (taxpayer_id)
  WHERE status = 'pending';

CREATE INDEX IF NOT EXISTS taxpayer_income_reassignment_queue_idx
  ON taxpayer_income_reassignment_requests (status, created_at);
