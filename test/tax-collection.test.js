const test = require("node:test");
const assert = require("node:assert/strict");
const {
  ANNUAL_TAX_RATE_BANDS,
  assessmentMatchesCollectionCycle,
  calculateAnnualizedTaxAssessment,
  calculateLatePenalty,
  getCollectionStatus,
  validateCollectionConfiguration,
} = require("../tax-collection");

test("annualized tax selects a flat rate using daily income times 300 days", () => {
  const annual = calculateAnnualizedTaxAssessment({
    dailyIncome: 100,
    period: "annual",
  });
  const halfYear = calculateAnnualizedTaxAssessment({
    dailyIncome: 100,
    period: "half_year",
  });
  const quarterYear = calculateAnnualizedTaxAssessment({
    dailyIncome: 100,
    period: "quarter_year",
  });

  assert.equal(annual.annualIncome, 30000);
  assert.equal(annual.taxRatePercent, 2);
  assert.equal(annual.annualTax, 600);
  assert.equal(annual.totalTaxPayable, 600);
  assert.equal(halfYear.totalTaxPayable, 300);
  assert.equal(quarterYear.totalTaxPayable, 150);
  assert.throws(
    () =>
      calculateAnnualizedTaxAssessment({
        dailyIncome: 3333333333.34,
        period: "annual",
      }),
    /Daily income must be from 0 to/,
  );
});

test("flat-rate bands include exact limits and progress to the next annual income rate", () => {
  const expectedRates = [1, 2, 3, 5, 7, 9];
  const incomes = [10000, 100000, 500000, 1000000, 2000000, 2000001];

  assert.deepEqual(
    incomes.map((annualIncome) =>
      calculateAnnualizedTaxAssessment({
        dailyIncome: annualIncome / 300,
        period: "annual",
      }).taxRatePercent,
    ),
    expectedRates,
  );
  assert.equal(ANNUAL_TAX_RATE_BANDS.at(-1).maximumAnnualIncome, null);
});

test("collection configuration validates dates, period, grace days and penalty limits", () => {
  const config = validateCollectionConfiguration({
    period: "quarter_year",
    startDate: "2026-01-01",
    endDate: "2026-03-31",
    graceDays: "5",
    dailyPenaltyRatePercent: "0.5",
    penaltyCapAmount: "1000",
  });

  assert.equal(config.period, "quarter_year");
  assert.equal(config.graceDays, 5);
  assert.equal(config.dailyPenaltyRatePercent, 0.5);
  assert.equal(config.penaltyCapAmount, 1000);
  assert.throws(
    () => validateCollectionConfiguration({ ...config, endDate: "2025-12-31" }),
    /on or after the start date/,
  );
  assert.throws(
    () => validateCollectionConfiguration({ ...config, startDate: "2026-02-30" }),
    /valid calendar date/,
  );
  assert.throws(
    () =>
      validateCollectionConfiguration({
        ...config,
        dailyPenaltyRatePercent: "",
      }),
    /Daily penalty rate is required/,
  );
});

test("collection assessments are reused only when income and cycle terms match", () => {
  const configuration = validateCollectionConfiguration({
    period: "annual",
    startDate: "2026-01-01",
    endDate: "2026-12-31",
    graceDays: 5,
    dailyPenaltyRatePercent: 0.5,
    penaltyCapAmount: 1000,
  });
  const assessment = {
    assessment_period: "annual",
    daily_income: "100.00",
    calculation_snapshot: {
      calculationMethod: "annualized_flat_rate",
      collectionTerms: {
        startDate: configuration.startDate,
        endDate: configuration.endDate,
        graceDays: configuration.graceDays,
        dailyPenaltyRatePercent: configuration.dailyPenaltyRatePercent,
        penaltyCapAmount: configuration.penaltyCapAmount,
      },
    },
  };

  assert.equal(assessmentMatchesCollectionCycle(assessment, 100, configuration), true);
  assert.equal(assessmentMatchesCollectionCycle(assessment, 101, configuration), false);
  assert.equal(
    assessmentMatchesCollectionCycle(assessment, 100, {
      ...configuration,
      endDate: "2027-01-01",
    }),
    false,
  );
  assert.equal(assessmentMatchesCollectionCycle(null, 100, configuration), false);
});

test("late penalties start after grace days, increase daily, and stop at the ETB cap", () => {
  const common = {
    unpaidPrincipal: 10000,
    endDate: "2026-03-31",
    graceDays: 5,
    dailyPenaltyRatePercent: 0.5,
    penaltyCapAmount: 1000,
  };

  assert.deepEqual(
    calculateLatePenalty({ ...common, today: "2026-04-05" }),
    { lateDays: 0, amount: 0, penaltyStartDate: "2026-04-06" },
  );
  assert.equal(
    calculateLatePenalty({ ...common, today: "2026-04-07" }).amount,
    100,
  );
  assert.equal(
    calculateLatePenalty({ ...common, today: "2027-01-01" }).amount,
    1000,
  );
});

test("collection status schedules start dates and keeps overdue balances payable", () => {
  const config = {
    enabled: true,
    startDate: "2026-01-01",
    endDate: "2026-03-31",
  };

  assert.equal(getCollectionStatus({ ...config, today: "2025-12-31" }), "scheduled");
  assert.equal(getCollectionStatus({ ...config, today: "2026-02-01" }), "open");
  assert.equal(getCollectionStatus({ ...config, today: "2026-04-01" }), "overdue");
  assert.equal(
    getCollectionStatus({ ...config, enabled: false, today: "2026-02-01" }),
    "disabled",
  );
});
