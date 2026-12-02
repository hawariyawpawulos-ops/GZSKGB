const WORKING_DAYS = Object.freeze({
  annual: 300,
  half_year: 150,
  quarter_year: 75,
});

function roundMoney(value) {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

function validateTaxBrackets(brackets) {
  if (!Array.isArray(brackets) || brackets.length === 0) {
    throw new TypeError("Add at least one approved tax bracket.");
  }

  const normalized = brackets.map((bracket, index) => {
    const minimumIncome = Number(bracket.minimumIncome);
    const maximumIncome =
      bracket.maximumIncome === null || bracket.maximumIncome === ""
        ? null
        : Number(bracket.maximumIncome);
    const ratePercent = Number(bracket.ratePercent);
    if (
      !Number.isFinite(minimumIncome) ||
      minimumIncome < 0 ||
      (maximumIncome !== null &&
        (!Number.isFinite(maximumIncome) || maximumIncome <= minimumIncome)) ||
      !Number.isFinite(ratePercent) ||
      ratePercent < 0 ||
      ratePercent > 100
    ) {
      throw new TypeError(`Tax bracket ${index + 1} has invalid limits or rate.`);
    }

    return { minimumIncome, maximumIncome, ratePercent };
  });

  if (normalized[0].minimumIncome !== 0) {
    throw new TypeError("The first tax bracket must start at zero income.");
  }
  for (let index = 0; index < normalized.length - 1; index += 1) {
    if (
      normalized[index].maximumIncome === null ||
      normalized[index].maximumIncome !== normalized[index + 1].minimumIncome
    ) {
      throw new TypeError("Tax brackets must be ordered without gaps or overlaps.");
    }
  }
  if (normalized.at(-1).maximumIncome !== null) {
    throw new TypeError("The final tax bracket must have no maximum limit.");
  }
  return normalized;
}

function calculateProgressiveTax(income, brackets) {
  const taxableIncome = Number(income);
  if (!Number.isFinite(taxableIncome) || taxableIncome < 0) {
    throw new TypeError("Taxable income must be a non-negative number.");
  }

  const normalized = validateTaxBrackets(brackets);
  const tax = normalized.reduce((total, bracket) => {
    const top =
      bracket.maximumIncome === null
        ? taxableIncome
        : Math.min(taxableIncome, bracket.maximumIncome);
    const incomeInBand = Math.max(0, top - bracket.minimumIncome);
    return total + (incomeInBand * bracket.ratePercent) / 100;
  }, 0);

  return roundMoney(tax);
}

function calculateTaxAssessment({
  dailyIncome,
  period,
  brackets,
  adjustments = [],
}) {
  const workingDays = WORKING_DAYS[period];
  const daily = Number(dailyIncome);
  if (!workingDays || !Number.isFinite(daily) || daily < 0) {
    throw new TypeError("A valid daily income and assessment period are required.");
  }

  const grossIncome = roundMoney(daily * workingDays);
  const valueFor = (rule, base) => {
    const amount = Number(rule.amount);
    if (!Number.isFinite(amount) || amount < 0) {
      throw new TypeError("An approved adjustment has an invalid amount.");
    }
    return rule.calculation_type === "percentage"
      ? (base * amount) / 100
      : amount;
  };
  const rules = adjustments.filter((rule) => rule.is_active !== false);
  const deductions = roundMoney(
    Math.min(
      grossIncome,
      rules
        .filter((rule) => rule.adjustment_type === "deduction")
        .reduce((sum, rule) => sum + valueFor(rule, grossIncome), 0),
    ),
  );
  const taxableIncome = roundMoney(Math.max(0, grossIncome - deductions));
  const assessedTax = calculateProgressiveTax(taxableIncome, brackets);
  const exemptions = roundMoney(
    Math.min(
      assessedTax,
      rules
        .filter((rule) => rule.adjustment_type === "exemption")
        .reduce((sum, rule) => sum + valueFor(rule, assessedTax), 0),
    ),
  );
  const taxAfterExemptions = Math.max(0, assessedTax - exemptions);
  const penalties = roundMoney(
    rules
      .filter((rule) => rule.adjustment_type === "penalty")
      .reduce((sum, rule) => sum + valueFor(rule, assessedTax), 0),
  );
  const otherAdjustments = roundMoney(
    rules
      .filter((rule) => rule.adjustment_type === "other")
      .reduce((sum, rule) => sum + valueFor(rule, assessedTax), 0),
  );
  const totalTaxPayable = roundMoney(
    Math.max(0, taxAfterExemptions + penalties + otherAdjustments),
  );

  return {
    period,
    workingDays,
    dailyIncome: roundMoney(daily),
    grossIncome,
    taxableIncome,
    assessedTax,
    deductions,
    exemptions,
    penalties,
    otherAdjustments,
    totalTaxPayable,
  };
}

module.exports = {
  WORKING_DAYS,
  calculateProgressiveTax,
  calculateTaxAssessment,
  validateTaxBrackets,
};
