CREATE TABLE IF NOT EXISTS tax_kebeles (
  id BIGSERIAL PRIMARY KEY,
  name VARCHAR(100) NOT NULL UNIQUE,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_by BIGINT REFERENCES admin_accounts(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO tax_kebeles (name)
VALUES ('Zerko'), ('Bola Sawla'), ('Kera'), ('Megenagn'), ('Yocha')
ON CONFLICT (name) DO NOTHING;

CREATE TABLE IF NOT EXISTS business_areas (
  id BIGSERIAL PRIMARY KEY,
  kebele_id BIGINT NOT NULL REFERENCES tax_kebeles(id),
  name VARCHAR(120) NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_by BIGINT REFERENCES admin_accounts(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (kebele_id, name)
);

CREATE TABLE IF NOT EXISTS business_conditions (
  id BIGSERIAL PRIMARY KEY,
  name VARCHAR(20) NOT NULL UNIQUE,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  sort_order SMALLINT NOT NULL UNIQUE
);

INSERT INTO business_conditions (name, sort_order)
VALUES ('High', 1), ('Medium', 2), ('Low', 3)
ON CONFLICT (name) DO NOTHING;

CREATE TABLE IF NOT EXISTS tax_categories (
  id BIGSERIAL PRIMARY KEY,
  name VARCHAR(100) NOT NULL UNIQUE,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_by BIGINT REFERENCES admin_accounts(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO tax_categories (name)
VALUES
  ('Trade'),
  ('Food and Beverage'),
  ('Services'),
  ('Manufacturing'),
  ('Other')
ON CONFLICT (name) DO NOTHING;

INSERT INTO tax_categories (name)
SELECT DISTINCT BTRIM(tax_category)
FROM taxpayers
WHERE NULLIF(BTRIM(tax_category), '') IS NOT NULL
ON CONFLICT (name) DO NOTHING;

CREATE TABLE IF NOT EXISTS business_types (
  id BIGSERIAL PRIMARY KEY,
  tax_category_id BIGINT NOT NULL REFERENCES tax_categories(id),
  name VARCHAR(120) NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_by BIGINT REFERENCES admin_accounts(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (tax_category_id, name)
);

CREATE TABLE IF NOT EXISTS daily_income_assessment_standards (
  id BIGSERIAL PRIMARY KEY,
  kebele_id BIGINT NOT NULL REFERENCES tax_kebeles(id),
  business_area_id BIGINT NOT NULL REFERENCES business_areas(id),
  business_condition_id BIGINT NOT NULL REFERENCES business_conditions(id),
  tax_category_id BIGINT NOT NULL REFERENCES tax_categories(id),
  business_type_id BIGINT NOT NULL REFERENCES business_types(id),
  daily_income NUMERIC(14,2) NOT NULL CHECK (daily_income >= 0),
  effective_from DATE NOT NULL,
  effective_to DATE,
  approval_status VARCHAR(20) NOT NULL DEFAULT 'pending'
    CHECK (approval_status IN ('pending', 'approved', 'rejected')),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  version INTEGER NOT NULL DEFAULT 1 CHECK (version > 0),
  rule_reference VARCHAR(255) NOT NULL,
  change_reason TEXT NOT NULL,
  created_by BIGINT NOT NULL REFERENCES admin_accounts(id),
  approved_by BIGINT REFERENCES admin_accounts(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  approved_at TIMESTAMPTZ,
  CHECK (effective_to IS NULL OR effective_to >= effective_from),
  UNIQUE (
    kebele_id, business_area_id, business_condition_id,
    tax_category_id, business_type_id, effective_from, version
  )
);

CREATE INDEX IF NOT EXISTS daily_income_rules_lookup_idx
ON daily_income_assessment_standards (
  kebele_id, business_area_id, business_condition_id, tax_category_id,
  business_type_id, approval_status, is_active, effective_from, effective_to
);

CREATE TABLE IF NOT EXISTS tax_bracket_sets (
  id BIGSERIAL PRIMARY KEY,
  tax_category_id BIGINT NOT NULL REFERENCES tax_categories(id),
  effective_from DATE NOT NULL,
  effective_to DATE,
  approval_status VARCHAR(20) NOT NULL DEFAULT 'pending'
    CHECK (approval_status IN ('pending', 'approved', 'rejected')),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  version INTEGER NOT NULL DEFAULT 1 CHECK (version > 0),
  rule_reference VARCHAR(255) NOT NULL,
  change_reason TEXT NOT NULL,
  created_by BIGINT NOT NULL REFERENCES admin_accounts(id),
  approved_by BIGINT REFERENCES admin_accounts(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  approved_at TIMESTAMPTZ,
  CHECK (effective_to IS NULL OR effective_to >= effective_from),
  UNIQUE (tax_category_id, effective_from, version)
);

CREATE TABLE IF NOT EXISTS tax_brackets (
  id BIGSERIAL PRIMARY KEY,
  tax_bracket_set_id BIGINT NOT NULL
    REFERENCES tax_bracket_sets(id) ON DELETE CASCADE,
  sort_order INTEGER NOT NULL CHECK (sort_order > 0),
  minimum_income NUMERIC(14,2) NOT NULL CHECK (minimum_income >= 0),
  maximum_income NUMERIC(14,2),
  rate_percent NUMERIC(7,4) NOT NULL CHECK (rate_percent >= 0 AND rate_percent <= 100),
  CHECK (maximum_income IS NULL OR maximum_income > minimum_income),
  UNIQUE (tax_bracket_set_id, sort_order)
);

CREATE TABLE IF NOT EXISTS tax_adjustment_rules (
  id BIGSERIAL PRIMARY KEY,
  tax_category_id BIGINT REFERENCES tax_categories(id),
  name VARCHAR(120) NOT NULL,
  adjustment_type VARCHAR(20) NOT NULL
    CHECK (adjustment_type IN ('deduction', 'exemption', 'penalty', 'other')),
  calculation_type VARCHAR(20) NOT NULL
    CHECK (calculation_type IN ('fixed', 'percentage')),
  amount NUMERIC(14,4) NOT NULL CHECK (amount >= 0),
  effective_from DATE NOT NULL,
  effective_to DATE,
  approval_status VARCHAR(20) NOT NULL DEFAULT 'pending'
    CHECK (approval_status IN ('pending', 'approved', 'rejected')),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  legal_reference VARCHAR(255) NOT NULL,
  change_reason TEXT NOT NULL,
  created_by BIGINT NOT NULL REFERENCES admin_accounts(id),
  approved_by BIGINT REFERENCES admin_accounts(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  approved_at TIMESTAMPTZ,
  CHECK (effective_to IS NULL OR effective_to >= effective_from)
);

CREATE TABLE IF NOT EXISTS configuration_approvals (
  id BIGSERIAL PRIMARY KEY,
  entity_type VARCHAR(40) NOT NULL,
  entity_id BIGINT NOT NULL,
  version INTEGER NOT NULL,
  decision VARCHAR(20) NOT NULL CHECK (decision IN ('approved', 'rejected')),
  comments TEXT NOT NULL,
  approved_by BIGINT NOT NULL REFERENCES admin_accounts(id),
  approved_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS configuration_audit_history (
  id BIGSERIAL PRIMARY KEY,
  staff_user_id BIGINT REFERENCES admin_accounts(id) ON DELETE SET NULL,
  entity_type VARCHAR(40) NOT NULL,
  entity_id BIGINT,
  action VARCHAR(40) NOT NULL,
  previous_value JSONB,
  new_value JSONB,
  reason TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS configuration_audit_history_created_idx
ON configuration_audit_history (created_at DESC);

CREATE TABLE IF NOT EXISTS tax_assessments (
  id BIGSERIAL PRIMARY KEY,
  taxpayer_id BIGINT NOT NULL REFERENCES taxpayers(id) ON DELETE RESTRICT,
  assessment_standard_id BIGINT
    REFERENCES daily_income_assessment_standards(id) ON DELETE SET NULL,
  assessment_standard_version INTEGER,
  tax_category_id BIGINT REFERENCES tax_categories(id) ON DELETE SET NULL,
  tax_bracket_set_id BIGINT REFERENCES tax_bracket_sets(id) ON DELETE SET NULL,
  tax_bracket_version INTEGER,
  assessment_period VARCHAR(20) NOT NULL
    CHECK (assessment_period IN ('annual', 'half_year', 'quarter_year')),
  working_days SMALLINT NOT NULL CHECK (working_days IN (300, 150, 75)),
  daily_income NUMERIC(14,2) NOT NULL CHECK (daily_income >= 0),
  gross_income NUMERIC(14,2) NOT NULL CHECK (gross_income >= 0),
  taxable_income NUMERIC(14,2) CHECK (taxable_income >= 0),
  assessed_tax NUMERIC(14,2) CHECK (assessed_tax >= 0),
  deductions NUMERIC(14,2) CHECK (deductions >= 0),
  exemptions NUMERIC(14,2) CHECK (exemptions >= 0),
  penalties NUMERIC(14,2) CHECK (penalties >= 0),
  other_adjustments NUMERIC(14,2) CHECK (other_adjustments >= 0),
  total_tax_payable NUMERIC(14,2) CHECK (total_tax_payable >= 0),
  assessment_status VARCHAR(30) NOT NULL
    CHECK (assessment_status IN ('assessed', 'awaiting_tax_rules')),
  assessment_effective_date DATE NOT NULL,
  calculation_snapshot JSONB NOT NULL,
  created_by BIGINT NOT NULL REFERENCES admin_accounts(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS tax_assessments_taxpayer_history_idx
ON tax_assessments (taxpayer_id, created_at DESC);

ALTER TABLE taxpayers
  ADD COLUMN IF NOT EXISTS kebele_id BIGINT REFERENCES tax_kebeles(id),
  ADD COLUMN IF NOT EXISTS business_area_id BIGINT REFERENCES business_areas(id),
  ADD COLUMN IF NOT EXISTS business_condition_id BIGINT REFERENCES business_conditions(id),
  ADD COLUMN IF NOT EXISTS tax_category_id BIGINT REFERENCES tax_categories(id),
  ADD COLUMN IF NOT EXISTS business_type_id BIGINT REFERENCES business_types(id),
  ADD COLUMN IF NOT EXISTS assessment_standard_id BIGINT
    REFERENCES daily_income_assessment_standards(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS assessment_rule_version INTEGER,
  ADD COLUMN IF NOT EXISTS assessment_effective_date DATE;

UPDATE taxpayers AS taxpayer
SET tax_category_id = category.id
FROM tax_categories AS category
WHERE taxpayer.tax_category_id IS NULL
  AND category.name = taxpayer.tax_category;

ALTER TABLE tax_collections
  ADD COLUMN IF NOT EXISTS assessment_id BIGINT
    REFERENCES tax_assessments(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS tax_collections_assessment_idx
ON tax_collections (assessment_id);

CREATE OR REPLACE FUNCTION prevent_overlapping_approved_income_rules()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW.approval_status = 'approved' AND NEW.is_active THEN
    PERFORM pg_advisory_xact_lock(
      hashtext(
        NEW.kebele_id || ':' || NEW.business_area_id || ':' ||
        NEW.business_condition_id || ':' || NEW.tax_category_id || ':' ||
        NEW.business_type_id
      )::BIGINT
    );
    IF EXISTS (
      SELECT 1
      FROM daily_income_assessment_standards AS current_rule
      WHERE current_rule.id <> COALESCE(NEW.id, 0)
        AND current_rule.kebele_id = NEW.kebele_id
        AND current_rule.business_area_id = NEW.business_area_id
        AND current_rule.business_condition_id = NEW.business_condition_id
        AND current_rule.tax_category_id = NEW.tax_category_id
        AND current_rule.business_type_id = NEW.business_type_id
        AND current_rule.approval_status = 'approved'
        AND current_rule.is_active
        AND current_rule.effective_from <= COALESCE(NEW.effective_to, 'infinity'::DATE)
        AND NEW.effective_from <= COALESCE(current_rule.effective_to, 'infinity'::DATE)
    ) THEN
      RAISE EXCEPTION 'An approved active income rule already overlaps this period.'
        USING ERRCODE = '23P01';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS daily_income_rules_no_overlap
ON daily_income_assessment_standards;
CREATE TRIGGER daily_income_rules_no_overlap
BEFORE INSERT OR UPDATE ON daily_income_assessment_standards
FOR EACH ROW EXECUTE FUNCTION prevent_overlapping_approved_income_rules();

CREATE OR REPLACE FUNCTION prevent_overlapping_approved_tax_bracket_sets()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW.approval_status = 'approved' AND NEW.is_active THEN
    PERFORM pg_advisory_xact_lock(
      hashtext('tax-brackets:' || NEW.tax_category_id)::BIGINT
    );
    IF EXISTS (
      SELECT 1
      FROM tax_bracket_sets AS current_set
      WHERE current_set.id <> COALESCE(NEW.id, 0)
        AND current_set.tax_category_id = NEW.tax_category_id
        AND current_set.approval_status = 'approved'
        AND current_set.is_active
        AND current_set.effective_from <= COALESCE(NEW.effective_to, 'infinity'::DATE)
        AND NEW.effective_from <= COALESCE(current_set.effective_to, 'infinity'::DATE)
    ) THEN
      RAISE EXCEPTION 'An approved active tax bracket set already overlaps this period.'
        USING ERRCODE = '23P01';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS tax_bracket_sets_no_overlap ON tax_bracket_sets;
CREATE TRIGGER tax_bracket_sets_no_overlap
BEFORE INSERT OR UPDATE ON tax_bracket_sets
FOR EACH ROW EXECUTE FUNCTION prevent_overlapping_approved_tax_bracket_sets();

CREATE OR REPLACE FUNCTION keep_tax_assessments_immutable()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'Tax assessments are immutable; create a new assessment instead.'
    USING ERRCODE = '23000';
END;
$$;

DROP TRIGGER IF EXISTS tax_assessments_immutable ON tax_assessments;
CREATE TRIGGER tax_assessments_immutable
BEFORE UPDATE OR DELETE ON tax_assessments
FOR EACH ROW EXECUTE FUNCTION keep_tax_assessments_immutable();
