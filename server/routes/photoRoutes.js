const crypto = require("crypto");
const { upload, supabase, STORAGE_BUCKET, ensureStorageBucketExists } = require("../config");

const ALLOWED_EXT_BY_MIME = {
  "image/jpeg": ".jpg",
  "image/png": ".png",
  "image/webp": ".webp",
  "image/gif": ".gif",
};
const VALID_RECORD_ID_RE = /^[a-zA-Z0-9._-]+$/;

function registerPhotoRoutes(app) {
  app.post("/photo", (req, res, next) => {
    upload.single("photo")(req, res, (err) => {
      if (err) return res.status(400).json({ error: err.message });
      return next();
    });
  }, async (req, res) => {
    try {
      if (!req.file) {
        return res.status(400).json({ error: "No file uploaded" });
      }
      if (!supabase) {
        return res.status(500).json({ error: "Supabase is not configured" });
      }

      const ext = ALLOWED_EXT_BY_MIME[req.file.mimetype];
      if (!ext) {
        return res.status(400).json({ error: "Only JPEG, PNG, WebP, and GIF images are allowed." });
      }

      await ensureStorageBucketExists();

      const base = (req.file.originalname || "photo")
        .replace(/\.[^.]+$/, "")
        .replace(/[^a-zA-Z0-9._-]/g, "-")
        .slice(0, 60) || "photo";

      const rand = crypto.randomBytes(6).toString("hex");
      const fileName = `${Date.now()}-${rand}-${base}${ext}`;

      const { error } = await supabase.storage
        .from(STORAGE_BUCKET)
        .upload(fileName, req.file.buffer, {
          contentType: req.file.mimetype,
          upsert: false,
        });

      if (error) {
        throw new Error(error.message);
      }

      const { data } = supabase.storage
        .from(STORAGE_BUCKET)
        .getPublicUrl(fileName);

      res.json({
        url: data.publicUrl,
        recordId: fileName,
      });
    } catch (err) {
      console.error("Photo upload failed:", err.message);
      res.status(500).json({ error: err.message });
    }
  });

  app.delete("/photo/:recordId", async (req, res) => {
    try {
      if (!supabase) {
        return res.status(500).json({ error: "Supabase is not configured" });
      }

      const recordId = String(req.params.recordId || "");
      if (!VALID_RECORD_ID_RE.test(recordId) || recordId.includes("..")) {
        return res.status(400).json({ ok: false, error: "Invalid photo record ID" });
      }

      const { error } = await supabase.storage
        .from(STORAGE_BUCKET)
        .remove([recordId]);

      if (error) {
        throw new Error(error.message);
      }

      res.json({ ok: true });
    } catch (err) {
      console.error("Photo deletion failed:", err.message);
      res.status(500).json({ ok: false, error: err.message });
    }
  });
}

module.exports = { registerPhotoRoutes };
