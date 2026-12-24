const crypto = require("crypto");

const COOKIE_NAME = "pc_trader_session";
const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 days
const MAX_FAILED_ATTEMPTS = 5;
const LOCKOUT_WINDOW_MS = 15 * 60 * 1000; // 15 minutes

// Salted scrypt hash of owner passcode (raw passcode is never committed to git).
// Override anytime in Render env vars via APP_PASSWORD or APP_PASSWORD_HASH.
const DEFAULT_PASSCODE_HASH =
  "390b4da12c7c29f24ef9ac2df5011339:99c1f32ffa6c91723f52da096b58f6a7c8c1b95fe3fc524446ea3dce5167e7ed";

// Ephemeral per-process fallback secret if no env secret is configured (never a hardcoded git string).
const EPHEMERAL_SESSION_SECRET = crypto.randomBytes(32).toString("hex");

function getSessionSecret() {
  const seed =
    process.env.SESSION_SECRET ||
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.SUPABASE_SECRET_KEY ||
    process.env.SUPABASE_KEY ||
    EPHEMERAL_SESSION_SECRET;
  return crypto.createHash("sha256").update(`pc-trader-session:${seed}`).digest();
}

function timingSafeEqualStr(a, b) {
  const ba = Buffer.from(String(a), "utf8");
  const bb = Buffer.from(String(b), "utf8");
  if (ba.length !== bb.length) return false;
  return crypto.timingSafeEqual(ba, bb);
}

function verifyPasscode(candidate, env = process.env) {
  const input = String(candidate ?? "").trim();
  if (!input) return false;

  if (env.APP_PASSWORD) {
    return timingSafeEqualStr(input, String(env.APP_PASSWORD).trim());
  }

  const stored = String(env.APP_PASSWORD_HASH || DEFAULT_PASSCODE_HASH).trim();
  const [salt, expectedHex] = stored.split(":");
  if (!salt || !expectedHex) return false;
  const derivedHex = crypto.scryptSync(input, salt, 32).toString("hex");
  return timingSafeEqualStr(derivedHex, expectedHex);
}

function createSessionToken(now = Date.now()) {
  const exp = now + SESSION_TTL_MS;
  const payload = Buffer.from(JSON.stringify({ exp })).toString("base64url");
  const sig = crypto.createHmac("sha256", getSessionSecret()).update(payload).digest("base64url");
  return `${payload}.${sig}`;
}

function verifySessionToken(token, now = Date.now()) {
  if (!token || typeof token !== "string") return false;
  const parts = token.split(".");
  if (parts.length !== 2) return false;
  const [payload, sig] = parts;
  const expected = crypto.createHmac("sha256", getSessionSecret()).update(payload).digest("base64url");
  if (!timingSafeEqualStr(sig, expected)) return false;
  try {
    const data = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
    return typeof data.exp === "number" && data.exp > now;
  } catch {
    return false;
  }
}

function parseCookies(cookieHeader) {
  const out = {};
  if (!cookieHeader) return out;
  for (const part of String(cookieHeader).split(";")) {
    const idx = part.indexOf("=");
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key) {
      try {
        out[key] = decodeURIComponent(val);
      } catch {
        out[key] = val;
      }
    }
  }
  return out;
}

function isRequestAuthenticated(req) {
  const cookies = parseCookies(req.headers?.cookie);
  return verifySessionToken(cookies[COOKIE_NAME]);
}

function createRateLimiter() {
  const attempts = new Map();
  return {
    check(ip, now = Date.now()) {
      const rec = attempts.get(ip);
      if (!rec) return { blocked: false, retryAfterSec: 0 };
      if (now - rec.firstAt > LOCKOUT_WINDOW_MS) {
        attempts.delete(ip);
        return { blocked: false, retryAfterSec: 0 };
      }
      if (rec.count >= MAX_FAILED_ATTEMPTS) {
        return {
          blocked: true,
          retryAfterSec: Math.max(1, Math.ceil((LOCKOUT_WINDOW_MS - (now - rec.firstAt)) / 1000)),
        };
      }
      return { blocked: false, retryAfterSec: 0 };
    },
    recordFailure(ip, now = Date.now()) {
      const rec = attempts.get(ip);
      if (!rec || now - rec.firstAt > LOCKOUT_WINDOW_MS) {
        attempts.set(ip, { count: 1, firstAt: now });
      } else {
        rec.count += 1;
      }
    },
    clear(ip) {
      attempts.delete(ip);
    },
  };
}

function formatCookie(value, { maxAgeSec, secure }) {
  return [
    `${COOKIE_NAME}=${encodeURIComponent(value)}`,
    "Path=/",
    "HttpOnly",
    "SameSite=Lax",
    `Max-Age=${maxAgeSec}`,
    ...(secure ? ["Secure"] : []),
  ].join("; ");
}

function isSecureRequest(req) {
  return Boolean(req.secure || req.get?.("x-forwarded-proto") === "https");
}

function requireAuth(req, res, next) {
  if (isRequestAuthenticated(req)) return next();
  return res.status(401).json({ error: "Authentication required" });
}

function registerAuthRoutes(app, limiter = createRateLimiter()) {
  app.get("/auth/status", (req, res) => {
    res.set("Cache-Control", "no-store");
    res.json({ authenticated: isRequestAuthenticated(req) });
  });

  app.post("/auth/login", (req, res) => {
    const ip = req.ip || req.socket?.remoteAddress || "unknown";
    const status = limiter.check(ip);
    if (status.blocked) {
      return res.status(429).json({
        error: `Too many failed attempts. Try again in ${Math.ceil(status.retryAfterSec / 60)} min.`,
      });
    }

    const passcode = req.body?.passcode ?? req.body?.password ?? "";
    if (!verifyPasscode(passcode)) {
      limiter.recordFailure(ip);
      return res.status(401).json({ error: "Incorrect passcode" });
    }

    limiter.clear(ip);
    const token = createSessionToken();
    res.setHeader(
      "Set-Cookie",
      formatCookie(token, { maxAgeSec: Math.floor(SESSION_TTL_MS / 1000), secure: isSecureRequest(req) })
    );
    return res.json({ ok: true });
  });

  app.post("/auth/logout", (req, res) => {
    res.setHeader("Set-Cookie", formatCookie("", { maxAgeSec: 0, secure: isSecureRequest(req) }));
    return res.json({ ok: true });
  });
}

module.exports = {
  COOKIE_NAME,
  verifyPasscode,
  createSessionToken,
  verifySessionToken,
  createRateLimiter,
  isRequestAuthenticated,
  requireAuth,
  registerAuthRoutes,
};
