const test = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("crypto");
const {
  verifyPasscode,
  createSessionToken,
  verifySessionToken,
  createRateLimiter,
  requireAuth,
  COOKIE_NAME,
} = require("./auth");

test("verifyPasscode checks salted scrypt hash and APP_PASSWORD override", () => {
  const salt = "00112233445566778899aabbccddeeff";
  const hash = crypto.scryptSync("sample-pin", salt, 32).toString("hex");
  const envHash = { APP_PASSWORD_HASH: `${salt}:${hash}` };

  assert.equal(verifyPasscode("sample-pin", envHash), true);
  assert.equal(verifyPasscode("wrong-pin", envHash), false);
  assert.equal(verifyPasscode("", envHash), false);
  assert.equal(verifyPasscode("override99", { APP_PASSWORD: "override99" }), true);
  assert.equal(verifyPasscode("sample-pin", { APP_PASSWORD: "override99" }), false);
});

test("session tokens validate, expire, and reject tampering", () => {
  const now = 1_700_000_000_000;
  const token = createSessionToken(now);
  assert.equal(verifySessionToken(token, now + 1000), true);
  assert.equal(verifySessionToken(token, now + 31 * 24 * 60 * 60 * 1000), false);
  assert.equal(verifySessionToken(`${token}tampered`, now + 1000), false);
  assert.equal(verifySessionToken("bad-token", now + 1000), false);
});

test("rate limiter blocks after 5 failed attempts and clears on success", () => {
  const limiter = createRateLimiter();
  const t = 10_000;
  for (let i = 0; i < 5; i++) {
    assert.equal(limiter.check("1.2.3.4", t).blocked, false);
    limiter.recordFailure("1.2.3.4", t);
  }
  assert.equal(limiter.check("1.2.3.4", t + 1000).blocked, true);
  assert.equal(limiter.check("1.2.3.4", t + 16 * 60 * 1000).blocked, false);

  limiter.recordFailure("5.6.7.8", t);
  limiter.clear("5.6.7.8");
  assert.equal(limiter.check("5.6.7.8", t).blocked, false);
});

test("requireAuth blocks unauthenticated requests and allows signed cookie", () => {
  let statusCode = 200;
  let nextCalled = false;
  const res = { status(c) { statusCode = c; return this; }, json() { return this; } };

  requireAuth({ headers: {} }, res, () => { nextCalled = true; });
  assert.equal(statusCode, 401);
  assert.equal(nextCalled, false);

  statusCode = 200;
  const token = createSessionToken();
  requireAuth({ headers: { cookie: `${COOKIE_NAME}=${encodeURIComponent(token)}` } }, res, () => { nextCalled = true; });
  assert.equal(statusCode, 200);
  assert.equal(nextCalled, true);
});
