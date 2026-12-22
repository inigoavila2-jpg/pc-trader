import assert from "node:assert/strict";
import test from "node:test";
import { createServer } from "vite";

const vite = await createServer({ appType: "custom", server: { middlewareMode: true }, logLevel: "silent" });
const { maxPayFor, buyAdvice, categoryHistory } = await vite.ssrLoadModule("/src/data/buyAdvice.js");
test.after(() => vite.close());

const parts = [{ id: "m1", category: "Monitor" }, { id: "g1", category: "GPU" }, { id: "g2", category: "GPU" }];
const sale = (id, partId, profit, extra = {}) => ({ id, partId, buildId: null, profit, salePrice: 100 + profit, cost: 100, ...extra });
const sales = [sale("s1", "m1", -1800), sale("s2", "g1", 400), sale("s3", "g2", 300, { returned: true, returnKind: "customer", returnCost: 250 }),
  sale("s4", "g2", -50, { deleted: true })];

test("max price to pay: what it is worth divided by (1 + target margin)", () => {
  assert.equal(maxPayFor(13000, 30), 10000);
  assert.equal(maxPayFor(13000, 0), 13000);
  assert.equal(maxPayFor(0, 30), 0);
});

test("a price within the limit shows the expected profit", () => {
  const a = buyAdvice({ worth: 13000, paid: 9000, targetMargin: 30, categories: [], sales: [], parts: [] });
  assert.deepEqual([a.maxPay, a.status, a.expectedProfit, a.underBy], [10000, "ok", 4000, 1000]);
  assert.equal(Math.round(a.expectedMarginPct), 44);
});

test("a price over the limit says by how much and what you would earn instead", () => {
  const a = buyAdvice({ worth: 13000, paid: 12000, targetMargin: 30, categories: [], sales: [], parts: [] });
  assert.deepEqual([a.status, a.overBy, a.expectedProfit], ["over", 2000, 1000]);
  assert.equal(Math.round(a.expectedMarginPct), 8);
});

test("no price typed yet gives only the limit", () => {
  assert.equal(buyAdvice({ worth: 13000, paid: 0, targetMargin: 30, categories: [], sales: [], parts: [] }).status, "none");
});

test("categories where you lost money, or had customer returns, produce warnings", () => {
  const h = categoryHistory(sales, parts);
  assert.deepEqual([h.Monitor.lossCount, h.Monitor.lossTotal], [1, 1800]);
  assert.deepEqual([h.GPU.returnCount, h.GPU.returnCost, h.GPU.lossCount], [1, 250, 0]);
  const a = buyAdvice({ worth: 5000, paid: 3000, targetMargin: 30, categories: ["Monitor", "GPU", "RAM", "Monitor"], sales, parts });
  assert.deepEqual(a.warnings.map((w) => w.category), ["Monitor", "GPU"]); // RAM has no history; Monitor listed once
});
