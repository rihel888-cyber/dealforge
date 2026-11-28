export function propertyScore(p) {
  const complete = p.dataCompleteness ?? .45;
  const parts = 24 + complete * 10 + (p.opportunityType === "Unclassified" ? 0 : 3) + (p.rehab == null ? .75 : 5) - (p.verification === "verified" || p.verification === "source-attributed" ? 0 : 3);
  return Math.max(0, Math.min(100, Math.round(parts)));
}

export function matchesScoutCriteria(p, criteria = {}) {
  return (!criteria.state || p.state.toLowerCase() === String(criteria.state).toLowerCase()) &&
    (!criteria.county || (p.county || "").toLowerCase().includes(String(criteria.county).toLowerCase())) &&
    (!criteria.zip || p.zip.startsWith(criteria.zip)) && (!criteria.type || p.type === criteria.type) &&
    (criteria.maxPrice == null || (p.price != null && p.price <= Number(criteria.maxPrice))) &&
    (criteria.minEquity == null || (p.arv != null && p.price != null && p.arv - p.price >= Number(criteria.minEquity))) &&
    (criteria.minScore == null || propertyScore(p) >= Number(criteria.minScore)) &&
    (!criteria.opportunityType || p.opportunityType === criteria.opportunityType);
}

export function compareExistingRecord(priorRow, property) {
  if (!priorRow) return { property, outcome: "inserted", changed: true };
  const prior = priorRow.property_data || {};
  const tracked = ["address", "city", "state", "zip", "status", "lat", "lng", "sourceAcquiredAt"];
  const changed = tracked.some(key => (prior[key] ?? null) !== (property[key] ?? null));
  const next = { ...property, id: priorRow.id };
  next.sourceAttributions = [...(prior.sourceAttributions || []), ...(property.sourceAttributions || [])]
    .filter((item, index, all) => all.findIndex(other => other.name === item.name && other.recordId === item.recordId) === index);
  return { property: next, outcome: changed ? "updated" : "unchanged", changed };
}
