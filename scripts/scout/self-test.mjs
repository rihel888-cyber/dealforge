import assert from "node:assert/strict";
import { fetchHudListings } from "./adapters/hud.mjs";
import { compareExistingRecord, matchesScoutCriteria } from "./record-utils.mjs";

const madeUrls = [];
const feed = [1, 2, 3, 4].map(OBJECTID => ({ attributes: { OBJECTID, ADDRESS: `${OBJECTID} Main St`, CITY: "Austin", STATE_CODE: "TX", DISPLAY_ZIP_CODE: "78701", CASE_STEP_NUMBER: 6 } }));
const paged = await fetchHudListings({ maxRecords: 3, states: ["TX"], fetcher: async input => {
  const url = new URL(input); madeUrls.push(url);
  const after = Number(url.searchParams.get("where").match(/OBJECTID > (\d+)/)?.[1] || 0);
  return new Response(JSON.stringify({ features: feed.filter(x => x.attributes.OBJECTID > after).slice(0, Number(url.searchParams.get("resultRecordCount"))) }), { status: 200, headers: { "Content-Type": "application/json" } });
} });
assert.equal(paged.features.length, 3);
assert.equal(paged.lastObjectId, 3);
assert.equal(paged.exhausted, false);
assert.equal(madeUrls[0].searchParams.get("where"), "CASE_STEP_NUMBER=6 AND OBJECTID > 0 AND STATE_CODE IN ('TX')");
const nextPage = await fetchHudListings({ maxRecords: 3, afterObjectId: paged.nextObjectId, states: ["TX"], fetcher: async input => {
  const url = new URL(input); const after = Number(url.searchParams.get("where").match(/OBJECTID > (\d+)/)?.[1] || 0);
  return new Response(JSON.stringify({ features: feed.filter(x => x.attributes.OBJECTID > after).slice(0, Number(url.searchParams.get("resultRecordCount"))) }), { status: 200 });
} });
assert.equal(nextPage.features[0].attributes.OBJECTID, 4);
assert.equal(nextPage.exhausted, true);
assert.equal(nextPage.nextObjectId, 0, "cursor resets after reaching the end");

let retries = 0;
const retried = await fetchHudListings({ maxRecords: 1, fetcher: async () => { retries++; if (retries === 1) return new Response("busy", { status: 503 }); return new Response(JSON.stringify({ features: [feed[0]] }), { status: 200 }); } });
assert.equal(retries, 2); assert.equal(retried.features.length, 1);
let forbiddenCalls = 0;
await assert.rejects(fetchHudListings({ maxRecords: 1, fetcher: async () => { forbiddenCalls++; return new Response("forbidden", { status: 403 }); } }));
assert.equal(forbiddenCalls, 1, "access errors are not retried");

const property = { id: "HUD:10", address: "10 Main St", city: "Austin", state: "TX", zip: "78701", status: "Listed", sourceRecordId: "10", sourceAttributions: [{ name: "HUD", recordId: "10" }], price: null, arv: null, opportunityType: "On-market", dataCompleteness: .6, verification: "source-attributed" };
const first = compareExistingRecord(null, property); assert.equal(first.outcome, "inserted");
const duplicate = compareExistingRecord({ id: property.id, property_data: property }, structuredClone(property));
assert.equal(duplicate.outcome, "unchanged"); assert.equal(duplicate.property.id, property.id);
const updated = compareExistingRecord({ id: property.id, property_data: property }, { ...property, status: "Sale pending" });
assert.equal(updated.outcome, "updated");
assert.equal(matchesScoutCriteria(property, { state: "TX", opportunityType: "On-market" }), true);
assert.equal(matchesScoutCriteria(property, { maxPrice: 100000 }), false, "unknown price must not match a maximum-price alert");
console.log("Scout self-test passed: HUD pagination/cursor, state filters, transient retry, 4xx handling, property validation, duplicate/update detection, and unknown-price alert safety.");
