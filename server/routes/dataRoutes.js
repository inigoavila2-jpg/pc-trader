const { loadStateFromSupabase, loadThemeFromSupabase } = require("../loadState");
const { saveStateToSupabase } = require("../saveState");
const { supabase } = require("../config");

function registerDataRoutes(app, deps = {}) {
  const loadState = deps.loadState || loadStateFromSupabase;
  const loadTheme = deps.loadTheme || loadThemeFromSupabase;
  const saveState = deps.saveState || saveStateToSupabase;
  const hasDb = deps.hasDb || (() => Boolean(supabase));

  // Monotonic optimistic-concurrency version prevents an older open tab on another device
  // from silently overwriting newer edits.
  let stateVersion = 1;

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
      if (clientVersionRaw !== undefined && clientVersionRaw !== "") {
        const clientVersion = Number(clientVersionRaw);
        if (Number.isFinite(clientVersion) && clientVersion < stateVersion) {
          return res.status(409).json({
            error: "Another device saved newer changes. Refresh to avoid overwriting them.",
            code: "STALE_STATE",
            stateVersion,
          });
        }
      }

      await saveState(req.body, {
        intent: req.get("x-pc-trader-intent"),
      });

      stateVersion += 1;
      console.log("POST /data saved successfully");
      res.json({ ok: true, stateVersion });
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
