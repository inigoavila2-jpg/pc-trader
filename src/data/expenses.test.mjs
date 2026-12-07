import assert from "node:assert/strict";
import test from "node:test";
import { createServer } from "vite";

const vite = await createServer({ appType: "custom", server: { middlewareMode: true }, logLevel: "silent" });
const { financeReducer } = await vite.ssrLoadModule("/src/data/financeReducer.js");
const { parseAppDate } = await vite.ssrLoadModule("/src/data/model.js");
const { summarizeSpending, periodRange } = await vite.ssrLoadModule("/src/data/spending.js");
test.after(() => vite.close());

const start = () => ({ businessCash: 1000, cashOnHand: 200, expenses: [], transactions: [] });
const add = (s, extra = {}) => financeReducer(s, { type: "ADD_EXPENSE", account: "bank", amount: 150, category: "Transport", date: "2026-12-06", ...extra });

test("ADD_EXPENSE stores category and date, and links the ledger row by id", () => {
  const s = add(start());
  const [e] = s.expenses;
  assert.equal(e.category, "Transport");
  assert.equal(parseAppDate(e.date).getDate(), 6);
  assert.equal(s.transactions[0].id, e.id);
  assert.equal(s.transactions[0].description, "Transport"); // no description typed -> falls back to category
  assert.equal(s.businessCash, 850);
});

test("EDIT_EXPENSE fixes amount, account and both balances", () => {
  const s0 = add(start());
  const s = financeReducer(s0, { type: "EDIT_EXPENSE", id: s0.expenses[0].id, amount: 200, account: "cash", category: "Food", description: "Lunch", date: "2026-12-05" });
  assert.equal(s.businessCash, 1000);
  assert.equal(s.cashOnHand, 0);
  assert.deepEqual([s.expenses[0].category, s.expenses[0].amount], ["Food", 200]);
  assert.deepEqual([s.transactions[0].amount, s.transactions[0].description], [200, "Lunch"]);
});

test("DELETE_EXPENSE refunds the account and removes expense + ledger row", () => {
  const s0 = add(start());
  const s = financeReducer(s0, { type: "DELETE_EXPENSE", id: s0.expenses[0].id });
  assert.deepEqual([s.expenses.length, s.transactions.length, s.businessCash], [0, 0, 1000]);
});

test("DELETE_EXPENSE finds the ledger row of an old expense that has a different id", () => {
  const legacy = { ...start(), businessCash: 850,
    expenses: [{ id: "old-e", type: "business", wallet: "business", account: "bank", amount: 150, description: "Gas", date: "2026-12-01" }],
    transactions: [{ id: "old-t", type: "EXPENSE", amount: 150, description: "Gas", wallet: "business", account: "bank", date: "2026-12-01" }] };
  const s = financeReducer(legacy, { type: "DELETE_EXPENSE", id: "old-e" });
  assert.deepEqual([s.expenses.length, s.transactions.length, s.businessCash], [0, 0, 1000]);
});

test("summarizeSpending: totals, categories, previous period, daily average", () => {
  const now = new Date(2026, 11, 9); // Wed 9 Dec 2026
  const x = (date, amount, category, extra = {}) => ({ id: date + amount, type: "business", wallet: "business", amount, date, category, ...extra });
  const list = [x("2026-12-08", 100, "Food"), x("2026-12-07", 350, "Transport"), x("2026-12-01", 200, "Food"),
    x("2026-12-09", 50, ""), x("2026-11-20", 400, "Transport"), x("2026-12-02", 999, "Other", { type: "personal_draw" })];
  const month = summarizeSpending(list, periodRange("month", now), now);
  assert.equal(month.total, 700);
  assert.deepEqual(month.categories.map((c) => [c.name, c.total]), [["Transport", 350], ["Food", 300], ["Uncategorised", 50]]);
  assert.equal(month.prevTotal, 400);
  assert.equal(Math.round(month.dailyAvg), 78); // 700 over 9 days so far
  const week = summarizeSpending(list, periodRange("week", now), now);
  assert.deepEqual([week.total, week.prevTotal], [500, 200]);
  const all = summarizeSpending(list, periodRange("all", now), now);
  assert.deepEqual([all.total, all.prevTotal], [1100, null]);
});
