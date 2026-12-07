import assert from "node:assert/strict";
import test from "node:test";
import { createServer } from "vite";
import JSZip from "jszip";

const vite = await createServer({ appType: "custom", server: { middlewareMode: true }, logLevel: "silent" });
const { readBackupArchive } = await vite.ssrLoadModule("/src/data/backups.js");
test.after(() => vite.close());

test("imports a valid backup archive larger than the data-only limit", async () => {
  const zip = new JSZip();
  zip.file("pc-trader-backup.json", JSON.stringify({
    version: 1,
    createdAt: "2026-12-07T00:00:00.000Z",
    state: { parts: [], bundles: [], builds: [], sales: [], expenses: [], transactions: [], businessCash: 100 },
  }));
  const buffer = Buffer.from(await zip.generateAsync({ type: "nodebuffer" }));
  Object.assign(buffer, { name: "pc-trader-full-backup.zip", size: 40 * 1024 * 1024 });

  const backup = await readBackupArchive(buffer);

  assert.equal(backup.state.businessCash, 100);
});
