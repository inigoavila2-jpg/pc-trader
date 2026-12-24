// A returned sale is one of two very different things:
//   "mistake"  - you undid a sale you entered wrongly. Costs nothing and says nothing about buyers or parts.
//   "customer" - a buyer sent it back or backed out. This is the one worth tracking.
// Returns made before this existed only have a reason text, so their kind is worked out from that.
export const MISTAKE_REASON = "Incorrect sale entry";
export const CUSTOMER_REASONS = ["Defective / not working", "Not as described", "Changed their mind", "Buyer cancelled (no-show)", "Other"];

export function returnKindOf(sale) {
  if (!sale?.returned) return "";
  if (sale.returnKind) return sale.returnKind;
  const reason = String(sale.returnReason || "").trim().toLowerCase();
  if (reason === MISTAKE_REASON.toLowerCase()) return "mistake";
  if (reason.startsWith("buyer cancelled") || reason === "product returned") return "customer";
  return "";
}

export const saleCategory = (sale, parts) => parts.find((p) => p.id === sale.partId)?.category || (sale.buildId ? "Build" : "Other");
const sellerName = (source) => String(source || "").replace(/^Bundle #\d+\s*—\s*/, "").trim() || "Unknown";

const tally = (map, name, cost) => { const row = map.get(name) || { name, count: 0, cost: 0 }; row.count += 1; row.cost += cost; map.set(name, row); };
const ranked = (map) => [...map.values()].sort((a, b) => b.count - a.count || b.cost - a.cost || a.name.localeCompare(b.name));

export function summarizeReturns(sales, parts) {
  const live = sales.filter((s) => !s.deleted && !s.writeOff);
  const completed = live.filter((s) => !s.returned).length;
  const returned = live.filter((s) => s.returned);
  const customer = returned.filter((s) => returnKindOf(s) === "customer");
  const byCategory = new Map(), bySeller = new Map();
  for (const s of customer) {
    const cost = Number(s.returnCost) || 0;
    tally(byCategory, saleCategory(s, parts), cost);
    if (s.partId) tally(bySeller, sellerName(parts.find((p) => p.id === s.partId)?.source), cost); // part sales only
  }
  return {
    completed,
    customer: {
      count: customer.length,
      cost: customer.reduce((sum, s) => sum + (Number(s.returnCost) || 0), 0),
      rate: completed + customer.length ? customer.length / (completed + customer.length) : 0,
      byCategory: ranked(byCategory), bySeller: ranked(bySeller), sales: customer,
    },
    mistakes: returned.filter((s) => returnKindOf(s) === "mistake").length,
    unsorted: returned.filter((s) => !returnKindOf(s)),
  };
}
