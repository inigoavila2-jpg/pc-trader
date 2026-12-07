const assert = require("node:assert/strict");
const test = require("node:test");
const JSZip = require("jszip");
const { buildFullBackup, TABLES } = require("./backup");

const JPG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]);
const parts = [1, 2, 3, 4, 5].map((n) => ({ id: `p${n}`, name: `Part ${n}`, photo_record_id: n === 1 ? "a.jpg" : n === 2 ? "gone.jpg" : null }));
const rowsByTable = { parts, bundles: [{ id: "b1", photo_record_id: "bad.jpg" }], chat_messages: [{ id: "m1", role: "user", content: "hi" }] };

function fakeSupabase({ failTable } = {}) {
  return {
    from: (table) => {
      const q = { select: () => q, order: () => q,
        range: (a, b) => Promise.resolve(table === failTable ? { data: null, error: { message: "permission denied" } } : { data: (rowsByTable[table] || []).slice(a, b + 1), error: null }) };
      return q;
    },
    storage: { from: () => ({
      list: (_p, { limit, offset }) => Promise.resolve({ error: null, data: [{ name: "a.jpg", id: "1" }, { name: "bad.jpg", id: "2" }, { name: "sub", id: null }, { name: "orphan.jpg", id: "3" }].slice(offset, offset + limit) }),
      download: (name) => Promise.resolve(name === "bad.jpg" ? { data: null, error: { message: "nope" } } : { data: new Blob([JPG]), error: null }),
    }) },
  };
}
const loadState = async () => ({ parts, bundles: [], builds: [], sales: [], expenses: [], transactions: [], businessCash: 100 });
const run = (opts = {}) => buildFullBackup({ supabase: fakeSupabase(opts), bucket: "photos", loadState, pageSize: 2 });

test("zip holds app data, every table, every photo, a manifest and a README", async () => {
  const { buffer, summary } = await run();
  const zip = await JSZip.loadAsync(buffer);
  assert.ok(zip.file("pc-trader-backup.json") && zip.file("manifest.json") && zip.file("README.txt"));
  for (const [table] of TABLES) assert.ok(zip.file(`database/${table}.json`), `missing database/${table}.json`);
  assert.deepEqual(Buffer.from(await zip.file("photos/a.jpg").async("uint8array")), JPG);
  assert.ok(zip.file("photos/orphan.jpg"), "photos nobody points at are still kept");
  assert.equal(zip.file("photos/sub"), null, "folder entries are not treated as photos");
  assert.equal(JSON.parse(await zip.file("pc-trader-backup.json").async("string")).version, 1);
  assert.equal(summary.photos, 2);
});

test("reads every row of a table across pages", async () => {
  const { buffer, summary } = await run();
  const zip = await JSZip.loadAsync(buffer);
  assert.equal(JSON.parse(await zip.file("database/parts.json").async("string")).length, 5);
  assert.equal(summary.rows.parts, 5);
  assert.equal(summary.rows.chat_messages, 1);
});

test("reports a photo that cannot be downloaded", async () => {
  const { buffer, summary } = await run();
  assert.equal(summary.photosFailed, 1);
  const manifest = JSON.parse(await (await JSZip.loadAsync(buffer)).file("manifest.json").async("string"));
  assert.deepEqual(manifest.photosFailedToDownload.map((p) => p.name), ["bad.jpg"]);
});

test("lists photos referenced by the database but missing in storage", async () => {
  const { summary } = await run();
  assert.deepEqual(summary.photosMissingFromStorage, ["gone.jpg"]);
});

test("fails the backup when a database table cannot be read", async () => {
  await assert.rejects(run({ failTable: "sales" }), /Could not read sales: permission denied/);
});
