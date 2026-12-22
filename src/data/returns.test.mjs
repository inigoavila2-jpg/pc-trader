import assert from "node:assert/strict";
import test from "node:test";
import { createServer } from "vite";

const vite = await createServer({ appType: "custom", server: { middlewareMode: true }, logLevel: "silent" });
const { returnKindOf, summarizeReturns } = await vite.ssrLoadModule("/src/data/returns.js");
const { salesReducer } = await vite.ssrLoadModule("/src/data/salesReducer.js");
test.after(() => vite.close());

const part = (id, category, source = "Bundle #001 — FB Juan") => ({ id, name: id, category, source, status: "sold", history: [] });
const sale = (id, partId, extra = {}) => ({ id, partId, buildId: null, name: `Sale ${id}`, cost: 100, salePrice: 150, profit: 50, paymentAccount: "bank", ...extra });
const base = (sales, parts = []) => ({ businessCash: 1000, cashOnHand: 0, sales, parts, builds: [], expenses: [], transactions: [] });

test("older returns are sorted by their reason text; unknown ones stay unsorted", () => {
  const r = (returnReason, extra = {}) => ({ returned: true, returnReason, ...extra });
  assert.equal(returnKindOf(r("Incorrect sale entry")), "mistake");
  assert.equal(returnKindOf(r("Buyer cancelled")), "customer");
  assert.equal(returnKindOf(r("Product returned")), "customer");
  assert.equal(returnKindOf(r("")), "");
  assert.equal(returnKindOf(r("Other")), "");
  assert.equal(returnKindOf(r("Incorrect sale entry", { returnKind: "customer" })), "customer"); // an explicit choice wins
  assert.equal(returnKindOf({ returned: false, returnKind: "mistake" }), "");
});

test("summarizeReturns separates mistakes from customer returns and ranks where returns come from", () => {
  const parts = [part("g1", "GPU"), part("g2", "GPU"), part("r1", "RAM", "Direct purchase")];
  const sales = [
    sale("s1", "g1"), sale("s2", "r1"),                                                                   // completed
    sale("x1", "g2", { returned: true, returnKind: "customer", returnReason: "Defective / not working", returnCost: 500, returnedAt: "Dec 5, 2026" }),
    sale("x2", "g2", { returned: true, returnReason: "Incorrect sale entry" }),                           // legacy mistake
    sale("x3", "r1", { returned: true, returnReason: "" }),                                               // unsorted
    sale("x4", "g1", { returned: true, returnKind: "customer", returnCost: 100, deleted: true }),         // deleted: ignored
    { ...sale("b1", null, { buildId: "bd1", returned: true, returnKind: "customer", returnCost: 0 }) },
  ];
  const s = summarizeReturns(sales, parts);
  assert.equal(s.completed, 2);
  assert.deepEqual([s.customer.count, s.customer.cost, s.mistakes], [2, 500, 1]);
  assert.deepEqual(s.unsorted.map((x) => x.id), ["x3"]);
  assert.deepEqual(s.customer.byCategory.map((c) => [c.name, c.count]), [["GPU", 1], ["Build", 1]]);
  assert.deepEqual(s.customer.bySeller.map((c) => [c.name, c.count]), [["FB Juan", 1]]);
  assert.equal(Math.round(s.customer.rate * 100), 50); // 2 customer returns out of 2 completed + 2 returns
});

test("UNDO_SALE as a mistake costs nothing and is labelled a mistake", () => {
  const s0 = base([sale("s1", "p1")], [part("p1", "GPU")]);
  const s = salesReducer(s0, { type: "UNDO_SALE", saleId: "s1", kind: "mistake", reason: "Incorrect sale entry", returnCost: 999 });
  assert.deepEqual([s.sales[0].returned, s.sales[0].returnKind, s.sales[0].returnCost || 0], [true, "mistake", 0]);
  assert.equal(s.expenses.length, 0);
  assert.equal(s.businessCash, 850); // the sale's cash is reversed
});

test("UNDO_SALE as a customer return records the reason and books its cost as a Returns expense", () => {
  const s0 = base([sale("s1", "p1")], [part("p1", "GPU")]);
  const s = salesReducer(s0, { type: "UNDO_SALE", saleId: "s1", kind: "customer", reason: "Defective / not working", returnCost: 200 });
  const x = s.sales[0];
  assert.deepEqual([x.returnKind, x.returnReason, x.returnCost], ["customer", "Defective / not working", 200]);
  assert.deepEqual([s.expenses[0].category, s.expenses[0].amount, s.expenses[0].account], ["Returns", 200, "bank"]);
  assert.equal(s.transactions.filter((t) => t.type === "EXPENSE").length, 1);
  assert.equal(s.businessCash, 650); // -150 reversed sale, -200 return cost
});

test("CLASSIFY_RETURN sorts an unsorted return once, and books its cost once", () => {
  const unsorted = sale("x3", "p1", { returned: true, returnReason: "" });
  const s0 = base([unsorted], [part("p1", "GPU")]);
  const s1 = salesReducer(s0, { type: "CLASSIFY_RETURN", saleId: "x3", kind: "customer", reason: "Not as described", returnCost: 300 });
  assert.deepEqual([s1.sales[0].returnKind, s1.sales[0].returnCost, s1.expenses.length, s1.businessCash], ["customer", 300, 1, 700]);
  const s2 = salesReducer(s1, { type: "CLASSIFY_RETURN", saleId: "x3", kind: "mistake" });
  assert.equal(s2, s1, "an already sorted return is left alone");
  assert.equal(salesReducer(base([sale("s9", "p1")]), { type: "CLASSIFY_RETURN", saleId: "s9", kind: "mistake" }).sales[0].returnKind, undefined, "completed sales are not touched");
});
