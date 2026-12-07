const assert = require("node:assert/strict");
const test = require("node:test");

// Fake Supabase: records inserts, and can pretend the new expenses.category column is missing.
let categoryColumnExists = true;
let existingRowCounts = {};
let existingRowIds = {};
let calls = [];
let deletedTables = [];
const fakeSupabase = {
  from: (table) => ({
    select: () => ({
      range: (start, end) => Promise.resolve({
        count: existingRowCounts[table] || 0,
        data: (existingRowIds[table] || []).slice(start, end + 1),
        error: null,
      }),
    }),
    delete: () => ({ not: () => {
      deletedTables.push(table);
      return Promise.resolve({ error: null });
    } }),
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
const reset = (exists, rowCounts = {}) => {
  categoryColumnExists = exists;
  existingRowCounts = rowCounts;
  existingRowIds = Object.fromEntries(
    Object.entries(rowCounts).map(([table, count]) => [
      table,
      Array.from({ length: count }, (_, index) => ({ id: `${table}-${index}` })),
    ])
  );
  calls = [];
  deletedTables = [];
  delete process.env.FAKE_ERR;
};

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

test("refuses an empty financial snapshot before deleting saved rows", async () => {
  reset(true, { sales: 41, expenses: 49, transactions: 220 });
  await assert.rejects(
    saveStateToSupabase({ sales: [], expenses: [], transactions: [] }),
    /Refusing to overwrite existing sales with fewer rows/
  );
  assert.deepEqual(deletedTables, []);
});

test("refuses a partial stale sales snapshot before deleting saved rows", async () => {
  reset(true, { sales: 41, expenses: 49, transactions: 220 });
  await assert.rejects(
    saveStateToSupabase({
      sales: [{ id: "s1" }],
      expenses: [{ id: "e1" }],
      transactions: [{ id: "t1" }],
    }, { intent: "DELETE_EXPENSE" }),
    /Refusing to overwrite existing sales with fewer rows/
  );
  assert.deepEqual(deletedTables, []);
});

test("refuses same-count snapshots that replace saved financial records", async () => {
  reset(true, { sales: 1 });
  await assert.rejects(
    saveStateToSupabase({
      sales: [{ id: "replacement" }],
      expenses: [],
      transactions: [],
    }),
    /Refusing to overwrite existing sales with missing rows/
  );
  assert.deepEqual(deletedTables, []);
});

test("checks saved financial IDs across REST pages", async () => {
  reset(true, { sales: 1001 });
  const sales = Array.from({ length: 1000 }, (_, index) => ({ id: `sales-${index}` }));
  await assert.rejects(
    saveStateToSupabase({ sales, expenses: [], transactions: [] }),
    /Refusing to overwrite existing sales with fewer rows/
  );
  assert.deepEqual(deletedTables, []);
});

test("explicit clear-all intent may empty financial tables", async () => {
  reset(true, { sales: 41, expenses: 49, transactions: 220 });
  await saveStateToSupabase(
    { sales: [], expenses: [], transactions: [] },
    { intent: "CLEAR_ALL_DATA" }
  );
  assert.deepEqual(
    deletedTables.filter((table) => ["sales", "expenses", "transactions"].includes(table)).sort(),
    ["expenses", "sales", "transactions"]
  );
});

test("deleting the last expense may empty expenses and transactions", async () => {
  reset(true, { sales: 1, expenses: 1, transactions: 1 });
  await saveStateToSupabase(
    { sales: [{ id: "sales-0" }], expenses: [], transactions: [] },
    { intent: "DELETE_EXPENSE" }
  );
  assert.deepEqual(
    deletedTables.filter((table) => ["sales", "expenses", "transactions"].includes(table)).sort(),
    ["expenses", "sales", "transactions"]
  );
});

test("one expense deletion cannot authorize dropping multiple financial rows", async () => {
  reset(true, { sales: 1, expenses: 3, transactions: 3 });
  await assert.rejects(
    saveStateToSupabase(
      { sales: [{ id: "sales-0" }], expenses: [], transactions: [] },
      { intent: "DELETE_EXPENSE" }
    ),
    /Refusing to overwrite existing expenses with fewer rows/
  );
  assert.deepEqual(deletedTables, []);
});

test("category is read back from the database row", () => {
  assert.equal(mapExpenseRow({ id: "e1", category: "Food" }).category, "Food");
  assert.equal(mapExpenseRow({ id: "e2" }).category, "");
});
