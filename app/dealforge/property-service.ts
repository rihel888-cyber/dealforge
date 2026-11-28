import { dealScore, equity, potentialProfit, Property } from "./data";

export type PropertyFilters = {
  state: string; county: string; city: string; zip: string; min: string; max: string; arv: string; maxArv: string; equity: string;
  type: string; beds: string; baths: string; sqft: string; year: string; score: string; strategy: string; status: string; opportunityType: string; distressed: boolean;
};
export type PropertySort = "score" | "price" | "price-desc" | "equity" | "profit" | "arv" | "rent" | "cashflow";

export function searchAndFilterProperties(records: readonly Property[], options: {
  query: string; filters: PropertyFilters; page: string; savedIds: readonly string[]; comparedIds: readonly string[];
}): Property[] {
  const q = options.query.trim().toLowerCase();
  const saved = new Set(options.savedIds), compared = new Set(options.comparedIds);
  return records.filter(p => {
    const searchable = [p.id, p.address, p.city, p.county, p.state, p.zip, p.type, p.status, p.opportunityType, p.strategy, p.sourceName, String(p.beds), String(p.baths), String(p.sqft)].join(" ").toLowerCase();
    const f = options.filters;
    return (!q || searchable.includes(q)) && (!f.state || p.state === f.state) && (!f.county || p.county?.toLowerCase().includes(f.county.toLowerCase())) && (!f.city || p.city.toLowerCase().includes(f.city.toLowerCase())) &&
      (!f.zip || p.zip.includes(f.zip)) && (!f.min || (p.price != null && p.price >= +f.min)) && (!f.max || (p.price != null && p.price <= +f.max)) && (!f.arv || (p.arv != null && p.arv >= +f.arv)) &&
      (!f.maxArv || (p.arv != null && p.arv <= +f.maxArv)) && (!f.equity || ((equity(p) ?? -Infinity) >= +f.equity)) && (!f.type || p.type === f.type) &&
      (!f.beds || (p.beds != null && p.beds >= +f.beds)) && (!f.baths || (p.baths != null && p.baths >= +f.baths)) && (!f.sqft || (p.sqft != null && p.sqft >= +f.sqft)) && (!f.year || (p.year != null && p.year >= +f.year)) &&
      (!f.score || dealScore(p) >= +f.score) && (!f.strategy || p.strategy === f.strategy) && (!f.status || p.status === f.status) && (!f.opportunityType || p.opportunityType === f.opportunityType) &&
      (!f.distressed || p.distressed) && (options.page !== "Saved Deals" || saved.has(p.id)) && (options.page !== "Deal Comparison" || compared.has(p.id));
  });
}

export function sortProperties(records: readonly Property[], sort: PropertySort): Property[] {
  return [...records].sort((a, b) => {
    const desc = (x: number | null, y: number | null) => (y ?? -Infinity) - (x ?? -Infinity);
    if (sort === "price") return (a.price ?? Infinity) - (b.price ?? Infinity);
    if (sort === "price-desc") return desc(a.price, b.price);
    if (sort === "equity") return desc(equity(a), equity(b));
    if (sort === "profit") return desc(potentialProfit(a), potentialProfit(b));
    if (sort === "arv") return desc(a.arv, b.arv);
    if (sort === "rent") return desc(a.estimatedRentMonthly, b.estimatedRentMonthly);
    if (sort === "cashflow") return desc(a.estimatedCashFlowMonthly, b.estimatedCashFlowMonthly);
    return dealScore(b) - dealScore(a);
  });
}
