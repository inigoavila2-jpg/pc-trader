import { returnKindOf } from "./returns.js";

// The app's target margin is a markup on cost (sale price = cost x (1 + margin%)), so the most you can pay
// and still earn it is what the item is worth divided by (1 + margin%).
export const maxPayFor = (worth, targetMargin) => (worth > 0 ? Math.floor(worth / (1 + (Number(targetMargin) || 0) / 100)) : 0);

// What happened before in each category, from part sales only: losses and customer returns.
export function categoryHistory(sales, parts) {
  const history = {};
  for (const sale of sales) {
    if (sale.deleted || !sale.partId) continue;
    const category = parts.find((p) => p.id === sale.partId)?.category;
    if (!category) continue;
    const h = (history[category] ||= { sales: 0, lossCount: 0, lossTotal: 0, returnCount: 0, returnCost: 0 });
    if (sale.returned) {
      if (returnKindOf(sale) === "customer") { h.returnCount += 1; h.returnCost += Number(sale.returnCost) || 0; }
    } else {
      h.sales += 1;
      if (sale.profit < 0) { h.lossCount += 1; h.lossTotal += -sale.profit; }
    }
  }
  return history;
}

export function buyAdvice({ worth, paid, targetMargin, categories = [], sales = [], parts = [] }) {
  const maxPay = maxPayFor(worth, targetMargin);
  const advice = { maxPay, status: "none", expectedProfit: 0, expectedMarginPct: 0, underBy: 0, overBy: 0, warnings: [] };
  if (paid > 0 && worth > 0) {
    advice.expectedProfit = worth - paid;
    advice.expectedMarginPct = (advice.expectedProfit / paid) * 100;
    advice.status = paid <= maxPay ? "ok" : "over";
    advice.underBy = Math.max(0, maxPay - paid);
    advice.overBy = Math.max(0, paid - maxPay);
  }
  const history = categoryHistory(sales, parts);
  for (const category of [...new Set(categories)]) {
    const h = history[category];
    if (h && (h.lossCount || h.returnCount)) advice.warnings.push({ category, ...h });
  }
  return advice;
}
