// What building a PC earns compared with selling its parts one by one, and which builds your stock could make.
import { isRealPcBuild } from "./saleLanes.js";
export const ESSENTIAL = ["CPU", "Motherboard", "RAM", "PSU", "Case"];
export const OPTIONAL = ["GPU", "Storage", "Cooler"];
const MIN_SOLD_BUILDS = 3; // fewer than this and a ratio would just be luck

const norm = (s) => String(s || "").trim().toLowerCase();
const sum = (list, key) => list.reduce((s, x) => s + (Number(x[key]) || 0), 0);

// Lightweight socket detector for common PC-flipping CPUs and motherboards.
// Returns null when unrecognized so generic/custom names still work without blocking.
export function detectSocket(part) {
  const cat = norm(part?.category);
  const name = norm(part?.name);
  if (!name) return null;

  if (cat === "cpu") {
    // Check explicit Intel generations first so i5 8500T / i7 8700 / i5 9600K never collide with Ryzen 7000/8000/9000.
    if (/\blga\s*1700\b|\bi[3579][-\s]?1[234]\d{3}|\b1[234][14679]00[kfst]?\b/.test(name)) return "LGA 1700";
    if (/\blga\s*1200\b|\bi[3579][-\s]?1[01]\d{3}|\b1[01][14679]00[kfst]?\b/.test(name)) return "LGA 1200";
    if (/\blga\s*1151\s*v2\b|\bi[3579][-\s]?[89]\d{3}/.test(name)) return "LGA 1151 v2";
    if (/\blga\s*1151\b|\bi[3579][-\s]?[67]\d{3}/.test(name)) return "LGA 1151 v1";
    if (/\blga\s*1150\b|\bi[3579][-\s]?[45]\d{3}/.test(name)) return "LGA 1150";
    if (/\blga\s*1155\b|\bi[3579][-\s]?[23]\d{3}/.test(name)) return "LGA 1155";
    if (/\bam5\b|\bryzen\s*[3579]?\s*[789]\d{3}|\b[789][56789]00(x3d|[gxf])\b/.test(name)) return "AM5";
    if (/\bam4\b|\bryzen\s*[3579]?\s*[1-5]\d{3}|\b[1-5][3456789]00(x3d|[gxtf])\b|\bathlon\s*3000g\b/.test(name)) return "AM4";
  }

  if (cat === "motherboard") {
    if (/\bam5\b|\b[abx](620|650|670|840|850|870)(?!\d)/.test(name)) return "AM5";
    if (/\bam4\b|\b[abx](320|350|370|450|470|520|550|570)(?!\d)/.test(name)) return "AM4";
    if (/\blga\s*1700\b|\b[hbz](610|660|670|690|760|790)(?!\d)/.test(name)) return "LGA 1700";
    if (/\blga\s*1200\b|\b[hbz](410|460|470|490|510|560|570|590)(?!\d)/.test(name)) return "LGA 1200";
    if (/\blga\s*1151\s*v2\b|\b[hbz](310|360|365|370|390)(?!\d)/.test(name)) return "LGA 1151 v2";
    if (/\blga\s*1151\b|\b[hbz](110|150|170|250|270)(?!\d)/.test(name)) return "LGA 1151 v1";
    if (/\blga\s*1150\b|\b[hbz](81|85|87|97)(?!\d)/.test(name)) return "LGA 1150";
    if (/\blga\s*1155\b|\b[hbz](61|67|75|77)(?!\d)/.test(name)) return "LGA 1155";
  }

  return null;
}

// Sold builds: price versus what the same parts were worth separately. Returned and deleted sales do not count.
export function buildRecord(sales, builds, parts) {
  const rows = [];
  for (const sale of sales) {
    if (!sale.buildId || sale.returned || sale.deleted) continue;
    if (!isRealPcBuild(sale, builds, parts)) continue;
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

// Pair available CPUs with compatible Motherboards first (never pairing two known-incompatible sockets),
// then match RAM, PSU, Case, and optional GPU/Storage/Cooler by value.
export function planBuilds(parts, record) {
  const stock = parts.filter((p) => p.status === "available");
  const pool = (category) =>
    stock
      .filter((p) => norm(p.category) === norm(category))
      .sort((a, b) => b.marketValue - a.marketValue || String(a.name).localeCompare(String(b.name)));

  const combos = pool("CPU+MB");
  const cpus = pool("CPU");
  const mobos = pool("Motherboard");
  const otherEssentials = ["RAM", "PSU", "Case"].map((category) => ({ category, parts: pool(category) }));
  const optional = OPTIONAL.map((category) => pool(category));

  // Pre-paired CPU+MB combos first, then match loose CPUs + Motherboards in two passes
  // (exact socket matches first so unknown-socket CPUs never steal exact-socket motherboards).
  const usedMoboIds = new Set();
  const matchedCpuIds = new Set();
  const cpuMoboPairs = combos.map((combo) => ({
    coreParts: [combo],
    socket: null,
    compatibilityVerified: true,
    sortValue: Number(combo.marketValue) || 0,
  }));
  const unmatchedCpus = [];

  // Pass 1: exact socket matches
  for (const cpu of cpus) {
    const cpuSock = detectSocket(cpu);
    if (!cpuSock) continue;
    const match = mobos.find((m) => !usedMoboIds.has(m.id) && detectSocket(m) === cpuSock);
    if (match) {
      usedMoboIds.add(match.id);
      matchedCpuIds.add(cpu.id);
      cpuMoboPairs.push({
        coreParts: [cpu, match],
        socket: cpuSock,
        compatibilityVerified: true,
        sortValue: (Number(cpu.marketValue) || 0) + (Number(match.marketValue) || 0),
      });
    }
  }

  // Pass 2: fallback matches for remaining CPUs (only pairing with unknown-socket boards, or any board if CPU socket is unknown)
  for (const cpu of cpus) {
    if (matchedCpuIds.has(cpu.id)) continue;
    const cpuSock = detectSocket(cpu);
    const match = cpuSock
      ? mobos.find((m) => !usedMoboIds.has(m.id) && detectSocket(m) === null)
      : mobos.find((m) => !usedMoboIds.has(m.id));
    if (match) {
      usedMoboIds.add(match.id);
      matchedCpuIds.add(cpu.id);
      cpuMoboPairs.push({
        coreParts: [cpu, match],
        socket: null,
        compatibilityVerified: false,
        sortValue: (Number(cpu.marketValue) || 0) + (Number(match.marketValue) || 0),
      });
    } else {
      unmatchedCpus.push({ part: cpu, socket: cpuSock || "Compatible" });
    }
  }

  cpuMoboPairs.sort((a, b) => b.sortValue - a.sortValue);

  const totalCpuUnits = combos.length + cpus.length;
  const counts = [
    { category: "CPU", count: totalCpuUnits },
    { category: "Motherboard", count: Math.min(combos.length + mobos.length, cpuMoboPairs.length) },
    ...otherEssentials.map((e) => ({ category: e.category, count: e.parts.length })),
  ];
  const fewest = counts.reduce((min, e) => (e.count < min.count ? e : min), counts[0]);
  const maxSets = Math.min(cpuMoboPairs.length, ...otherEssentials.map((e) => e.parts.length));

  const sets = [];
  for (let i = 0; i < maxSets; i++) {
    const pair = cpuMoboPairs[i];
    const members = [
      ...pair.coreParts,
      ...otherEssentials.map((e) => e.parts[i]),
      ...optional.map((list) => list[i]).filter(Boolean),
    ];
    sets.push({
      parts: members,
      socket: pair.socket,
      compatibilityVerified: pair.compatibilityVerified,
      ...priced(members, record),
    });
  }

  // Restock / bottleneck suggestions to unlock builds for all available CPUs & CPU+MB combos
  const avgCostOf = (category) => {
    const all = parts.filter((p) => norm(p.category) === norm(category) && Number(p.allocatedCost) > 0);
    return all.length ? Math.round(sum(all, "allocatedCost") / all.length) : 0;
  };
  const restockNeeds = [];
  const targetBuilds = totalCpuUnits;
  if (targetBuilds > 0) {
    // Missing compatible motherboards by socket
    const missingBySocket = new Map();
    for (const u of unmatchedCpus) {
      if (!missingBySocket.has(u.socket)) missingBySocket.set(u.socket, []);
      missingBySocket.get(u.socket).push(u.part.name);
    }
    const avgMb = avgCostOf("Motherboard");
    for (const [sock, names] of missingBySocket.entries()) {
      restockNeeds.push({
        label: `${sock} Motherboard`,
        qty: names.length,
        reason: `for ${names.slice(0, 2).join(", ")}${names.length > 2 ? ` +${names.length - 2}` : ""}`,
        estUnitCost: avgMb,
      });
    }
    // Check essential & core build shortages vs total CPUs
    for (const cat of ["RAM", "PSU", "Case", "Storage", "Cooler"]) {
      const have = pool(cat).length;
      if (have < targetBuilds) {
        restockNeeds.push({
          label: cat,
          qty: targetBuilds - have,
          reason: `have ${have} of ${targetBuilds} CPUs`,
          estUnitCost: avgCostOf(cat),
        });
      }
    }
  }

  return {
    sets,
    limiting: { category: fewest.category, count: fewest.count },
    ratio: expectedRatio(record),
    basedOnHistory: record.n >= MIN_SOLD_BUILDS,
    unmatchedCpus,
    restockNeeds,
  };
}
