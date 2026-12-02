const TAX_RULE_DOCUMENTS = Object.freeze([
  "Federal Income Tax Proclamation",
  "Federal Tax Administration Proclamation",
  "Turnover Tax Proclamation",
  "Value Added Tax (VAT) Proclamation",
  "Excise Tax Proclamation",
  "Stamp Duty Proclamation",
  "Federal Income Tax Regulation",
  "Federal Tax Administration Regulation",
  "Value Added Tax Regulation",
  "Income Tax Assessment Directives",
  "Taxpayer Registration Directives",
  "Daily Income Assessment Guidelines",
]);

const OFFICIAL_TAX_LAW_REFERENCES = Object.freeze([
  "FDRE Constitution (1995).",
  "Income Tax Proclamation No. 979/2016.",
  "Tax Administration Proclamation No. 983/2016.",
  "VAT Proclamation No. 1341/2024.",
  "Excise Tax Proclamation No. 1186/2020.",
  "South Ethiopia Regional State Tax Laws.",
]);

const LEGACY_TAX_LAW_TITLES = [
  "Income Tax Proclamation No. 979/2016",
  "Income Tax Amendment No. 1395/2025",
  "Tax Administration Proclamation No. 983/2016",
  "Income Tax Regulation No. 410/2017",
  "Tax Administration Regulation No. 407/2017",
  "Turnover Tax Proclamation No. 308/2002",
  "VAT Proclamation No. 1341/2024",
  "Daily Income Assessment Directive No. 153/2013",
];

const APPROVED_TAX_LAW_TITLES = Object.freeze([
  ...new Set([
    ...TAX_RULE_DOCUMENTS,
    ...OFFICIAL_TAX_LAW_REFERENCES,
    ...LEGACY_TAX_LAW_TITLES,
  ]),
]);

function isApprovedTaxLawTitle(title) {
  return APPROVED_TAX_LAW_TITLES.includes(String(title || "").trim());
}

function isTaxRuleDocument(title) {
  return TAX_RULE_DOCUMENTS.includes(String(title || "").trim());
}

function isOfficialTaxLawReference(title) {
  return OFFICIAL_TAX_LAW_REFERENCES.includes(String(title || "").trim());
}

module.exports = {
  APPROVED_TAX_LAW_TITLES,
  OFFICIAL_TAX_LAW_REFERENCES,
  TAX_RULE_DOCUMENTS,
  isOfficialTaxLawReference,
  isApprovedTaxLawTitle,
  isTaxRuleDocument,
};
