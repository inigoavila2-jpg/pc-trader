import assert from "node:assert/strict";
import test from "node:test";
import { createServer } from "vite";

const vite = await createServer({ appType: "custom", server: { middlewareMode: true }, logLevel: "silent" });
const { isRealPcBuild, saleLaneOf, summarizeProfitByLane } = await vite.ssrLoadModule("/src/data/saleLanes.js");
test.after(() => vite.close());

test("classifies real PC builds, loose/grouped PC parts, and phones/vehicles separately", () => {
  const customCats = [{ name: "Iphone", domain: "general" }];
  const parts = [
    { id: "p_gpu", name: "RTX 3080", category: "GPU" },
    { id: "p_phone", name: "Iphone 15 pro max", category: "Iphone" },
    { id: "p_s25", name: "Samsung Galaxy S25 Ultra", category: "Other" },
  ];

  const pcBuild = {
    id: "s1", buildId: "b1", name: "Oct build 1", salePrice: 30000, cost: 12538, profit: 17462,
    buildPartsSnapshot: [{ id: "c1", category: "CPU" }, { id: "m1", category: "Motherboard" }],
  };
  const caseLot = {
    id: "s2", buildId: "b2", name: "Cases", salePrice: 2400, cost: 2015, profit: 385,
    buildPartsSnapshot: [{ id: "k1", category: "Case" }, { id: "k2", category: "Case" }],
  };
  const scooter = {
    id: "s3", buildId: "b3", name: "Click 150 v1", salePrice: 30000, cost: 23498, profit: 6502,
    buildPartsSnapshot: [{ id: "v1", category: "Other" }],
  };
  const gpuSale = { id: "s4", partId: "p_gpu", name: "RTX 3080", salePrice: 24000, cost: 16100, profit: 7900 };
  const phoneSale = { id: "s5", partId: "p_phone", name: "Iphone 15 pro max", salePrice: 31500, cost: 28250, profit: 3250 };
  const s25Sale = { id: "s6", partId: "p_s25", name: "Samsung Galaxy S25 Ultra", salePrice: 39000, cost: 30000, profit: 9000 };

  assert.equal(isRealPcBuild(pcBuild, [], parts), true);
  assert.equal(isRealPcBuild(caseLot, [], parts), false);
  assert.equal(isRealPcBuild(scooter, [], parts), false);

  assert.equal(saleLaneOf(pcBuild, [], parts, customCats), "pc_build");
  assert.equal(saleLaneOf(caseLot, [], parts, customCats), "pc_part");
  assert.equal(saleLaneOf(scooter, [], parts, customCats), "general");
  assert.equal(saleLaneOf(gpuSale, [], parts, customCats), "pc_part");
  assert.equal(saleLaneOf(phoneSale, [], parts, customCats), "general");
  assert.equal(saleLaneOf(s25Sale, [], parts, customCats), "general");

  const summary = summarizeProfitByLane([pcBuild, caseLot, scooter, gpuSale, phoneSale, s25Sale], [], parts, customCats);
  assert.equal(summary.byKey.pc_build.count, 1);
  assert.equal(Math.round(summary.byKey.pc_build.avgProfit), 17462);
  assert.equal(summary.byKey.pc_part.count, 2);
  assert.equal(Math.round(summary.byKey.pc_part.avgProfit), Math.round((385 + 7900) / 2));
  assert.equal(summary.byKey.general.count, 3);
  assert.equal(Math.round(summary.byKey.general.avgProfit), Math.round((6502 + 3250 + 9000) / 3));
});
