// What building a PC earns compared with selling its parts one by one, and which builds your stock could make.
export const ESSENTIAL = ["CPU", "Motherboard", "RAM", "PSU", "Case"];
export const OPTIONAL = ["GPU", "Storage", "Cooler"];
const MIN_SOLD_BUILDS = 3; // fewer than this and a ratio would just be luck

const norm = (s) => String(s || "").trim().toLowerCase();
const sum = (list, key) => list.reduce((s, x) => s + (Number(x[key]) || 0), 0);

// Sold builds: price versus what the same parts were worth separately. Returned and deleted sales do not count.
export function buildRecord(sales, builds, parts) {
  const rows = [];
  for (const sale of sales) {
    if (!sale.buildId || sale.returned || sale.deleted) continue;
    const members = sale.buildPartsSnapshot?.length
      ? sale.buildPartsSnapshot
      : parts.filter((p) => builds.find((b) => b.id === sale.buildId)?.partIds?.includes(p.id));
    const partsValue = sum(members, "marketValue");
    if (partsValue > 0) rows.push({ name: sale.name, salePrice: sale.salePrice, partsValue, uplift: sale.salePrice - partsValue });
  }
  const totalValue = sum(rows, "partsValue");
  return {
    n: rows.length,
    ratio: totalValue ? sum(rows, "salePrice") / totalValue : 1,
    avgUplift: rows.length ? sum(rows, "uplift") / rows.length : 0,
    wins: rows.filter((r) => r.uplift > 0).length,
    rows,
  };
}

// Only claim an uplift once there is enough history, and never trust an extreme one.
export const expectedRatio = (record) => (record.n >= MIN_SOLD_BUILDS ? Math.min(1.5, Math.max(0.8, record.ratio)) : 1);

function priced(members, record) {
  const partsValue = sum(members, "marketValue");
  const expectedPrice = Math.round(partsValue * expectedRatio(record));
  const cost = sum(members, "allocatedCost");
  return { partsValue, expectedPrice, extra: expectedPrice - partsValue, cost, profitAsBuild: expectedPrice - cost, profitSeparately: partsValue - cost };
}

export function plannedBuildFor(build, parts, record) {
  return priced(parts.filter((p) => build.partIds.includes(p.id)), record);
}

// Sets of available parts that make a whole PC: one of each essential part, the best matched with the best,
// plus a GPU, storage and cooler while you have them. It matches by value, not by compatibility.
export function planBuilds(parts, record) {
  const stock = parts.filter((p) => p.status === "available");
  const pool = (category) => stock.filter((p) => norm(p.category) === norm(category)).sort((a, b) => b.marketValue - a.marketValue || String(a.name).localeCompare(String(b.name)));
  const essentials = ESSENTIAL.map((category) => ({ category, parts: pool(category) }));
  const optional = OPTIONAL.map((category) => pool(category));
  const fewest = essentials.reduce((min, e) => (e.parts.length < min.parts.length ? e : min), essentials[0]);
  const sets = [];
  for (let i = 0; i < fewest.parts.length; i++) {
    const members = [...essentials.map((e) => e.parts[i]), ...optional.map((list) => list[i]).filter(Boolean)];
    sets.push({ parts: members, ...priced(members, record) });
  }
  return { sets, limiting: { category: fewest.category, count: fewest.parts.length }, ratio: expectedRatio(record), basedOnHistory: record.n >= MIN_SOLD_BUILDS };
}
