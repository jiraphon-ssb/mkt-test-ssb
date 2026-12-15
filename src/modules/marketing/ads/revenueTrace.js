import { adsDailySeries } from "../adsOverview.js";
import { salesTrendValue } from "./salesOverview.js";
import { targetPaceSeries } from "./trendSeries.js";

// Use only the same brands, customer basis and completed days as the dial.
// The daily series must reconcile to the displayed total before we draw it.
export function revenueTrace({ v, sales, brand, comparison }) {
  const { asOf, revenueBasis, range } = v;
  const { target, revenue } = comparison;
  if (!asOf || !Number.isFinite(target) || target <= 0 || !Number.isFinite(revenue)) return [];
  const count = Number(asOf.slice(-2));
  if (count < 2) return [];
  const days = Array.from({ length: count }, (_, i) => asOf.slice(0, 8) + String(i + 1).padStart(2, "0"));
  const plans = targetPaceSeries(days, target);
  const ids = (brand ? [brand] : v.brands)
    .filter(b => b.salesSource !== "waiting" && b.revTarget != null).map(b => b.id);
  if (!ids.length || (comparison.count != null && ids.length !== comparison.count)) return [];
  const values = new Map();
  let openRevenue = 0;
  if (sales) {
    const byDate = new Map();
    for (const fact of sales) {
      if (fact.fact_date < days[0] || fact.fact_date > asOf) continue;
      if (!byDate.has(fact.fact_date)) byDate.set(fact.fact_date, []);
      byDate.get(fact.fact_date).push(fact);
    }
    for (const day of days) values.set(day, salesTrendValue({
      sales: byDate.get(day), key: "revenue", basis: revenueBasis, brandIds: ids,
      from: day, to: day, requireComplete: true,
    }));
  } else {
    const cards = v.scopedAll.filter(c => ids.includes(c.brand_id));
    // Demo cards can include today's unfinished sales in the headline.
    // Reconcile the entire range, but plot only the completed days.
    for (const { day, revenue: amount } of adsDailySeries(cards, range)) {
      if (!Number.isFinite(amount)) return [];
      if (day > asOf) openRevenue += amount;
      else values.set(day, amount);
    }
  }
  if (days.some(day => !Number.isFinite(values.get(day)))) return [];
  let sum = 0;
  const points = days.map((date, i) => {
    sum += values.get(date);
    return { date, actual: sum, plan: plans[i] };
  });
  if (Math.abs(sum + openRevenue - revenue) > 0.005) return [];
  points.at(-1).actual = revenue - openRevenue;
  return points;
}
