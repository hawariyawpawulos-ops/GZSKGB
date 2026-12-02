const USERNAME_PATTERN = /^[a-z0-9._-]{3,32}$/;
const MIN_PASSWORD_LENGTH = 12;

function normalizeUsername(username) {
  return typeof username === "string" ? username.trim().toLowerCase() : "";
}

function isValidUsername(username) {
  return USERNAME_PATTERN.test(normalizeUsername(username));
}

function isValidPassword(password) {
  return (
    typeof password === "string" &&
    password.length >= MIN_PASSWORD_LENGTH &&
    Buffer.byteLength(password, "utf8") <= 72
  );
}

module.exports = {
  isValidPassword,
  isValidUsername,
  normalizeUsername,
};
