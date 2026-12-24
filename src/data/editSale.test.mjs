import test from "node:test";
import assert from "node:assert/strict";
import { reducer } from "./reducer.js";
import { initialState, SNAPSHOT_ACTIONS } from "./model.js";

test("EDIT_SALE adjusts account cash and ledger, and subsequent UNDO_SALE leaves zero drift", () => {
  const start = {
    ...initialState,
    businessCash: 10000,
    cashOnHand: 2000,
    parts: [
      { id: "p1", name: "RTX 3060", category: "GPU", allocatedCost: 12000, marketValue: 15000, status: "available", history: [] },
    ],
    sales: [],
    transactions: [],
  };

  // Sell for 15,000 into bank -> bank becomes 25,000
  const afterSell = reducer(start, {
    type: "SELL",
    sale: { id: "s1", partId: "p1", name: "RTX 3060", cost: 12000, salePrice: 15000, buyerName: "Alex", paymentAccount: "bank" },
  });
  assert.equal(afterSell.businessCash, 25000);

  // Edit sale price up to 16,500 -> bank increases by +1,500 to 26,500, profit becomes 4,500
  const afterEditUp = reducer(afterSell, {
    type: "EDIT_SALE",
    saleId: "s1",
    changes: { salePrice: 16500 },
  });
  assert.equal(afterEditUp.businessCash, 26500);
  assert.equal(afterEditUp.sales[0].profit, 4500);
  assert.equal(afterEditUp.transactions[0].type, "INCOME");
  assert.equal(afterEditUp.transactions[0].amount, 1500);

  // Edit sale price down to 14,000 -> bank drops by -2,500 to 24,000, profit becomes 2,000
  const afterEditDown = reducer(afterEditUp, {
    type: "EDIT_SALE",
    saleId: "s1",
    changes: { salePrice: 14000 },
  });
  assert.equal(afterEditDown.businessCash, 24000);
  assert.equal(afterEditDown.sales[0].profit, 2000);
  assert.equal(afterEditDown.transactions[0].type, "REVERSAL");
  assert.equal(afterEditDown.transactions[0].amount, 2500);

  // Undo the edited sale -> reverses 14,000 and returns bank to exact starting 10,000 (0 drift)
  const afterUndo = reducer(afterEditDown, {
    type: "UNDO_SALE",
    saleId: "s1",
    kind: "mistake",
    reason: "Incorrect sale entry",
  });
  assert.equal(afterUndo.businessCash, 10000);
  assert.ok(SNAPSHOT_ACTIONS.has("EDIT_SALE"));
});
