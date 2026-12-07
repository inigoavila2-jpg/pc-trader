const assert = require("node:assert/strict");
const test = require("node:test");

// Fake Supabase: records inserts, and can pretend the new expenses.category column is missing.
let categoryColumnExists = true;
let calls = [];
const fakeSupabase = {
  from: (table) => ({
    delete: () => ({ not: () => Promise.resolve({ error: null }) }),
    upsert: () => Promise.resolve({ error: null }),
    insert: (rows) => {
      calls.push([table, rows]);
      if (table === "expenses" && process.env.FAKE_ERR) return Promise.resolve({ error: { message: process.env.FAKE_ERR } });
      if (table === "expenses" && !categoryColumnExists && rows.some((r) => "category" in r))
        return Promise.resolve({ error: { message: "Could not find the 'category' column of 'expenses' in the schema cache" } });
      return Promise.resolve({ error: null });
    },
  }),
};
const configPath = require.resolve("./config");
require.cache[configPath] = { id: configPath, filename: configPath, loaded: true, exports: { supabase: fakeSupabase } };
const { saveStateToSupabase } = require("./saveState");
const { mapExpenseRow } = require("./stateMappers");

const state = { expenses: [{ id: "e1", type: "business", wallet: "business", account: "bank", amount: 150, description: "Jeepney", date: "2026-12-06", category: "Transport" }] };
const expenseInserts = () => calls.filter(([t]) => t === "expenses").map(([, rows]) => rows);
const reset = (exists) => { categoryColumnExists = exists; calls = []; delete process.env.FAKE_ERR; };

test("saves the expense category", async () => {
  reset(true);
  await saveStateToSupabase(state);
  assert.deepEqual(expenseInserts().map((r) => r[0].category), ["Transport"]);
});

test("column not added yet: expenses are still saved, just without category, instead of being lost", async () => {
  reset(false);
  await saveStateToSupabase(state);
  const inserts = expenseInserts();
  assert.equal(inserts.length, 2);
  assert.equal("category" in inserts[1][0], false);
  assert.equal(inserts[1][0].description, "Jeepney");
});

test("other expense save errors still fail loudly", async () => {
  reset(true);
  process.env.FAKE_ERR = "boom";
  await assert.rejects(saveStateToSupabase(state), /Save expenses failed: boom/);
});

test("category is read back from the database row", () => {
  assert.equal(mapExpenseRow({ id: "e1", category: "Food" }).category, "Food");
  assert.equal(mapExpenseRow({ id: "e2" }).category, "");
});
