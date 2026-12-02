const test = require("node:test");
const assert = require("node:assert/strict");
const {
  isValidPassword,
  isValidUsername,
  normalizeUsername,
} = require("../password-policy");

test("usernames are normalized and limited to supported characters", () => {
  assert.equal(normalizeUsername("  Admin.User_1  "), "admin.user_1");
  assert.equal(isValidUsername("Admin.User_1"), true);
  assert.equal(isValidUsername("ab"), false);
  assert.equal(isValidUsername("admin name"), false);
});

test("new passwords must be at least 12 characters and fit bcrypt's byte limit", () => {
  assert.equal(isValidPassword("long-enough-password"), true);
  assert.equal(isValidPassword("short"), false);
  assert.equal(isValidPassword("a".repeat(72)), true);
  assert.equal(isValidPassword("a".repeat(73)), false);
  assert.equal(isValidPassword("🙂".repeat(19)), false);
  assert.equal(isValidPassword(""), false);
});
