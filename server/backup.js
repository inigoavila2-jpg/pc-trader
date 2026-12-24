const JSZip = require("jszip");

const TABLES = [
  ["app_settings", ["id"]], ["bundles", ["id"]], ["parts", ["id"]], ["builds", ["id"]],
  ["build_parts", ["build_id", "part_id"]], ["sales", ["id"]], ["expenses", ["id"]],
  ["transactions", ["id"]], ["quick_notes", ["id"]], ["custom_categories", ["id"]],
  ["part_history", ["id"]], ["chat_messages", ["id"]],
];

async function fetchAllRows(supabase, table, orderBy, pageSize) {
  const rows = [];
  for (let from = 0; ; from += pageSize) {
    let query = supabase.from(table).select("*");
    for (const column of orderBy) query = query.order(column);
    const { data, error } = await query.range(from, from + pageSize - 1);
    if (error) throw new Error(`Could not read ${table}: ${error.message}`);
    rows.push(...data);
    if (data.length < pageSize) return rows;
  }
}

async function listPhotoNames(supabase, bucket, pageSize) {
  const names = [];
  for (let offset = 0; ; offset += pageSize) {
    const { data, error } = await supabase.storage.from(bucket).list("", {
      limit: pageSize,
      offset,
      sortBy: { column: "name", order: "asc" },
    });
    if (error) throw new Error(`Could not list photos: ${error.message}`);
    for (const file of data) if (file.id) names.push(file.name);
    if (data.length < pageSize) return names;
  }
}

async function downloadPhotos(supabase, bucket, names, concurrency = 6) {
  const photos = [], failed = [];
  let next = 0;
  const worker = async () => {
    while (next < names.length) {
      const name = names[next++];
      try {
        const { data, error } = await supabase.storage.from(bucket).download(name);
        if (error || !data) throw new Error(error?.message || "empty response");
        photos.push({ name, bytes: Buffer.from(await data.arrayBuffer()) });
      } catch (err) {
        failed.push({ name, error: err.message });
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(concurrency, names.length) }, worker));
  return { photos: photos.sort((a, b) => a.name.localeCompare(b.name)), failed };
}

const README = `PC Trader full backup
=====================

pc-trader-backup.json   Your app data (parts, sales, expenses, ledger, settings...).
                        Restore it in the app: Settings > Backup history > "Restore from a downloaded ZIP".
database/*.json         The raw rows of every database table, exactly as stored. Includes chat history.
photos/                 Every photo file from storage, with its original file name.
manifest.json           What was backed up: row counts, photo counts, and anything that went wrong.

The in-app restore screen restores pc-trader-backup.json only; it does not restore raw database rows or photos.
Restore those separately if needed. Photos are stored by their original object name (photo_record_id in the data).
Keep a copy of this file somewhere safe, such as Google Drive.
`;

async function buildFullBackup({ supabase, bucket, loadState, pageSize = 1000, stream = false }) {
  const createdAt = new Date().toISOString();
  const state = await loadState();

  const tables = {};
  for (const [table, orderBy] of TABLES) tables[table] = await fetchAllRows(supabase, table, orderBy, pageSize);

  const names = await listPhotoNames(supabase, bucket, pageSize);
  const { photos, failed } = await downloadPhotos(supabase, bucket, names);
  const stored = new Set(names);
  const referenced = [...new Set(["parts", "bundles", "builds"].flatMap((table) =>
    tables[table].map((row) => row.photo_record_id).filter(Boolean)
  ))];
  const photosMissingFromStorage = referenced.filter((name) => !stored.has(name));
  const photoBytes = photos.reduce((sum, photo) => sum + photo.bytes.length, 0);
  const rows = Object.fromEntries(Object.entries(tables).map(([table, list]) => [table, list.length]));
  const manifest = { createdAt, rows, photos: photos.length, photoBytes, photosFailedToDownload: failed, photosMissingFromStorage };

  const zip = new JSZip();
  zip.file("pc-trader-backup.json", JSON.stringify({ version: 1, createdAt, state }, null, 2));
  for (const [table, list] of Object.entries(tables)) zip.file(`database/${table}.json`, JSON.stringify(list, null, 2));
  for (const photo of photos) zip.file(`photos/${photo.name}`, photo.bytes, { compression: "STORE" });
  zip.file("manifest.json", JSON.stringify(manifest, null, 2));
  zip.file("README.txt", README);

  const summary = {
    createdAt,
    rows,
    photos: photos.length,
    photoBytes,
    photosFailed: failed.length,
    photosMissingFromStorage,
  };

  if (stream) {
    return {
      stream: zip.generateNodeStream({ type: "nodebuffer", streamFiles: true, compression: "DEFLATE", compressionOptions: { level: 6 } }),
      summary,
    };
  }

  const buffer = await zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE", compressionOptions: { level: 6 } });
  return { buffer, summary };
}

module.exports = { buildFullBackup, TABLES };
