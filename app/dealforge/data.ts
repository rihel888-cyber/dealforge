export type PropertySourceKind = "demo" | "imported" | "public-record" | "third-party" | "user-created";
export type PropertyVerification = "illustrative" | "unverified" | "source-attributed" | "verified";
export type OpportunityType = "Pre-foreclosure" | "Inherited owner" | "Below market" | "Tax deed" | "On-market" | "Unclassified" | "Foreclosure" | "Sheriff sale" | "Tax auction" | "Tax delinquency" | "Probate" | "Auction" | "Distressed property" | "Public sale";
export type Property = {
  id: string; address: string; city: string; state: string; zip: string; county?: string; price: number | null; arv: number | null;
  rehab: number | null; beds: number | null; baths: number | null; sqft: number | null; lot: number | null; year: number | null; type: string;
  status: string; strategy: string; lat: number | null; lng: number | null; image: string; images: string[]; description: string; distressed: boolean;
  sourceKind: PropertySourceKind; sourceName: string; verification: PropertyVerification; sourceUrl?: string;
  sourceRecordId?: string; sourceFetchedAt?: string;
  priceLabel?: string;
  sourceAttributions?: { kind: PropertySourceKind; name: string; url?: string; recordId?: string; fetchedAt: string }[];
  estimatedRentMonthly: number | null; estimatedOperatingCostsMonthly: number | null; estimatedCashFlowMonthly: number | null;
  opportunityType: OpportunityType;
  dataCompleteness?: number; importedAt?: string; qualityWarnings?: string[];
  distressType?: "Pre-foreclosure" | "Auction notice";
};
const markets = [
  ["Austin", "TX", "78704", 30.25, -97.77], ["Dallas", "TX", "75208", 32.75, -96.84], ["Houston", "TX", "77008", 29.79, -95.42],
  ["Atlanta", "GA", "30310", 33.73, -84.42], ["Tampa", "FL", "33610", 27.98, -82.42], ["Phoenix", "AZ", "85008", 33.47, -112.07],
  ["Charlotte", "NC", "28205", 35.22, -80.80], ["Nashville", "TN", "37207", 36.21, -86.77], ["Cleveland", "OH", "44105", 41.46, -81.63], ["Orlando", "FL", "32808", 28.58, -81.45],
] as const;
const streets = ["S 2nd St", "Maple Ave", "Waverly Place", "Cedar Ridge Dr", "Oakwood Blvd", "Pine St", "E 7th St", "Madison Ave", "Parkview Ln", "Riverside Dr"];
const photos = ["photo-1600585154340-be6161a56a0c", "photo-1600607687939-ce8a6c25118c", "photo-1600047509807-ba8f99d2cdde", "photo-1600566753086-00f18fb6b3ea", "photo-1600585154526-990dced4db0d", "photo-1600607687920-4e2a09cf159d"];
export const properties: Property[] = Array.from({ length: 30 }, (_, i) => {
  const m = markets[i % markets.length], city = m[0], state = m[1];
  const price = 128000 + ((i * 37613 + 68421) % 475000), beds = 2 + (i * 3 % 5), baths = 1 + (i * 2 % 4);
  const rehab = 18000 + ((i * 7211 + 12000) % 72000), arv = Math.round((price + rehab + 45000 + (i * 1937 % 98000)) / 5000) * 5000;
  const estimatedRentMonthly = 950 + ((i * 283 + 170) % 1650), estimatedOperatingCostsMonthly = Math.round(estimatedRentMonthly * (.28 + (i % 4) * .035));
  const opportunityType: OpportunityType = i % 7 === 0 ? "Tax deed" : i % 6 === 0 ? "Inherited owner" : i % 4 === 0 ? "Pre-foreclosure" : i % 3 === 0 ? "Below market" : "On-market";
  return { id: `DF-${String(2410 + i).padStart(5, "0")}`, address: `${110 + i * 37} ${streets[i % streets.length]}`, city, state, zip: m[2], price, arv, rehab,
    beds, baths, sqft: 1050 + (i * 197 % 2450), lot: 4200 + (i * 617 % 10200), year: 1948 + (i * 7 % 73), type: ["Single family", "Duplex", "Townhouse", "Single family", "Condo"][i % 5],
    status: ["On market", "Price reduced", "Coming soon"][i % 3], strategy: ["Flip", "BRRRR", "Buy & hold", "Wholesale"][i % 4], lat: m[3] + (((i * 7) % 11) - 5) * .007, lng: m[4] + (((i * 13) % 13) - 6) * .008,
    image: `https://images.unsplash.com/${photos[i % photos.length]}?auto=format&fit=crop&w=960&q=80`, images: [0, 1, 2, 3].map(offset => `https://images.unsplash.com/${photos[(i + offset) % photos.length]}?auto=format&fit=crop&w=1200&q=85`), description: `Demo opportunity in ${city}. This ${beds}-bedroom ${state} property offers a value-add profile for investors evaluating ${["renovation and resale", "long-term rental", "a light cosmetic refresh", "a small multifamily hold"][i % 4]}. All listing and valuation figures are illustrative estimates, not verified market data.`,
    sourceKind: "demo", sourceName: "DealForge sample dataset", verification: "illustrative", opportunityType, estimatedRentMonthly, estimatedOperatingCostsMonthly, estimatedCashFlowMonthly: estimatedRentMonthly - estimatedOperatingCostsMonthly - Math.round(price * .006 / 12), distressed: opportunityType === "Pre-foreclosure" || opportunityType === "Tax deed", distressType: opportunityType === "Tax deed" ? "Auction notice" : opportunityType === "Pre-foreclosure" ? "Pre-foreclosure" : undefined };
});
export const equity = (p: Property) => p.arv == null || p.price == null ? null : p.arv - p.price;
export const potentialProfit = (p: Property) => p.arv == null || p.price == null || p.rehab == null ? null : p.arv - p.price - p.rehab - Math.round(p.arv * .08);
export const DEAL_SCORE_WEIGHTS = { base: 24, discount: 22, profitPotential: 22, arvConfidence: 12, dataCompleteness: 10, categorySignal: 5, conditionData: 5, unverifiedRisk: 6, auctionRisk: 8 } as const;
export function dealScoreBreakdown(p: Property) {
  const complete = p.dataCompleteness ?? (p.sqft && p.beds && p.baths ? .88 : .45), ratio = p.arv && p.arv > 0 && p.price != null ? (p.arv - p.price) / p.arv : null;
  const profit = p.arv && p.arv > 0 && potentialProfit(p) != null ? potentialProfit(p)! / p.arv : null;
  const arvConfidence = p.arv == null ? 0 : p.verification === "verified" ? 1 : p.verification === "source-attributed" ? .58 : p.verification === "illustrative" ? .25 : .35;
  const categorySignal = p.opportunityType === "Unclassified" ? 0 : .6;
  const conditionData = p.rehab != null ? 1 : .15;
  const unverifiedRisk = p.verification === "verified" || p.verification === "source-attributed" ? 0 : .5;
  const auctionRisk = p.priceLabel === "Opening bid" || ["Auction", "Sheriff sale", "Tax auction", "Tax deed"].includes(p.opportunityType) ? 1 : 0;
  const parts = { base: DEAL_SCORE_WEIGHTS.base, discount: Math.max(0, Math.min(1, ratio ?? 0)) * DEAL_SCORE_WEIGHTS.discount, profitPotential: Math.max(0, Math.min(1, profit ?? 0)) * DEAL_SCORE_WEIGHTS.profitPotential, arvConfidence: arvConfidence * DEAL_SCORE_WEIGHTS.arvConfidence, dataCompleteness: complete * DEAL_SCORE_WEIGHTS.dataCompleteness, categorySignal: categorySignal * DEAL_SCORE_WEIGHTS.categorySignal, conditionData: conditionData * DEAL_SCORE_WEIGHTS.conditionData, unverifiedRisk: unverifiedRisk * DEAL_SCORE_WEIGHTS.unverifiedRisk, auctionRisk: auctionRisk * DEAL_SCORE_WEIGHTS.auctionRisk };
  const score = Math.max(0, Math.min(100, Math.round(parts.base + parts.discount + parts.profitPotential + parts.arvConfidence + parts.dataCompleteness + parts.categorySignal + parts.conditionData - parts.unverifiedRisk - parts.auctionRisk)));
  return { ...parts, score };
}
export const dealScore = (p: Property) => dealScoreBreakdown(p).score;
export function calculateDeal(input: { price: number; arv: number; rehab: number; closing: number; holding: number; sellingPct: number; desiredProfit: number; assignment: number }) {
  const selling = input.arv * input.sellingPct / 100, total = input.price + input.rehab + input.closing + input.holding + selling + input.assignment, net = input.arv - total;
  const cashInvested = input.price + input.rehab + input.closing + input.holding + input.assignment;
  return { total, net, margin: input.arv ? net / input.arv * 100 : 0, maxOffer: input.arv - input.rehab - input.closing - input.holding - selling - input.desiredProfit - input.assignment, roi: cashInvested ? net / cashInvested * 100 : 0, selling, cashInvested };
}
