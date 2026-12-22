import assert from "node:assert/strict";
import test from "node:test";
import { createServer } from "vite";

const vite = await createServer({ appType: "custom", server: { middlewareMode: true }, logLevel: "silent" });
const { buildRecord, planBuilds, plannedBuildFor } = await vite.ssrLoadModule("/src/data/buildPlanner.js");
test.after(() => vite.close());

const p = (id, category, marketValue, allocatedCost, status = "available") => ({ id, name: id, category, marketValue, allocatedCost, status });
const soldBuild = (id, salePrice, partsValue, extra = {}) => ({ id: "s" + id, buildId: id, name: id, salePrice, cost: 100, profit: salePrice - 100,
  buildPartsSnapshot: [{ id: id + "p", marketValue: partsValue, allocatedCost: 100 }], ...extra });

test("track record: builds sold for 20% more than their parts, ignoring returned ones", () => {
  const sales = [soldBuild("a", 12000, 10000), soldBuild("b", 24000, 20000), soldBuild("c", 6000, 5000),
    soldBuild("d", 1, 1000, { returned: true }), { id: "s9", partId: "x", salePrice: 5, profit: 5 }];
  const r = buildRecord(sales, [], []);
  assert.equal(r.n, 3);
  assert.equal(r.wins, 3);
  assert.equal(r.ratio.toFixed(2), "1.20");
  assert.equal(Math.round(r.avgUplift), 2333); // (2000 + 4000 + 1000) / 3
});

const stock = [
  p("cpu1", "CPU", 5000, 3000), p("cpu2", "CPU", 2000, 1000), p("cpu3", "CPU", 900, 500),
  p("mb1", "Motherboard", 3000, 2000), p("mb2", "Motherboard", 1500, 900),
  p("ram1", "RAM", 1200, 700), p("ram2", "RAM", 800, 400), p("ram3", "RAM", 700, 300),
  p("psu1", "PSU", 1000, 600), p("psu2", "PSU", 600, 300), p("case1", "Case", 900, 500), p("case2", "Case", 400, 200),
  p("gpu1", "GPU", 6000, 4000), p("other1", "Other", 100, 50), p("sold1", "CPU", 9999, 1, "sold"),
];

test("planner builds as many sets as the scarcest essential part allows, matching high with high", () => {
  const plan = planBuilds(stock, { n: 3, ratio: 1.2 });
  assert.equal(plan.sets.length, 2);                      // only 2 motherboards, 2 PSUs, 2 cases...
  assert.deepEqual(plan.limiting.category, "Motherboard");
  const first = plan.sets[0];
  assert.deepEqual(first.parts.map((x) => x.id).sort(), ["case1", "cpu1", "gpu1", "mb1", "psu1", "ram1"].sort());
  assert.equal(first.partsValue, 17100);
  assert.equal(first.expectedPrice, 20520);               // 17100 x 1.2
  assert.equal(first.extra, 3420);
  assert.equal(first.cost, 10800);
  assert.deepEqual([first.profitAsBuild, first.profitSeparately], [9720, 6300]);
  assert.equal(plan.sets[1].parts.some((x) => x.category === "GPU"), false); // only one GPU in stock
  assert.equal(plan.sets.flatMap((s) => s.parts).some((x) => x.id === "sold1"), false);
});

test("with fewer than 3 sold builds the planner does not claim an uplift", () => {
  const plan = planBuilds(stock, { n: 2, ratio: 1.4 });
  assert.equal(plan.basedOnHistory, false);
  assert.equal(plan.sets[0].extra, 0);
});

test("nothing to plan when an essential part is missing", () => {
  const plan = planBuilds(stock.filter((x) => x.category !== "Case"), { n: 5, ratio: 1.1 });
  assert.deepEqual([plan.sets.length, plan.limiting.category], [0, "Case"]);
});

test("an existing unsold build shows what it should sell for versus its parts separately", () => {
  const parts = [p("a", "CPU", 1000, 600, "in_build"), p("b", "GPU", 2000, 1400, "in_build")];
  const r = plannedBuildFor({ id: "bd", partIds: ["a", "b"] }, parts, { n: 4, ratio: 1.15 });
  assert.deepEqual([r.partsValue, r.expectedPrice, r.extra], [3000, 3450, 450]);
});
