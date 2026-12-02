const test = require("node:test");
const assert = require("node:assert/strict");
const express = require("express");
const { createManagerTaxConfigRouter } = require("../tax-config-routes");

async function startTaxConfigTestServer(entity, record) {
  const auditEntries = [];
  const client = {
    async query(statement, values = []) {
      const query = statement.replace(/\s+/g, " ").trim();
      if (["BEGIN", "COMMIT", "ROLLBACK"].includes(query)) {
        return { rows: [], rowCount: 0 };
      }
      if (query.startsWith(`SELECT * FROM ${entity} WHERE id = $1 FOR UPDATE`)) {
        return { rows: [{ ...record }], rowCount: 1 };
      }
      if (query.startsWith("SELECT EXISTS (SELECT 1 FROM taxpayers")) {
        return { rows: [{ used: true }], rowCount: 1 };
      }
      if (query.startsWith(`UPDATE ${entity} SET name = $1, is_active = $2`)) {
        record.name = values[0];
        record.is_active = values[1];
        return { rows: [{ ...record }], rowCount: 1 };
      }
      if (query.startsWith("INSERT INTO configuration_audit_history")) {
        auditEntries.push(values);
        return { rows: [], rowCount: 1 };
      }
      throw new Error(`Unexpected test query: ${query}`);
    },
    release() {},
  };
  const app = express();
  app.use(express.json());
  app.use(createManagerTaxConfigRouter({
    pool: { connect: async () => client },
    requireRoles: () => (req, _res, next) => {
      req.admin = { id: 7 };
      next();
    },
    asyncRoute: (handler) => (req, res, next) => {
      Promise.resolve(handler(req, res, next)).catch(next);
    },
    createTaxAssessmentSnapshot: async () => ({}),
  }));
  app.use((error, _req, res, _next) => {
    res.status(error.status || 500).json({ error: error.message });
  });
  const server = app.listen(0, "127.0.0.1");
  await new Promise((resolve) => server.once("listening", resolve));
  return {
    auditEntries,
    close: () => new Promise((resolve, reject) => {
      server.close((error) => error ? reject(error) : resolve());
    }),
    url: `http://127.0.0.1:${server.address().port}`,
  };
}

test("Manager can rename a business condition and audit the change", async () => {
  const app = await startTaxConfigTestServer(
    "business_conditions",
    { id: 12, name: "Medium", is_active: true },
  );
  try {
    const response = await fetch(`${app.url}/tax-config/business-conditions/12`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ name: "Medium Plus", reason: "Correcting the label" }),
    });
    const result = await response.json();

    assert.equal(response.status, 200);
    assert.equal(result.businessCondition.name, "Medium Plus");
    assert.equal(app.auditEntries.length, 1);
    assert.equal(app.auditEntries[0][3], "renamed");
  } finally {
    await app.close();
  }
});

test("Manager can rename an in-use business type without deleting its record", async () => {
  const app = await startTaxConfigTestServer(
    "business_types",
    { id: 23, name: "Grocery Shop", is_active: true },
  );
  try {
    const response = await fetch(`${app.url}/tax-config/business-types/23`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ name: "Neighborhood Grocery", reason: "Clarifying the type" }),
    });
    const result = await response.json();

    assert.equal(response.status, 200);
    assert.equal(result.businessType.name, "Neighborhood Grocery");
    assert.equal(result.businessType.is_active, true);
    assert.equal(app.auditEntries.length, 1);
  } finally {
    await app.close();
  }
});
