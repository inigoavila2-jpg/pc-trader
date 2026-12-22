const assert = require("node:assert/strict");
const test = require("node:test");

// Fake Supabase that can pretend the new sales columns (return_kind, return_cost, returned_at) do not exist yet.
let columnsExist = true;
let calls = [];
const fakeSupabase = {
  from: (table) => ({
    select: () => ({ range: () => Promise.resolve({ count: 0, data: [], error: null }) }),
    delete: () => ({ not: () => Promise.resolve({ error: null }) }),
    upsert: () => Promise.resolve({ error: null }),
    insert: (rows) => {
      calls.push([table, rows]);
      if (table === "sales" && !columnsExist && rows.some((r) => "return_kind" in r))
        return Promise.resolve({ error: { message: "Could not find the 'return_kind' column of 'sales' in the schema cache" } });
      return Promise.resolve({ error: null });
    },
  }),
};
const configPath = require.resolve("./config");
require.cache[configPath] = { id: configPath, filename: configPath, loaded: true, exports: { supabase: fakeSupabase } };
const { saveStateToSupabase } = require("./saveState");
const { mapSaleRow } = require("./stateMappers");

const state = { sales: [{ id: "s1", partId: "p1", name: "GPU", cost: 100, salePrice: 150, profit: 50, date: "2026-12-01",
  returned: true, returnReason: "Defective / not working", returnKind: "customer", returnCost: 200, returnedAt: "2026-12-05" }] };
const salesInserts = () => calls.filter(([t]) => t === "sales").map(([, rows]) => rows);
const reset = (exists) => { columnsExist = exists; calls = []; };

test("saves how a sale was returned: kind, cost and date", async () => {
  reset(true);
  await saveStateToSupabase(state);
  const [row] = salesInserts()[0];
  assert.deepEqual([row.return_kind, row.return_cost, row.returned_at], ["customer", 200, "2026-12-05"]);
});

test("columns not added yet: sales are still saved without the new details, not lost", async () => {
  reset(false);
  await saveStateToSupabase(state);
  const inserts = salesInserts();
  assert.equal(inserts.length, 2);
  assert.equal("return_kind" in inserts[1][0], false);
  assert.deepEqual([inserts[1][0].name, inserts[1][0].return_reason], ["GPU", "Defective / not working"]);
});

test("the new details are read back from the database row", () => {
  const sale = mapSaleRow({ id: "s1", return_kind: "mistake", return_cost: "0", returned_at: "2026-12-05" });
  assert.deepEqual([sale.returnKind, sale.returnCost, sale.returnedAt], ["mistake", 0, "2026-12-05"]);
  assert.deepEqual([mapSaleRow({ id: "s2" }).returnKind, mapSaleRow({ id: "s2" }).returnedAt], ["", null]);
});
