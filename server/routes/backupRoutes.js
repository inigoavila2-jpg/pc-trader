const { supabase, STORAGE_BUCKET } = require("../config");
const { loadStateFromSupabase } = require("../loadState");
const { buildFullBackup } = require("../backup");

let running = false;

function registerBackupRoutes(app) {
  app.get("/backup", async (req, res) => {
    if (!supabase) return res.status(500).json({ error: "Supabase is not configured" });
    if (running) return res.status(429).json({ error: "A backup is already being prepared. Wait a minute and try again." });
    running = true;
    try {
      const { stream, summary } = await buildFullBackup({
        supabase,
        bucket: STORAGE_BUCKET,
        loadState: loadStateFromSupabase,
        stream: true,
      });
      const { rows, ...counts } = summary;
      res.set({
        "Content-Type": "application/zip",
        "Cache-Control": "no-store",
        "Content-Disposition": `attachment; filename="pc-trader-full-backup-${summary.createdAt.slice(0, 10)}.zip"`,
        "X-Backup-Summary": JSON.stringify({
          ...counts,
          photosMissingFromStorage: counts.photosMissingFromStorage.length,
        }),
      });
      await new Promise((resolve, reject) => {
        stream.on("error", reject);
        res.on("finish", resolve);
        res.on("close", resolve);
        stream.pipe(res);
      });
    } catch (err) {
      console.error("Full backup failed:", err.message);
      res.status(500).json({ error: err.message });
    } finally {
      running = false;
    }
  });
}

module.exports = { registerBackupRoutes };
