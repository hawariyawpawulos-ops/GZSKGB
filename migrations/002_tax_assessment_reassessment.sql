ALTER TABLE tax_assessments
  ADD COLUMN IF NOT EXISTS reassesses_assessment_id BIGINT UNIQUE
    REFERENCES tax_assessments(id) ON DELETE RESTRICT;
