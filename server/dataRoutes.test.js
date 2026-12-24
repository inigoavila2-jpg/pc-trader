const test = require("node:test");
const assert = require("node:assert/strict");
const { registerDataRoutes } = require("./routes/dataRoutes");

function makeMockApp() {
  const routes = {};
  return {
    get(p, fn) { routes[`GET ${p}`] = fn; },
    post(p, fn) { routes[`POST ${p}`] = fn; },
    async call(method, path, { headers = {}, body = {} } = {}) {
      let statusCode = 200;
      let jsonBody = null;
      const req = {
        body,
        get(k) { return headers[String(k).toLowerCase()]; },
      };
      const res = {
        set() { return this; },
        status(c) { statusCode = c; return this; },
        json(v) { jsonBody = v; return this; },
      };
      await routes[`${method} ${path}`](req, res);
      return { statusCode, jsonBody };
    },
  };
}

test("POST /data rejects stale client version with 409 before overwriting", async () => {
  let saveCalls = 0;
  const app = makeMockApp();
  registerDataRoutes(app, {
    loadState: async () => ({ parts: [] }),
    loadTheme: async () => ({}),
    saveState: async () => { saveCalls += 1; },
    hasDb: () => true,
  });

  // Both Device A and Device B load v1
  const loadA = await app.call("GET", "/data");
  assert.equal(loadA.statusCode, 200);
  const v1 = loadA.jsonBody.stateVersion;

  // Device A saves -> succeeds and bumps version to v2
  const saveA = await app.call("POST", "/data", { headers: { "x-pc-trader-version": String(v1) }, body: { parts: [1] } });
  assert.equal(saveA.statusCode, 200);
  assert.equal(saveA.jsonBody.stateVersion, v1 + 1);
  assert.equal(saveCalls, 1);

  // Device B tries to save with stale v1 -> rejected with 409 and saveState NOT called
  const saveB = await app.call("POST", "/data", { headers: { "x-pc-trader-version": String(v1) }, body: { parts: [] } });
  assert.equal(saveB.statusCode, 409);
  assert.equal(saveB.jsonBody.code, "STALE_STATE");
  assert.equal(saveCalls, 1);
});

test("POST /data serializes concurrent writes, rejects invalid version headers, and honors persisted stateVersion", async () => {
  let inFlight = 0;
  let maxConcurrent = 0;
  let releaseFirst;
  const firstStarted = new Promise((r) => { releaseFirst = r; });
  let allowFirstFinish;
  const firstGate = new Promise((r) => { allowFirstFinish = r; });

  const app = makeMockApp();
  registerDataRoutes(app, {
    loadState: async () => ({ parts: [], stateVersion: 7 }),
    loadTheme: async () => ({}),
    saveState: async () => {
      inFlight += 1;
      maxConcurrent = Math.max(maxConcurrent, inFlight);
      if (maxConcurrent === 1) {
        releaseFirst();
        await firstGate;
      }
      inFlight -= 1;
      return { stateVersion: 8 };
    },
    hasDb: () => true,
  });

  // Invalid header -> 400
  const bad = await app.call("POST", "/data", { headers: { "x-pc-trader-version": "abc" }, body: {} });
  assert.equal(bad.statusCode, 400);

  // Persisted version 7 survives restart
  const loaded = await app.call("GET", "/data");
  assert.equal(loaded.jsonBody.stateVersion, 7);

  // Two concurrent saves both sending v7: first succeeds (v8), second waits in queue and gets 409
  const p1 = app.call("POST", "/data", { headers: { "x-pc-trader-version": "7" }, body: { parts: [1] } });
  await firstStarted;
  const p2 = app.call("POST", "/data", { headers: { "x-pc-trader-version": "7" }, body: { parts: [2] } });
  allowFirstFinish();

  const [r1, r2] = await Promise.all([p1, p2]);
  assert.equal(r1.statusCode, 200);
  assert.equal(r1.jsonBody.stateVersion, 8);
  assert.equal(r2.statusCode, 409);
  assert.equal(r2.jsonBody.code, "STALE_STATE");
  assert.equal(maxConcurrent, 1);
});
