import { parseAppDate } from "./model.js";

// Business running costs only. Buying parts is stock (see Inventory), and owner draws are not spending.
export const isBusinessExpense = (e) => (e.wallet || "business") === "business" && e.type !== "personal_draw" && Number(e.amount) > 0;

const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };

// Ranges are [from, to). "all" has no bounds and nothing to compare against.
export function periodRange(key, now = new Date()) {
  const day = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  if (key === "week") {
    const from = addDays(day, -((day.getDay() + 6) % 7)); // Monday
    return { key, from, to: addDays(from, 7), prevFrom: addDays(from, -7), prevTo: from, prevLabel: "last week" };
  }
  if (key === "month" || key === "lastMonth") {
    const offset = key === "month" ? 0 : -1;
    const from = new Date(now.getFullYear(), now.getMonth() + offset, 1);
    return { key, from, to: new Date(now.getFullYear(), now.getMonth() + offset + 1, 1),
      prevFrom: new Date(now.getFullYear(), now.getMonth() + offset - 1, 1), prevTo: from,
      prevLabel: key === "month" ? "last month" : "the month before" };
  }
  return { key: "all", from: null, to: null, prevFrom: null, prevTo: null, prevLabel: "" };
}

const within = (e, from, to) => {
  const d = parseAppDate(e.date);
  if (!from) return true;
  return !!d && d >= from && d < to;
};
const sum = (list) => list.reduce((s, e) => s + Number(e.amount), 0);

export function summarizeSpending(expenses, range, now = new Date()) {
  const all = expenses.filter(isBusinessExpense);
  const entries = all.filter((e) => within(e, range.from, range.to));
  const total = sum(entries);

  const byName = new Map();
  for (const e of entries) {
    const name = e.category || "Uncategorised";
    const c = byName.get(name) || { name, total: 0, count: 0 };
    c.total += Number(e.amount); c.count += 1;
    byName.set(name, c);
  }
  const categories = [...byName.values()].sort((a, b) => b.total - a.total).map((c) => ({ ...c, share: total ? c.total / total : 0 }));

  const today0 = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const firstDay = range.from || entries.map((e) => parseAppDate(e.date)).filter(Boolean).sort((a, b) => a - b)[0] || today0;
  const lastDay = range.to && range.to <= today0 ? addDays(range.to, -1) : today0; // finished periods use every day
  const days = Math.max(1, Math.round((lastDay - firstDay) / 86400000) + 1);

  return {
    entries, total, count: entries.length, categories, dailyAvg: total / days,
    prevTotal: range.prevFrom ? sum(all.filter((e) => within(e, range.prevFrom, range.prevTo))) : null,
  };
}
