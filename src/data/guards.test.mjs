import test from "node:test";
import assert from "node:assert/strict";
import { reducer } from "./reducer.js";
import { initialState } from "./model.js";
import { handleNetWorthTool } from "../components/chat/tools/netWorth.js";
import { planBuilds } from "./buildPlanner.js";
import { summarizeProfitByLane, isRealPcBuild } from "./saleLanes.js";
import { summarizeReturns } from "./returns.js";

test("DELETE_BUILD on dissolved/sold build and DELETE_BUNDLE parts-too preserve sold and in_build parts", () => {
  const start = {
    ...initialState,
    bundles: [{ id: "bun1", name: "Lot 1", purchasePrice: 5000, totalMarket: 8000 }],
    parts: [
      { id: "p_avail", bundleId: "bun1", name: "RAM", category: "RAM", allocatedCost: 1000, marketValue: 1500, status: "available", history: [] },
      { id: "p_build", bundleId: "bun1", name: "CPU", category: "CPU", allocatedCost: 2000, marketValue: 3000, status: "in_build", history: [] },
      { id: "p_sold", bundleId: "bun1", name: "GPU", category: "GPU", allocatedCost: 2000, marketValue: 3500, status: "sold", history: [] },
    ],
    builds: [
      { id: "b_old", name: "Old Dissolved Rig", partIds: ["p_build", "p_sold"], dissolved: true, sold: false },
      { id: "b_active", name: "Active Rig", partIds: ["p_build"], dissolved: false, sold: false },
    ],
  };

  // Deleting old dissolved build must not touch p_build or p_sold
  const afterDelBuild = reducer(start, { type: "DELETE_BUILD", buildId: "b_old", returnParts: false });
  assert.equal(afterDelBuild.builds.length, 1);
  assert.equal(afterDelBuild.parts.length, 3);
  assert.equal(afterDelBuild.parts.find((p) => p.id === "p_sold").status, "sold");
  assert.equal(afterDelBuild.parts.find((p) => p.id === "p_build").status, "in_build");

  // Deleting bundle with parts-too removes only p_avail, keeping p_build and p_sold detached
  const afterDelBundle = reducer(afterDelBuild, { type: "DELETE_BUNDLE", bundleId: "bun1", mode: "parts-too" });
  assert.equal(afterDelBundle.bundles.length, 0);
  assert.deepEqual(afterDelBundle.parts.map((p) => p.id).sort(), ["p_build", "p_sold"]);
  assert.equal(afterDelBundle.parts.find((p) => p.id === "p_build").bundleId, null);
});

test("UNDO_SALE and DELETE_SALE on an already-returned sale do not double-charge or hijack re-sold parts", () => {
  const start = {
    ...initialState,
    businessCash: 10000,
    parts: [
      { id: "p1", name: "RTX 3070", category: "GPU", allocatedCost: 12000, marketValue: 16000, status: "available", history: [] },
    ],
    sales: [],
    expenses: [],
    transactions: [],
  };

  // Sell to Buyer A -> Undo with 500 return cost
  const soldA = reducer(start, {
    type: "SELL",
    mode: "part",
    id: "p1",
    sale: { id: "s1", partId: "p1", name: "RTX 3070", cost: 12000, salePrice: 16000, buyerName: "Buyer A", paymentAccount: "bank" },
  });
  const undoneA = reducer(soldA, {
    type: "UNDO_SALE",
    saleId: "s1",
    kind: "customer",
    reason: "Defective / not working",
    returnCost: 500,
  });
  assert.equal(undoneA.businessCash, 9500);
  assert.equal(undoneA.expenses.length, 1);

  // Repeating UNDO_SALE on already-returned s1 must be a no-op (no double 500 deduction)
  const undoneAgain = reducer(undoneA, {
    type: "UNDO_SALE",
    saleId: "s1",
    kind: "customer",
    reason: "Defective / not working",
    returnCost: 500,
  });
  assert.equal(undoneAgain.businessCash, 9500);
  assert.equal(undoneAgain.expenses.length, 1);

  // Resell p1 to Buyer B, then DELETE_SALE s1 (undo-and-return) -> p1 must stay sold!
  const soldB = reducer(undoneAgain, {
    type: "SELL",
    mode: "part",
    id: "p1",
    sale: { id: "s2", partId: "p1", name: "RTX 3070", cost: 12000, salePrice: 15500, buyerName: "Buyer B", paymentAccount: "bank" },
  });
  const afterDelS1 = reducer(soldB, { type: "DELETE_SALE", saleId: "s1", mode: "undo-and-return" });
  assert.equal(afterDelS1.parts[0].status, "sold");
  assert.equal(afterDelS1.businessCash, 9500 + 15500);
});

test("handleNetWorthTool includes cashOnHand so saved vs live net worth never shows a fake drop", async () => {
  const dbState = {
    businessCash: 10000,
    cashOnHand: 5000,
    outstandingReceivables: 0,
    totalDebt: 0,
    parts: [],
    sales: [],
    transactions: [],
    netWorthSnapshots: [
      {
        date: "2026-12-20",
        businessCash: 10000,
        cashOnHand: 5000,
        inventoryMarketValue: 0,
        outstandingReceivables: 0,
        totalDebt: 0,
        netWorth: 15000,
      },
    ],
  };

  const res = JSON.parse(await handleNetWorthTool({ mode: "change_analysis", startDate: "2026-12-20" }, dbState));
  assert.equal(res.available, true);
  assert.equal(res.endSnapshot.cashOnHand, 5000);
  assert.equal(res.endSnapshot.netWorth, 15000);
  assert.equal(res.delta.netWorth, 0);
  assert.equal(res.delta.cashOnHand, 0);
});

test("CPU+MB combos, LGA 1151 v1/v2 separation, write-off exclusion, and reducer input guards", () => {
  // CPU+MB combo counts as a real PC build and is planned by planBuilds
  const comboSale = {
    id: "s_combo", buildId: "b_combo", name: "Combo Rig", salePrice: 20000, cost: 14000, profit: 6000,
    buildPartsSnapshot: [{ id: "c1", category: "CPU+MB", marketValue: 8000, allocatedCost: 5000 }],
  };
  assert.equal(isRealPcBuild(comboSale, [], []), true);

  const stock = [
    { id: "cm1", name: "Ryzen 5 5600 + B550M", category: "CPU+MB", marketValue: 10000, allocatedCost: 7000, status: "available" },
    { id: "r1", name: "16GB DDR4", category: "RAM", marketValue: 2000, allocatedCost: 1200, status: "available" },
    { id: "p1", name: "550W PSU", category: "PSU", marketValue: 1500, allocatedCost: 1000, status: "available" },
    { id: "k1", name: "ATX Case", category: "Case", marketValue: 1500, allocatedCost: 900, status: "available" },
    // Incompatible LGA 1151 v2 CPU + LGA 1151 v1 Mobo must NOT pair
    { id: "c_v2", name: "i5 9400F", category: "CPU", marketValue: 3500, allocatedCost: 2500, status: "available" },
    { id: "m_v1", name: "ASUS H110M-K", category: "Motherboard", marketValue: 1500, allocatedCost: 900, status: "available" },
  ];
  const plan = planBuilds(stock, { n: 5, ratio: 1.15 });
  assert.equal(plan.sets.length, 1);
  assert.equal(plan.sets[0].parts[0].id, "cm1");
  assert.equal(plan.unmatchedCpus.some((u) => u.part.id === "c_v2" && u.socket === "LGA 1151 v2"), true);

  // Write-offs are excluded from lane averages and return rate denominator
  const writeOff = { id: "w1", partId: "x1", name: "Dead SSD", cost: 1000, salePrice: 0, profit: -1000, writeOff: true };
  assert.equal(summarizeProfitByLane([comboSale, writeOff], [], [], []).rows[0].count, 1);
  assert.equal(summarizeReturns([comboSale, writeOff], []).completed, 1);

  // ADD_PARTS string allocatedCost coerces numerically; TRANSFER_FUNDS rejects NaN; MARK_DEFECTIVE rejects double call
  const s0 = { ...initialState, businessCash: 10000, parts: [], sales: [], transactions: [] };
  const s1 = reducer(s0, {
    type: "ADD_PARTS",
    parts: [
      { id: "pa", name: "RAM", category: "RAM", allocatedCost: "1500", marketValue: 2000, status: "available", history: [] },
      { id: "pb", name: "PSU", category: "PSU", allocatedCost: "2000", marketValue: 2500, status: "available", history: [] },
    ],
  });
  assert.equal(s1.businessCash, 6500);
  const s2 = reducer(s1, { type: "TRANSFER_FUNDS", amount: "abc", direction: "bank_to_cash" });
  assert.equal(s2.businessCash, 6500);
  const s3 = reducer(s2, { type: "MARK_DEFECTIVE", id: "pa", reason: "dead" });
  const s4 = reducer(s3, { type: "MARK_DEFECTIVE", id: "pa", reason: "dead again" });
  assert.equal(s4.sales.length, 1);
});
