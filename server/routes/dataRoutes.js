const { loadStateFromSupabase, loadThemeFromSupabase } = require("../loadState");
const { saveStateToSupabase } = require("../saveState");
const { supabase } = require("../config");

function registerDataRoutes(app, deps = {}) {
  const loadState = deps.loadState || loadStateFromSupabase;
  const loadTheme = deps.loadTheme || loadThemeFromSupabase;
  const saveState = deps.saveState || saveStateToSupabase;
  const hasDb = deps.hasDb || (() => Boolean(supabase));

  // Monotonic optimistic-concurrency version persisted in app_settings.state_version
  // so server restarts never reset it, plus an in-process write queue so concurrent saves
  // never interleave.
  let stateVersion = null;
  let writeQueue = Promise.resolve();

  const ensureVersion = async () => {
    if (stateVersion != null) return stateVersion;
    try {
      const loaded = await loadState();
      stateVersion = Math.max(1, Math.floor(Number(loaded?.stateVersion) || 1));
    } catch {
      stateVersion = 1;
    }
    return stateVersion;
  };

  const runSerializedWrite = (fn) => {
    const next = writeQueue.then(fn, fn);
    writeQueue = next.then(() => {}, () => {});
    return next;
  };

  app.get("/data/theme", async (req, res) => {
    try {
      const theme = await loadTheme();
      res.json(theme);
    } catch (err) {
      console.error("GET /data/theme error:", err.message);
      res.status(500).json({ error: err.message });
    }
  });

  app.get("/data", async (req, res) => {
    try {
      const state = await loadState();
      const loadedVersion = Number(state?.stateVersion);
      if (Number.isFinite(loadedVersion) && loadedVersion >= 1) {
        stateVersion = stateVersion == null ? loadedVersion : Math.max(stateVersion, loadedVersion);
      } else if (stateVersion == null) {
        stateVersion = 1;
      }
      res.set("Cache-Control", "no-store");
      res.json({ ...state, stateVersion });
    } catch (err) {
      console.error("GET /data error:", err.message);
      res.status(500).json({ error: err.message });
    }
  });

  app.post("/data", async (req, res) => {
    try {
      if (!hasDb()) {
        throw new Error("Supabase client not configured.");
      }

      const clientVersionRaw = req.get("x-pc-trader-version");
      let clientVersion = null;
      if (clientVersionRaw !== undefined && clientVersionRaw !== "") {
        clientVersion = Number(clientVersionRaw);
        if (!Number.isInteger(clientVersion) || clientVersion < 1) {
          return res.status(400).json({ error: "Invalid x-pc-trader-version header." });
        }
      }

      const result = await runSerializedWrite(async () => {
        const currentVersion = await ensureVersion();
        if (clientVersion != null && clientVersion < currentVersion) {
          return {
            status: 409,
            body: {
              error: "Another device saved newer changes. Refresh to avoid overwriting them.",
              code: "STALE_STATE",
              stateVersion: currentVersion,
            },
          };
        }

        const saved = await saveState(req.body, {
          intent: req.get("x-pc-trader-intent"),
        });

        const returnedVersion = Number(saved?.stateVersion);
        stateVersion = Number.isFinite(returnedVersion) && returnedVersion > currentVersion
          ? returnedVersion
          : currentVersion + 1;
        console.log("POST /data saved successfully");
        return { status: 200, body: { ok: true, stateVersion } };
      });

      return res.status(result.status).json(result.body);
    } catch (err) {
      console.error("POST /data failed:", err.message);
      res.status(500).json({ error: err.message });
    }
  });

  app.get("/health", (req, res) => {
    res.json({ ok: true });
  });
}

module.exports = { registerDataRoutes };
