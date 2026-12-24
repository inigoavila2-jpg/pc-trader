const test = require("node:test");
const assert = require("node:assert/strict");
const { normalizeDate } = require("./stateMappers");
const { isRequestAuthenticated, createSessionToken } = require("./auth");

test("normalizeDate preserves YYYY-MM-DD strings without timezone shift", () => {
  assert.equal(normalizeDate("2026-04-15"), "2026-04-15");
  assert.equal(normalizeDate(" 2026-01-01 "), "2026-01-01");
  assert.equal(normalizeDate(null), null);
});

test("isRequestAuthenticated safely handles malformed percent-encoded cookies without throwing URIError", () => {
  const token = createSessionToken();
  assert.equal(isRequestAuthenticated({ headers: { cookie: `stray=%E0%A4%A; pc_trader_session=${token}` } }), true);
  assert.equal(isRequestAuthenticated({ headers: { cookie: "pc_trader_session=%" } }), false);
});
