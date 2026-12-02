const test = require("node:test");
const assert = require("node:assert/strict");
const {
  calculateProgressiveTax,
  calculateTaxAssessment,
  validateTaxBrackets,
} = require("../tax-assessment");
const {
  isApprovedTaxLawTitle,
  isOfficialTaxLawReference,
  isTaxRuleDocument,
} = require("../tax-law-sources");
const { hasBusinessClassificationChanged } = require("../taxpayer-registration");

test("progressive tax applies each band only to income in that band", () => {
  const testOnlyBrackets = [
    { minimumIncome: 0, maximumIncome: 1000, ratePercent: 10 },
    { minimumIncome: 1000, maximumIncome: null, ratePercent: 20 },
  ];

  assert.equal(calculateProgressiveTax(1500, testOnlyBrackets), 200);
});

test("assessment periods use the configured working-day convention and separate adjustments", () => {
  const testOnlyBrackets = [
    { minimumIncome: 0, maximumIncome: null, ratePercent: 10 },
  ];
  const assessment = calculateTaxAssessment({
    dailyIncome: 100,
    period: "half_year",
    brackets: testOnlyBrackets,
    adjustments: [
      { adjustment_type: "deduction", calculation_type: "fixed", amount: 500 },
      { adjustment_type: "exemption", calculation_type: "fixed", amount: 200 },
      { adjustment_type: "penalty", calculation_type: "percentage", amount: 10 },
    ],
  });

  assert.equal(assessment.workingDays, 150);
  assert.equal(assessment.grossIncome, 15000);
  assert.equal(assessment.deductions, 500);
  assert.equal(assessment.assessedTax, 1450);
  assert.equal(assessment.exemptions, 200);
  assert.equal(assessment.penalties, 145);
  assert.equal(assessment.totalTaxPayable, 1395);
});

test("tax brackets reject gaps, overlaps, and a capped final band", () => {
  assert.throws(
    () => validateTaxBrackets([
      { minimumIncome: 0, maximumIncome: 100, ratePercent: 5 },
      { minimumIncome: 101, maximumIncome: null, ratePercent: 10 },
    ]),
    /without gaps or overlaps/,
  );
  assert.throws(
    () => validateTaxBrackets([
      { minimumIncome: 0, maximumIncome: 100, ratePercent: 5 },
      { minimumIncome: 99, maximumIncome: null, ratePercent: 10 },
    ]),
    /without gaps or overlaps/,
  );
  assert.throws(
    () => validateTaxBrackets([
      { minimumIncome: 0, maximumIncome: 100, ratePercent: 5 },
    ]),
    /final tax bracket must have no maximum/,
  );
});

test("only the approved tax-law titles can be used as assignment sources", () => {
  assert.equal(
    isApprovedTaxLawTitle("Income Tax Proclamation No. 979/2016"),
    true,
  );
  assert.equal(
    isApprovedTaxLawTitle("Income Tax Proclamation No. 979/2016 (amended)"),
    false,
  );
  assert.equal(isApprovedTaxLawTitle("Unlisted tax circular"), false);
});

test("daily-income assignments require one title from each legal category", () => {
  assert.equal(isTaxRuleDocument("Daily Income Assessment Guidelines"), true);
  assert.equal(
    isTaxRuleDocument("Daily Income Assessment Guideline"),
    false,
  );
  assert.equal(isOfficialTaxLawReference("FDRE Constitution (1995)."), true);
  assert.equal(isOfficialTaxLawReference("Another legal reference"), false);
});

test("registration corrections only reassess when a classification value changes", () => {
  const current = {
    kebele_id: "1",
    business_area_id: "2",
    business_condition_id: "3",
    tax_category_id: "4",
    business_type_id: "5",
  };
  const sameClassification = {
    kebeleId: "1",
    businessAreaId: "2",
    businessConditionId: "3",
    taxCategoryId: "4",
    businessTypeId: "5",
  };
  assert.equal(hasBusinessClassificationChanged(current, sameClassification), false);
  assert.equal(
    hasBusinessClassificationChanged(current, {
      ...sameClassification,
      businessTypeId: "6",
    }),
    true,
  );
  assert.equal(
    hasBusinessClassificationChanged(
      { ...current, business_area_id: null },
      { ...sameClassification, businessAreaId: "" },
    ),
    false,
  );
});
