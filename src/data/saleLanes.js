import { domainOf } from "./model.js";

const norm = (s) => String(s || "").trim().toLowerCase();
const GENERAL_NAME_RE = /\b(iphone|samsung|galaxy|pixel|xiaomi|redmi|oppo|vivo|ipad|macbook|watch|click\s*1\d{2}|nmax|aerox|mio|pcx|adv\s*1\d{2}|sniper|raider|vespa|scooter|motorcycle|motor|bike)\b/i;

export function saleMembers(sale, builds = [], parts = []) {
  if (sale?.buildPartsSnapshot?.length) return sale.buildPartsSnapshot;
  if (sale?.buildId) {
    const b = builds.find((x) => x.id === sale.buildId);
    if (b?.partIds?.length) return parts.filter((p) => b.partIds.includes(p.id));
  }
  return [];
}

// A sale counts as a real PC build only when its parts include a CPU or Motherboard
// (or when a legacy build has no snapshot and isn't clearly a non-PC item or loose case lot).
export function isRealPcBuild(sale, builds = [], parts = []) {
  if (!sale?.buildId) return false;
  const members = saleMembers(sale, builds, parts);
  if (members.length > 0 && members.some((m) => m?.category)) {
    return members.some((m) => {
      const cat = norm(m?.category);
      return cat === "cpu" || cat === "motherboard" || cat === "cpu+mb";
    });
  }
  const name = norm(sale.name);
  if (GENERAL_NAME_RE.test(name) || /^cases?\b/.test(name)) return false;
  return true;
}

// Classify every sale into one of three clean business lanes so small loose parts
// (e.g. a ₱385 case) never drag down full PC build averages.
export function saleLaneOf(sale, builds = [], parts = [], customCategories = []) {
  if (isRealPcBuild(sale, builds, parts)) return "pc_build";

  const part = sale?.partId ? parts.find((p) => p.id === sale.partId) : null;
  if (part && domainOf(part.category, customCategories) === "general") return "general";

  const members = saleMembers(sale, builds, parts);
  if (members.length > 0 && members.every((m) => domainOf(m.category, customCategories) === "general")) {
    return "general";
  }

  if (GENERAL_NAME_RE.test(String(sale?.name || ""))) return "general";
  return "pc_part";
}

const LANES = [
  { key: "pc_build", label: "PC Builds" },
  { key: "pc_part", label: "PC Parts" },
  { key: "general", label: "Phones & Vehicles" },
];

export function summarizeProfitByLane(sales = [], builds = [], parts = [], customCategories = []) {
  const buckets = Object.fromEntries(
    LANES.map((l) => [l.key, { ...l, count: 0, profit: 0, revenue: 0, cost: 0, avgProfit: 0, roi: 0 }])
  );

  for (const s of sales) {
    if (!s || s.deleted || s.returned || s.writeOff) continue;
    const lane = saleLaneOf(s, builds, parts, customCategories);
    const b = buckets[lane];
    b.count += 1;
    b.profit += Number(s.profit) || 0;
    b.revenue += Number(s.salePrice) || 0;
    b.cost += Number(s.cost) || 0;
  }

  for (const b of Object.values(buckets)) {
    b.avgProfit = b.count > 0 ? b.profit / b.count : 0;
    b.roi = b.cost > 0 ? b.profit / b.cost : 0;
  }

  return {
    rows: LANES.map((l) => buckets[l.key]).filter((b) => b.count > 0),
    byKey: buckets,
  };
}
