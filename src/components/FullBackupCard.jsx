import { useState } from "react";

import { DatabaseBackup } from "lucide-react";
import { downloadFullBackup } from "../data/backups.js";
import { useTheme } from "./theme.js";
import { Btn } from "./Btn.jsx";

const pad = (n) => String(n).padStart(2, "0");
const stamp = (date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}-${pad(date.getHours())}${pad(date.getMinutes())}`;

export function FullBackupCard({ toast }) {
  const t = useTheme();
  const [busy, setBusy] = useState(false);

  const run = async () => {
    setBusy(true);
    try {
      const { blob, summary } = await downloadFullBackup();
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `pc-trader-full-backup-${stamp(new Date())}.zip`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 60000);
      const problems = (summary.photosFailed || 0) + (summary.photosMissingFromStorage || 0);
      toast(`Full backup downloaded: ${summary.photos} photos, ${(blob.size / 1048576).toFixed(1)} MB.` +
        (problems ? ` ${problems} photo problem(s) are listed in manifest.json inside the ZIP.` : ""), problems ? "error" : "success");
    } catch (error) {
      toast(`Full backup failed: ${error.message}`, "error");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div style={{ border: `1px solid ${t.accentSoftBorder}`, background: t.accentSoft, borderRadius: 11, padding: "14px", marginBottom: 14 }}>
      <div style={{ fontSize: 13.5, fontWeight: 700, color: t.text }}>Full backup: everything in one ZIP</div>
      <div style={{ fontSize: 12, color: t.textMuted, lineHeight: 1.5, margin: "4px 0 10px" }}>
        Your whole database (every table, chat history included) and every photo. Keep a copy somewhere safe, like Google Drive.
        You can restore the data from it below.
      </div>
      <Btn icon={DatabaseBackup} disabled={busy} onClick={run}>
        {busy ? "Preparing… this can take a minute" : "Download everything (with photos)"}
      </Btn>
    </div>
  );
}
