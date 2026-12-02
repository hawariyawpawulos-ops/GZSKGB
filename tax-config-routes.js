const express = require("express");
const { validateTaxBrackets } = require("./tax-assessment");

function createManagerTaxConfigRouter({
  pool,
  requireRoles,
  asyncRoute,
  createTaxAssessmentSnapshot,
}) {
  const router = express.Router();
  const onlyManagers = requireRoles(["manager"]);

  async function inTransaction(action) {
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      const result = await action(client);
      await client.query("COMMIT");
      return result;
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  }

  function requiredText(value, label, maxLength = 255) {
    const text = String(value || "").trim();
    if (!text || text.length > maxLength) {
      throw Object.assign(new TypeError(`${label} is required.`), { status: 400 });
    }
    return text;
  }

  function requiredId(value, label) {
    const id = String(value || "");
    if (!/^[1-9]\d*$/.test(id)) {
      throw Object.assign(new TypeError(`Select a valid ${label}.`), { status: 400 });
    }
    return id;
  }

  function validDate(value, label) {
    const date = String(value || "");
    const parsedDate = /^\d{4}-\d{2}-\d{2}$/.test(date)
      ? new Date(`${date}T00:00:00.000Z`)
      : null;
    if (
      !parsedDate ||
      Number.isNaN(parsedDate.getTime()) ||
      parsedDate.toISOString().slice(0, 10) !== date
    ) {
      throw Object.assign(new TypeError(`Enter a valid ${label}.`), { status: 400 });
    }
    return date;
  }

  function optionalDate(value, label) {
    if (value === undefined || value === null || value === "") return null;
    return validDate(value, label);
  }

  function requireReason(body) {
    return requiredText(body.reason || body.changeReason, "A change reason", 1000);
  }

  async function audit(client, req, entityType, entityId, action, previous, next, reason) {
    await client.query(
      `INSERT INTO configuration_audit_history
         (staff_user_id, entity_type, entity_id, action, previous_value, new_value, reason)
       VALUES ($1, $2, $3, $4, $5::jsonb, $6::jsonb, $7)`,
      [
        req.admin.id,
        entityType,
        entityId,
        action,
        previous === null ? null : JSON.stringify(previous),
        next === null ? null : JSON.stringify(next),
        reason,
      ],
    );
  }

  function handleConflict(error, res, message) {
    if (error.code === "23505" || error.code === "23P01") {
      return res.status(409).json({ error: message });
    }
    throw error;
  }

  async function validateActiveTaxonomy(client, body) {
    const kebeleId = requiredId(body.kebeleId, "kebele");
    const areaId = requiredId(body.businessAreaId, "business area");
    const conditionId = requiredId(body.businessConditionId, "business condition");
    const categoryId = requiredId(body.taxCategoryId, "tax category");
    const typeId = requiredId(body.businessTypeId, "business type");
    const result = await client.query(
      `SELECT k.name AS kebele_name, area.name AS business_area_name,
              condition.name AS business_condition_name,
              category.name AS tax_category_name, business_type.name AS business_type_name
       FROM tax_kebeles k
       JOIN business_areas area ON area.id = $2 AND area.kebele_id = k.id
       JOIN business_conditions condition ON condition.id = $3 AND condition.is_active
       JOIN tax_categories category ON category.id = $4 AND category.is_active
       JOIN business_types business_type
         ON business_type.id = $5
        AND business_type.tax_category_id = category.id
        AND business_type.is_active
       WHERE k.id = $1 AND k.is_active AND area.is_active`,
      [kebeleId, areaId, conditionId, categoryId, typeId],
    );
    if (!result.rows[0]) {
      throw Object.assign(
        new TypeError("Select an active, matching kebele, area, category, condition, and business type."),
        { status: 400 },
      );
    }
    return {
      kebeleId,
      areaId,
      conditionId,
      categoryId,
      typeId,
      labels: result.rows[0],
    };
  }

  router.get(
    "/tax-config",
    onlyManagers,
    asyncRoute(async (_req, res) => {
      const [
        kebeles,
        areas,
        conditions,
        categories,
        businessTypes,
        incomeStandards,
        taxBracketSets,
        adjustmentRules,
        auditHistory,
        pendingAssessments,
      ] = await Promise.all([
        pool.query("SELECT * FROM tax_kebeles ORDER BY sort_order"),
        pool.query(
          `SELECT area.*, kebele.name AS kebele_name
           FROM business_areas area
           JOIN tax_kebeles kebele ON kebele.id = area.kebele_id
           ORDER BY kebele.sort_order, area.name`,
        ),
        pool.query("SELECT * FROM business_conditions ORDER BY sort_order"),
        pool.query("SELECT * FROM tax_categories ORDER BY sort_order"),
        pool.query(
          `SELECT business_type.*, category.name AS tax_category_name
           FROM business_types business_type
           JOIN tax_categories category ON category.id = business_type.tax_category_id
           ORDER BY category.sort_order, business_type.name`,
        ),
        pool.query(
          `SELECT standard.*, kebele.name AS kebele_name,
                  area.name AS business_area_name, condition.name AS business_condition_name,
                  category.name AS tax_category_name, business_type.name AS business_type_name,
                  creator.username AS created_by_username,
                  approver.username AS approved_by_username,
                  (SELECT COUNT(*)::int FROM tax_assessments assessment
                   WHERE assessment.assessment_standard_id = standard.id) AS assessment_count,
                  (SELECT COUNT(*)::int FROM taxpayers taxpayer
                   WHERE taxpayer.assessment_standard_id = standard.id) AS taxpayer_count
           FROM daily_income_assessment_standards standard
           JOIN tax_kebeles kebele ON kebele.id = standard.kebele_id
           JOIN business_areas area ON area.id = standard.business_area_id
           JOIN business_conditions condition ON condition.id = standard.business_condition_id
           JOIN tax_categories category ON category.id = standard.tax_category_id
           JOIN business_types business_type ON business_type.id = standard.business_type_id
           JOIN admin_accounts creator ON creator.id = standard.created_by
           LEFT JOIN admin_accounts approver ON approver.id = standard.approved_by
           ORDER BY standard.created_at DESC`,
        ),
        pool.query(
          `SELECT rule_set.*, category.name AS tax_category_name,
                  creator.username AS created_by_username,
                  approver.username AS approved_by_username,
                  (SELECT COUNT(*)::int FROM tax_assessments assessment
                   WHERE assessment.tax_bracket_set_id = rule_set.id) AS assessment_count,
                  COALESCE(
                    json_agg(json_build_object(
                      'minimumIncome', bracket.minimum_income,
                      'maximumIncome', bracket.maximum_income,
                      'ratePercent', bracket.rate_percent,
                      'sortOrder', bracket.sort_order
                    ) ORDER BY bracket.sort_order)
                    FILTER (WHERE bracket.id IS NOT NULL),
                    '[]'::json
                  ) AS brackets
           FROM tax_bracket_sets rule_set
           JOIN tax_categories category ON category.id = rule_set.tax_category_id
           JOIN admin_accounts creator ON creator.id = rule_set.created_by
           LEFT JOIN admin_accounts approver ON approver.id = rule_set.approved_by
           LEFT JOIN tax_brackets bracket ON bracket.tax_bracket_set_id = rule_set.id
           GROUP BY rule_set.id, category.name, creator.username, approver.username
           ORDER BY rule_set.created_at DESC`,
        ),
        pool.query(
          `SELECT rule.*, category.name AS tax_category_name,
                  creator.username AS created_by_username,
                  approver.username AS approved_by_username
           FROM tax_adjustment_rules rule
           LEFT JOIN tax_categories category ON category.id = rule.tax_category_id
           JOIN admin_accounts creator ON creator.id = rule.created_by
           LEFT JOIN admin_accounts approver ON approver.id = rule.approved_by
           ORDER BY rule.created_at DESC`,
        ),
        pool.query(
          `SELECT history.*, staff.username AS staff_username
           FROM configuration_audit_history history
           LEFT JOIN admin_accounts staff ON staff.id = history.staff_user_id
           ORDER BY history.created_at DESC LIMIT 100`,
        ),
        pool.query(
          `SELECT assessment.id, assessment.taxpayer_id, assessment.tax_category_id,
                  assessment.assessment_effective_date, assessment.assessment_period,
                  taxpayer.organization_name, taxpayer.tin_number,
                  category.name AS tax_category_name,
                  EXISTS (
                    SELECT 1 FROM tax_bracket_sets rule_set
                    WHERE rule_set.tax_category_id = assessment.tax_category_id
                      AND rule_set.approval_status = 'approved'
                      AND rule_set.is_active
                      AND rule_set.effective_from <= assessment.assessment_effective_date
                      AND (rule_set.effective_to IS NULL
                           OR rule_set.effective_to >= assessment.assessment_effective_date)
                  ) AS can_assess
           FROM tax_assessments assessment
           JOIN taxpayers taxpayer ON taxpayer.id = assessment.taxpayer_id
           LEFT JOIN tax_categories category ON category.id = assessment.tax_category_id
           WHERE assessment.assessment_status = 'awaiting_tax_rules'
             AND NOT EXISTS (
               SELECT 1 FROM tax_assessments followup
               WHERE followup.reassesses_assessment_id = assessment.id
             )
           ORDER BY assessment.created_at`,
        ),
      ]);
      return res.json({
        kebeles: kebeles.rows,
        businessAreas: areas.rows,
        businessConditions: conditions.rows,
        taxCategories: categories.rows,
        businessTypes: businessTypes.rows,
        incomeStandards: incomeStandards.rows,
        taxBracketSets: taxBracketSets.rows,
        adjustmentRules: adjustmentRules.rows,
        auditHistory: auditHistory.rows,
        pendingAssessments: pendingAssessments.rows,
      });
    }),
  );

  router.post(
    "/tax-assessments/:id/assess",
    onlyManagers,
    asyncRoute(async (req, res) => {
      const sourceAssessmentId = requiredId(req.params.id, "pending assessment");
      const reason = requireReason(req.body || {});
      try {
        const reassessment = await inTransaction(async (client) => {
          const sourceResult = await client.query(
            `SELECT assessment.*
             FROM tax_assessments assessment
             WHERE assessment.id = $1
               AND assessment.assessment_status = 'awaiting_tax_rules'
             FOR UPDATE`,
            [sourceAssessmentId],
          );
          const source = sourceResult.rows[0];
          if (!source) {
            throw Object.assign(new TypeError("Pending tax assessment not found."), {
              status: 404,
            });
          }
          const existingFollowup = await client.query(
            "SELECT id FROM tax_assessments WHERE reassesses_assessment_id = $1",
            [sourceAssessmentId],
          );
          if (existingFollowup.rowCount) {
            throw Object.assign(new TypeError("This pending assessment has already been assessed."), {
              status: 409,
            });
          }
          const standardResult = await client.query(
            `SELECT standard.*, kebele.name AS kebele_name,
                    area.name AS business_area_name,
                    condition.name AS business_condition_name,
                    category.name AS tax_category_name,
                    business_type.name AS business_type_name,
                    $2::date::text AS assessment_date
             FROM daily_income_assessment_standards standard
             JOIN tax_kebeles kebele ON kebele.id = standard.kebele_id
             JOIN business_areas area ON area.id = standard.business_area_id
             JOIN business_conditions condition
               ON condition.id = standard.business_condition_id
             JOIN tax_categories category ON category.id = standard.tax_category_id
             JOIN business_types business_type
               ON business_type.id = standard.business_type_id
             WHERE standard.id = $1
             FOR SHARE OF standard`,
            [source.assessment_standard_id, source.assessment_effective_date],
          );
          const standard = standardResult.rows[0];
          if (!standard) {
            throw Object.assign(new TypeError("The original income assessment rule is unavailable."), {
              status: 409,
            });
          }
          const ruleResult = await client.query(
            `SELECT id FROM tax_bracket_sets
             WHERE tax_category_id = $1
               AND approval_status = 'approved' AND is_active
               AND effective_from <= $2::date
               AND (effective_to IS NULL OR effective_to >= $2::date)
             LIMIT 1 FOR SHARE`,
            [source.tax_category_id, source.assessment_effective_date],
          );
          if (!ruleResult.rowCount) {
            throw Object.assign(
              new TypeError("No approved tax bracket set applies to this assessment date."),
              { status: 409 },
            );
          }
          const result = await createTaxAssessmentSnapshot(client, {
            taxpayerId: source.taxpayer_id,
            standard,
            period: source.assessment_period,
            createdBy: req.admin.id,
            reassessesAssessmentId: source.id,
          });
          if (result.assessment.assessment_status !== "assessed") {
            throw Object.assign(
              new TypeError("An approved tax bracket set could not be applied to this assessment."),
              { status: 409 },
            );
          }
          await audit(
            client,
            req,
            "tax_assessment",
            result.assessment.id,
            "assessed_from_pending",
            source,
            result.assessment,
            reason,
          );
          return result;
        });
        return res.json({
          assessment: reassessment.assessment,
          calculation: reassessment.calculation,
        });
      } catch (error) {
        if (error.status) return res.status(error.status).json({ error: error.message });
        throw error;
      }
    }),
  );

  router.post(
    "/tax-config/kebeles",
    onlyManagers,
    asyncRoute(async (req, res) => {
      const name = requiredText((req.body || {}).name, "Kebele name", 100);
      const reason = requireReason(req.body || {});
      try {
        const kebele = await inTransaction(async (client) => {
          await client.query(
            "SELECT pg_advisory_xact_lock(hashtext('tax-kebele-sort-order')::BIGINT)",
          );
          const nextOrder = await client.query(
            "SELECT COALESCE(MAX(sort_order), 0)::int + 1 AS sort_order FROM tax_kebeles",
          );
          const result = await client.query(
            "INSERT INTO tax_kebeles (name, sort_order, created_by) VALUES ($1, $2, $3) RETURNING *",
            [name, nextOrder.rows[0].sort_order, req.admin.id],
          );
          await audit(client, req, "kebele", result.rows[0].id, "created", null, result.rows[0], reason);
          return result.rows[0];
        });
        return res.status(201).json({ kebele });
      } catch (error) {
        return handleConflict(error, res, "A kebele with this name already exists.");
      }
    }),
  );

  router.patch(
    "/tax-config/kebeles/:id",
    onlyManagers,
    asyncRoute(async (req, res) => {
      const id = requiredId(req.params.id, "kebele");
      const body = req.body || {};
      if (body.isActive !== undefined && typeof body.isActive !== "boolean") {
        return res.status(400).json({ error: "isActive must be true or false." });
      }
      const reason = requireReason(body);
      try {
        const updated = await inTransaction(async (client) => {
          const current = await client.query(
            "SELECT * FROM tax_kebeles WHERE id = $1 FOR UPDATE",
            [id],
          );
          if (!current.rows[0]) return null;
          const name = body.name === undefined
            ? current.rows[0].name
            : requiredText(body.name, "Kebele name", 100);
          const isActive = body.isActive === undefined
            ? current.rows[0].is_active
            : body.isActive;
          const result = await client.query(
            "UPDATE tax_kebeles SET name = $1, is_active = $2 WHERE id = $3 RETURNING *",
            [name, isActive, id],
          );
          await audit(client, req, "kebele", id, "updated", current.rows[0], result.rows[0], reason);
          return result.rows[0];
        });
        if (!updated) return res.status(404).json({ error: "Kebele not found." });
        return res.json({ kebele: updated });
      } catch (error) {
        return handleConflict(error, res, "A kebele with this name already exists.");
      }
    }),
  );

  router.post(
    "/tax-config/business-areas",
    onlyManagers,
    asyncRoute(async (req, res) => {
      const body = req.body || {};
      const kebeleId = requiredId(body.kebeleId, "kebele");
      const name = requiredText(body.name, "Business area name", 120);
      const reason = requireReason(body);
      try {
        const area = await inTransaction(async (client) => {
          const kebele = await client.query(
            "SELECT id FROM tax_kebeles WHERE id = $1 AND is_active",
            [kebeleId],
          );
          if (!kebele.rowCount) {
            throw Object.assign(new TypeError("Select an active kebele."), { status: 400 });
          }
          const result = await client.query(
            `INSERT INTO business_areas (kebele_id, name, created_by)
             VALUES ($1, $2, $3) RETURNING *`,
            [kebeleId, name, req.admin.id],
          );
          await audit(client, req, "business_area", result.rows[0].id, "created", null, result.rows[0], reason);
          return result.rows[0];
        });
        return res.status(201).json({ businessArea: area });
      } catch (error) {
        if (error.status === 400) return res.status(400).json({ error: error.message });
        return handleConflict(error, res, "This business area already exists in the selected kebele.");
      }
    }),
  );

  router.patch(
    "/tax-config/business-areas/:id",
    onlyManagers,
    asyncRoute(async (req, res) => {
      const id = requiredId(req.params.id, "business area");
      const body = req.body || {};
      if (body.isActive !== undefined && typeof body.isActive !== "boolean") {
        return res.status(400).json({ error: "isActive must be true or false." });
      }
      const reason = requireReason(body);
      try {
        const updated = await inTransaction(async (client) => {
          const current = await client.query(
            "SELECT * FROM business_areas WHERE id = $1 FOR UPDATE",
            [id],
          );
          if (!current.rows[0]) return null;
          const name = body.name === undefined
            ? current.rows[0].name
            : requiredText(body.name, "Business area name", 120);
          const isActive = body.isActive === undefined
            ? current.rows[0].is_active
            : body.isActive;
          const result = await client.query(
            "UPDATE business_areas SET name = $1, is_active = $2 WHERE id = $3 RETURNING *",
            [name, isActive, id],
          );
          await audit(client, req, "business_area", id, "updated", current.rows[0], result.rows[0], reason);
          return result.rows[0];
        });
        if (!updated) return res.status(404).json({ error: "Business area not found." });
        return res.json({ businessArea: updated });
      } catch (error) {
        return handleConflict(error, res, "This business area already exists in the selected kebele.");
      }
    }),
  );

  router.patch(
    "/tax-config/business-conditions/:id",
    onlyManagers,
    asyncRoute(async (req, res) => {
      const id = requiredId(req.params.id, "business condition");
      const body = req.body || {};
      if (body.name === undefined && body.isActive === undefined) {
        return res.status(400).json({ error: "Provide a condition name or activation status." });
      }
      if (body.isActive !== undefined && typeof body.isActive !== "boolean") {
        return res.status(400).json({ error: "isActive must be true or false." });
      }
      const reason = requireReason(body);
      try {
        const updated = await inTransaction(async (client) => {
          const current = await client.query(
            "SELECT * FROM business_conditions WHERE id = $1 FOR UPDATE",
            [id],
          );
          if (!current.rows[0]) return null;
          const name = body.name === undefined
            ? current.rows[0].name
            : requiredText(body.name, "Business condition name", 20);
          const isActive = body.isActive === undefined
            ? current.rows[0].is_active
            : body.isActive;
          const result = await client.query(
            "UPDATE business_conditions SET name = $1, is_active = $2 WHERE id = $3 RETURNING *",
            [name, isActive, id],
          );
          const action = name !== current.rows[0].name
            ? "renamed"
            : isActive !== current.rows[0].is_active
              ? "status_changed"
              : "updated";
          await audit(
            client,
            req,
            "business_condition",
            id,
            action,
            current.rows[0],
            result.rows[0],
            reason,
          );
          return result.rows[0];
        });
        if (!updated) return res.status(404).json({ error: "Business condition not found." });
        return res.json({ businessCondition: updated });
      } catch (error) {
        return handleConflict(error, res, "A business condition with this name already exists.");
      }
    }),
  );

  router.post(
    "/tax-config/business-conditions",
    onlyManagers,
    asyncRoute(async (req, res) => {
      const body = req.body || {};
      const name = requiredText(body.name, "Business condition name", 20);
      const reason = requireReason(body);
      try {
        const businessCondition = await inTransaction(async (client) => {
          await client.query(
            "SELECT pg_advisory_xact_lock(hashtext('business-condition-sort-order')::BIGINT)",
          );
          const nextOrder = await client.query(
            "SELECT COALESCE(MAX(sort_order), 0)::int + 1 AS sort_order FROM business_conditions",
          );
          const result = await client.query(
            `INSERT INTO business_conditions (name, sort_order)
             VALUES ($1, $2) RETURNING *`,
            [name, nextOrder.rows[0].sort_order],
          );
          await audit(
            client,
            req,
            "business_condition",
            result.rows[0].id,
            "created",
            null,
            result.rows[0],
            reason,
          );
          return result.rows[0];
        });
        return res.status(201).json({ businessCondition });
      } catch (error) {
        return handleConflict(error, res, "A business condition with this name already exists.");
      }
    }),
  );

  router.post(
    "/tax-config/categories",
    onlyManagers,
    asyncRoute(async (req, res) => {
      const name = requiredText((req.body || {}).name, "Tax category name", 100);
      const reason = requireReason(req.body || {});
      try {
        const category = await inTransaction(async (client) => {
          await client.query(
            "SELECT pg_advisory_xact_lock(hashtext('tax-category-sort-order')::BIGINT)",
          );
          const nextOrder = await client.query(
            "SELECT COALESCE(MAX(sort_order), 0)::int + 1 AS sort_order FROM tax_categories",
          );
          const result = await client.query(
            "INSERT INTO tax_categories (name, sort_order, created_by) VALUES ($1, $2, $3) RETURNING *",
            [name, nextOrder.rows[0].sort_order, req.admin.id],
          );
          await audit(client, req, "tax_category", result.rows[0].id, "created", null, result.rows[0], reason);
          return result.rows[0];
        });
        return res.status(201).json({ taxCategory: category });
      } catch (error) {
        return handleConflict(error, res, "A tax category with this name already exists.");
      }
    }),
  );

  router.patch(
    "/tax-config/categories/:id",
    onlyManagers,
    asyncRoute(async (req, res) => {
      const id = requiredId(req.params.id, "tax category");
      const body = req.body || {};
      const reason = requireReason(body);
      const updated = await inTransaction(async (client) => {
        const current = await client.query(
          "SELECT * FROM tax_categories WHERE id = $1 FOR UPDATE",
          [id],
        );
        if (!current.rows[0]) return null;
        const name = body.name === undefined
          ? current.rows[0].name
          : requiredText(body.name, "Tax category name", 100);
        if (name !== current.rows[0].name) {
          const used = await client.query(
            `SELECT EXISTS (SELECT 1 FROM taxpayers WHERE tax_category_id = $1)
                    OR EXISTS (SELECT 1 FROM tax_assessments WHERE tax_category_id = $1)
                    OR EXISTS (SELECT 1 FROM daily_income_assessment_standards WHERE tax_category_id = $1)
                    OR EXISTS (SELECT 1 FROM tax_bracket_sets WHERE tax_category_id = $1) AS used`,
            [id],
          );
          if (used.rows[0].used) {
            throw Object.assign(
              new TypeError("Categories already used by records cannot be renamed; create a new category and deactivate the old one."),
              { status: 409 },
            );
          }
        }
        const isActive = body.isActive === undefined
          ? current.rows[0].is_active
          : body.isActive;
        if (typeof isActive !== "boolean") {
          throw Object.assign(new TypeError("isActive must be true or false."), { status: 400 });
        }
        const result = await client.query(
          "UPDATE tax_categories SET name = $1, is_active = $2 WHERE id = $3 RETURNING *",
          [name, isActive, id],
        );
        await audit(client, req, "tax_category", id, "updated", current.rows[0], result.rows[0], reason);
        return result.rows[0];
      });
      if (!updated) return res.status(404).json({ error: "Tax category not found." });
      return res.json({ taxCategory: updated });
    }),
  );

  router.post(
    "/tax-config/business-types",
    onlyManagers,
    asyncRoute(async (req, res) => {
      const body = req.body || {};
      const categoryId = requiredId(body.taxCategoryId, "tax category");
      const name = requiredText(body.name, "Business type name", 120);
      const reason = requireReason(body);
      try {
        const businessType = await inTransaction(async (client) => {
          const category = await client.query(
            "SELECT id FROM tax_categories WHERE id = $1 AND is_active",
            [categoryId],
          );
          if (!category.rowCount) {
            throw Object.assign(new TypeError("Select an active tax category."), { status: 400 });
          }
          const result = await client.query(
            `INSERT INTO business_types (tax_category_id, name, created_by)
             VALUES ($1, $2, $3) RETURNING *`,
            [categoryId, name, req.admin.id],
          );
          await audit(client, req, "business_type", result.rows[0].id, "created", null, result.rows[0], reason);
          return result.rows[0];
        });
        return res.status(201).json({ businessType });
      } catch (error) {
        if (error.status === 400) return res.status(400).json({ error: error.message });
        return handleConflict(error, res, "This business type already exists in the selected category.");
      }
    }),
  );

  router.patch(
    "/tax-config/business-types/:id",
    onlyManagers,
    asyncRoute(async (req, res) => {
      const id = requiredId(req.params.id, "business type");
      const body = req.body || {};
      if (body.name === undefined && body.isActive === undefined) {
        return res.status(400).json({ error: "Provide a business type name or activation status." });
      }
      const reason = requireReason(body);
      try {
        const updated = await inTransaction(async (client) => {
          const current = await client.query(
            "SELECT * FROM business_types WHERE id = $1 FOR UPDATE",
            [id],
          );
          if (!current.rows[0]) return null;
          const name = body.name === undefined
            ? current.rows[0].name
            : requiredText(body.name, "Business type name", 120);
          const isActive = body.isActive === undefined
            ? current.rows[0].is_active
            : body.isActive;
          if (typeof isActive !== "boolean") {
            throw Object.assign(new TypeError("isActive must be true or false."), { status: 400 });
          }
          const result = await client.query(
            "UPDATE business_types SET name = $1, is_active = $2 WHERE id = $3 RETURNING *",
            [name, isActive, id],
          );
          await audit(
            client,
            req,
            "business_type",
            id,
            "updated",
            current.rows[0],
            result.rows[0],
            reason,
          );
          return result.rows[0];
        });
        if (!updated) return res.status(404).json({ error: "Business type not found." });
        return res.json({ businessType: updated });
      } catch (error) {
        return handleConflict(error, res, "This business type already exists in the selected category.");
      }
    }),
  );

  router.post(
    "/tax-config/income-standards",
    onlyManagers,
    asyncRoute(async (req, res) => {
      const body = req.body || {};
      const dailyIncome = Number(body.dailyIncome);
      if (!Number.isFinite(dailyIncome) || dailyIncome < 0) {
        return res.status(400).json({ error: "Enter a valid non-negative daily income." });
      }
      const effectiveFrom = validDate(body.effectiveFrom, "effective start date");
      const effectiveTo = optionalDate(body.effectiveTo, "effective end date");
      if (effectiveTo && effectiveTo < effectiveFrom) {
        return res.status(400).json({ error: "The effective end date must not precede the start date." });
      }
      const reference = requiredText(body.ruleReference, "Official rule reference");
      const reason = requireReason(body);
      try {
        const standard = await inTransaction(async (client) => {
          const criteria = await validateActiveTaxonomy(client, body);
          const versionResult = await client.query(
            `SELECT COALESCE(MAX(version), 0)::int + 1 AS version
             FROM daily_income_assessment_standards
             WHERE kebele_id = $1 AND business_area_id = $2
               AND business_condition_id = $3 AND tax_category_id = $4
               AND business_type_id = $5`,
            [
              criteria.kebeleId,
              criteria.areaId,
              criteria.conditionId,
              criteria.categoryId,
              criteria.typeId,
            ],
          );
          const result = await client.query(
            `INSERT INTO daily_income_assessment_standards (
               kebele_id, business_area_id, business_condition_id,
               tax_category_id, business_type_id, daily_income,
               effective_from, effective_to, version, rule_reference,
               change_reason, created_by
             ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)
             RETURNING *`,
            [
              criteria.kebeleId,
              criteria.areaId,
              criteria.conditionId,
              criteria.categoryId,
              criteria.typeId,
              dailyIncome,
              effectiveFrom,
              effectiveTo,
              versionResult.rows[0].version,
              reference,
              reason,
              req.admin.id,
            ],
          );
          await audit(client, req, "income_standard", result.rows[0].id, "created_pending", null, result.rows[0], reason);
          return result.rows[0];
        });
        return res.status(201).json({ incomeStandard: standard });
      } catch (error) {
        if (error.status) return res.status(error.status).json({ error: error.message });
        return handleConflict(error, res, "An equivalent standard version already exists.");
      }
    }),
  );

  router.post(
    "/tax-config/income-standards/:id/approve",
    onlyManagers,
    asyncRoute(async (req, res) => {
      const id = requiredId(req.params.id, "income standard");
      const reason = requireReason(req.body || {});
      try {
        const approved = await inTransaction(async (client) => {
          const current = await client.query(
            `SELECT * FROM daily_income_assessment_standards
             WHERE id = $1 AND approval_status = 'pending' AND is_active
             FOR UPDATE`,
            [id],
          );
          if (!current.rows[0]) return null;
          const result = await client.query(
            `UPDATE daily_income_assessment_standards
             SET approval_status = 'approved', approved_by = $1, approved_at = NOW()
             WHERE id = $2 RETURNING *`,
            [req.admin.id, id],
          );
          const next = result.rows[0];
          await client.query(
            `INSERT INTO configuration_approvals
               (entity_type, entity_id, version, decision, comments, approved_by)
             VALUES ('income_standard', $1, $2, 'approved', $3, $4)`,
            [id, next.version, reason, req.admin.id],
          );
          await audit(client, req, "income_standard", id, "approved", current.rows[0], next, reason);
          return next;
        });
        if (!approved) return res.status(404).json({ error: "Pending income standard not found." });
        return res.json({ incomeStandard: approved });
      } catch (error) {
        return handleConflict(error, res, "An approved standard already overlaps this business combination and date range.");
      }
    }),
  );

  router.post(
    "/tax-config/income-standards/:id/deactivate",
    onlyManagers,
    asyncRoute(async (req, res) => {
      const id = requiredId(req.params.id, "income standard");
      const reason = requireReason(req.body || {});
      const result = await inTransaction(async (client) => {
        const current = await client.query(
          "SELECT * FROM daily_income_assessment_standards WHERE id = $1 AND is_active FOR UPDATE",
          [id],
        );
        if (!current.rows[0]) return null;
        const updated = await client.query(
          "UPDATE daily_income_assessment_standards SET is_active = FALSE WHERE id = $1 RETURNING *",
          [id],
        );
        await audit(client, req, "income_standard", id, "deactivated", current.rows[0], updated.rows[0], reason);
        return updated.rows[0];
      });
      if (!result) return res.status(404).json({ error: "Active income standard not found." });
      return res.json({ incomeStandard: result });
    }),
  );

  router.post(
    "/tax-config/tax-bracket-sets",
    onlyManagers,
    asyncRoute(async (req, res) => {
      const body = req.body || {};
      const categoryId = requiredId(body.taxCategoryId, "tax category");
      const effectiveFrom = validDate(body.effectiveFrom, "effective start date");
      const effectiveTo = optionalDate(body.effectiveTo, "effective end date");
      if (effectiveTo && effectiveTo < effectiveFrom) {
        return res.status(400).json({ error: "The effective end date must not precede the start date." });
      }
      let brackets;
      try {
        brackets = validateTaxBrackets(body.brackets);
      } catch (error) {
        return res.status(400).json({ error: error.message });
      }
      const reference = requiredText(body.ruleReference, "Official tax rule reference");
      const reason = requireReason(body);
      try {
        const ruleSet = await inTransaction(async (client) => {
          const category = await client.query(
            "SELECT id FROM tax_categories WHERE id = $1 AND is_active",
            [categoryId],
          );
          if (!category.rowCount) {
            throw Object.assign(new TypeError("Select an active tax category."), { status: 400 });
          }
          const versionResult = await client.query(
            "SELECT COALESCE(MAX(version), 0)::int + 1 AS version FROM tax_bracket_sets WHERE tax_category_id = $1",
            [categoryId],
          );
          const insertedSet = await client.query(
            `INSERT INTO tax_bracket_sets
               (tax_category_id, effective_from, effective_to, version,
                rule_reference, change_reason, created_by)
             VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING *`,
            [
              categoryId,
              effectiveFrom,
              effectiveTo,
              versionResult.rows[0].version,
              reference,
              reason,
              req.admin.id,
            ],
          );
          const set = insertedSet.rows[0];
          for (let index = 0; index < brackets.length; index += 1) {
            const bracket = brackets[index];
            await client.query(
              `INSERT INTO tax_brackets
                 (tax_bracket_set_id, sort_order, minimum_income, maximum_income, rate_percent)
               VALUES ($1,$2,$3,$4,$5)`,
              [
                set.id,
                index + 1,
                bracket.minimumIncome,
                bracket.maximumIncome,
                bracket.ratePercent,
              ],
            );
          }
          await audit(
            client,
            req,
            "tax_bracket_set",
            set.id,
            "created_pending",
            null,
            { ...set, brackets },
            reason,
          );
          return { ...set, brackets };
        });
        return res.status(201).json({ taxBracketSet: ruleSet });
      } catch (error) {
        if (error.status) return res.status(error.status).json({ error: error.message });
        return handleConflict(error, res, "A tax bracket set for this category and period already exists.");
      }
    }),
  );

  router.post(
    "/tax-config/tax-bracket-sets/:id/approve",
    onlyManagers,
    asyncRoute(async (req, res) => {
      const id = requiredId(req.params.id, "tax bracket set");
      const reason = requireReason(req.body || {});
      try {
        const approved = await inTransaction(async (client) => {
          const current = await client.query(
            `SELECT rule_set.* FROM tax_bracket_sets rule_set
             WHERE rule_set.id = $1 AND rule_set.approval_status = 'pending'
               AND rule_set.is_active FOR UPDATE`,
            [id],
          );
          if (!current.rows[0]) return null;
          const bracketRows = await client.query(
            `SELECT minimum_income AS "minimumIncome",
                    maximum_income AS "maximumIncome",
                    rate_percent AS "ratePercent"
             FROM tax_brackets WHERE tax_bracket_set_id = $1 ORDER BY sort_order`,
            [id],
          );
          const brackets = validateTaxBrackets(bracketRows.rows);
          const result = await client.query(
            `UPDATE tax_bracket_sets
             SET approval_status = 'approved', approved_by = $1, approved_at = NOW()
             WHERE id = $2 RETURNING *`,
            [req.admin.id, id],
          );
          const next = result.rows[0];
          await client.query(
            `INSERT INTO configuration_approvals
               (entity_type, entity_id, version, decision, comments, approved_by)
             VALUES ('tax_bracket_set', $1, $2, 'approved', $3, $4)`,
            [id, next.version, reason, req.admin.id],
          );
          await audit(client, req, "tax_bracket_set", id, "approved", current.rows[0], { ...next, brackets }, reason);
          return { ...next, brackets };
        });
        if (!approved) return res.status(404).json({ error: "Pending tax bracket set not found." });
        return res.json({ taxBracketSet: approved });
      } catch (error) {
        if (error instanceof TypeError) return res.status(400).json({ error: error.message });
        return handleConflict(error, res, "An approved tax bracket set already overlaps this category and date range.");
      }
    }),
  );

  router.post(
    "/tax-config/tax-bracket-sets/:id/deactivate",
    onlyManagers,
    asyncRoute(async (req, res) => {
      const id = requiredId(req.params.id, "tax bracket set");
      const reason = requireReason(req.body || {});
      const result = await inTransaction(async (client) => {
        const current = await client.query(
          "SELECT * FROM tax_bracket_sets WHERE id = $1 AND is_active FOR UPDATE",
          [id],
        );
        if (!current.rows[0]) return null;
        const updated = await client.query(
          "UPDATE tax_bracket_sets SET is_active = FALSE WHERE id = $1 RETURNING *",
          [id],
        );
        await audit(client, req, "tax_bracket_set", id, "deactivated", current.rows[0], updated.rows[0], reason);
        return updated.rows[0];
      });
      if (!result) return res.status(404).json({ error: "Active tax bracket set not found." });
      return res.json({ taxBracketSet: result });
    }),
  );

  router.post(
    "/tax-config/adjustment-rules",
    onlyManagers,
    asyncRoute(async (req, res) => {
      const body = req.body || {};
      const categoryId = body.taxCategoryId
        ? requiredId(body.taxCategoryId, "tax category")
        : null;
      const name = requiredText(body.name, "Adjustment name", 120);
      const adjustmentType = String(body.adjustmentType || "");
      const calculationType = String(body.calculationType || "");
      const amount = Number(body.amount);
      const effectiveFrom = validDate(body.effectiveFrom, "effective start date");
      const effectiveTo = optionalDate(body.effectiveTo, "effective end date");
      const reference = requiredText(body.legalReference, "Legal reference");
      const reason = requireReason(body);
      if (!["deduction", "exemption", "penalty", "other"].includes(adjustmentType)) {
        return res.status(400).json({ error: "Select a valid adjustment type." });
      }
      if (!["fixed", "percentage"].includes(calculationType)) {
        return res.status(400).json({ error: "Select a valid calculation type." });
      }
      if (
        !Number.isFinite(amount) ||
        amount < 0 ||
        (calculationType === "percentage" && amount > 100)
      ) {
        return res.status(400).json({ error: "Enter a valid adjustment amount." });
      }
      if (effectiveTo && effectiveTo < effectiveFrom) {
        return res.status(400).json({ error: "The effective end date must not precede the start date." });
      }
      const rule = await inTransaction(async (client) => {
        if (categoryId) {
          const category = await client.query(
            "SELECT id FROM tax_categories WHERE id = $1 AND is_active",
            [categoryId],
          );
          if (!category.rowCount) {
            throw Object.assign(new TypeError("Select an active tax category."), { status: 400 });
          }
        }
        const inserted = await client.query(
          `INSERT INTO tax_adjustment_rules
             (tax_category_id, name, adjustment_type, calculation_type, amount,
              effective_from, effective_to, legal_reference, change_reason, created_by)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING *`,
          [
            categoryId,
            name,
            adjustmentType,
            calculationType,
            amount,
            effectiveFrom,
            effectiveTo,
            reference,
            reason,
            req.admin.id,
          ],
        );
        await audit(client, req, "adjustment_rule", inserted.rows[0].id, "created_pending", null, inserted.rows[0], reason);
        return inserted.rows[0];
      });
      return res.status(201).json({ adjustmentRule: rule });
    }),
  );

  router.post(
    "/tax-config/adjustment-rules/:id/approve",
    onlyManagers,
    asyncRoute(async (req, res) => {
      const id = requiredId(req.params.id, "adjustment rule");
      const reason = requireReason(req.body || {});
      const result = await inTransaction(async (client) => {
        const current = await client.query(
          "SELECT * FROM tax_adjustment_rules WHERE id = $1 AND approval_status = 'pending' AND is_active FOR UPDATE",
          [id],
        );
        if (!current.rows[0]) return null;
        const updated = await client.query(
          `UPDATE tax_adjustment_rules
           SET approval_status = 'approved', approved_by = $1, approved_at = NOW()
           WHERE id = $2 RETURNING *`,
          [req.admin.id, id],
        );
        await client.query(
          `INSERT INTO configuration_approvals
             (entity_type, entity_id, version, decision, comments, approved_by)
           VALUES ('adjustment_rule', $1, 1, 'approved', $2, $3)`,
          [id, reason, req.admin.id],
        );
        await audit(client, req, "adjustment_rule", id, "approved", current.rows[0], updated.rows[0], reason);
        return updated.rows[0];
      });
      if (!result) return res.status(404).json({ error: "Pending adjustment rule not found." });
      return res.json({ adjustmentRule: result });
    }),
  );

  router.post(
    "/tax-config/adjustment-rules/:id/deactivate",
    onlyManagers,
    asyncRoute(async (req, res) => {
      const id = requiredId(req.params.id, "adjustment rule");
      const reason = requireReason(req.body || {});
      const result = await inTransaction(async (client) => {
        const current = await client.query(
          "SELECT * FROM tax_adjustment_rules WHERE id = $1 AND is_active FOR UPDATE",
          [id],
        );
        if (!current.rows[0]) return null;
        const updated = await client.query(
          "UPDATE tax_adjustment_rules SET is_active = FALSE WHERE id = $1 RETURNING *",
          [id],
        );
        await audit(client, req, "adjustment_rule", id, "deactivated", current.rows[0], updated.rows[0], reason);
        return updated.rows[0];
      });
      if (!result) return res.status(404).json({ error: "Active adjustment rule not found." });
      return res.json({ adjustmentRule: result });
    }),
  );

  return router;
}

module.exports = {
  createManagerTaxConfigRouter,
};
