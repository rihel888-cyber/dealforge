import { createHash, randomUUID } from "node:crypto";
import { fetchHudListings } from "./adapters/hud.mjs";
import { compareExistingRecord, matchesScoutCriteria } from "./record-utils.mjs";

const base = process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;
const trigger = process.argv.includes("--manual") ? "manual" : "scheduled";
if (!base || !key) {
  if (process.argv.includes("--dry-run")) {
    const { features } = await fetchHudListings({ maxRecords: 100 });
    const valid = features.filter(f => f.attributes?.ADDRESS && f.attributes?.CITY && /^[A-Z]{2}$/.test(String(f.attributes?.STATE_CODE || "")));
    console.log(JSON.stringify({ status: "dry_run", received: features.length, validRecords: valid.length, source: "HUD eGIS public listings, step 6", databaseWrites: 0 }));
    await new Promise(resolve => setTimeout(resolve, 150));
    process.exit(0);
  }
  console.error("Scout runner is not configured: set SUPABASE_URL and SUPABASE_SECRET_KEY in the environment. Use --dry-run to test the public source adapter without database writes."); process.exit(2);
}
const rest = `${base.replace(/\/$/, "")}/rest/v1`;
async function request(path, init = {}, attempts = 3) {
  let last;
  for (let i = 0; i < attempts; i++) {
    try {
      const response = await fetch(`${rest}/${path}`, { ...init, headers: { apikey: key, Authorization: `Bearer ${key}`, Accept: "application/json", ...(init.body ? { "Content-Type": "application/json" } : {}), ...init.headers }, signal: AbortSignal.timeout(30_000) });
      if (!response.ok) { const detail = (await response.text()).slice(0, 1000); const e = new Error(`Supabase returned HTTP ${response.status}: ${detail}`); e.retryable = response.status === 429 || response.status >= 500; throw e; }
      // PostgREST may return an empty body for writes using `return=minimal`.
      // Read as text first so any successful no-content response avoids JSON parsing.
      const body = await response.text();
      return body ? JSON.parse(body) : null;
    } catch (e) { last = e; if (i + 1 === attempts || e.retryable === false) break; await new Promise(r => setTimeout(r, 400 * 2 ** i)); }
  }
  throw last;
}
async function all(path) {
  const out = [];
  for (let offset = 0; ; offset += 1000) { const part = await request(`${path}${path.includes("?") ? "&" : "?"}limit=1000&offset=${offset}`); out.push(...part); if (part.length < 1000) return out; }
}
async function upsert(table, data, conflict, batch = 150) {
  for (let i = 0; i < data.length; i += batch) await request(`${table}?on_conflict=${encodeURIComponent(conflict)}`, { method: "POST", headers: { Prefer: "resolution=merge-duplicates,return=minimal" }, body: JSON.stringify(data.slice(i, i + batch)) });
}
const normAddress = x => String(x || "").toLowerCase().replace(/[^a-z0-9]/g, "");
const addressKey = p => `${p.state}|${String(p.zip || "").replace(/\D/g, "")}|${normAddress(p.address)}`;
const stableId = x => createHash("sha256").update(x).digest("hex");
const freqMs = { hourly: 60 * 60_000, daily: 24 * 60 * 60_000, weekly: 7 * 24 * 60 * 60_000 };
function isDue(workspaces, lastRun) {
  const now = Date.now();
  return workspaces.some(w => {
    const automation = w.state?.automation || {};
    if (!automation.enabled || !freqMs[automation.frequency]) return false;
    return !lastRun || now - new Date(lastRun).getTime() >= freqMs[automation.frequency];
  });
}
function normalize(attributes, source, fetchedAt) {
  const address = String(attributes.ADDRESS || "").trim(), city = String(attributes.CITY || "").trim(), state = String(attributes.STATE_CODE || "").trim().toUpperCase();
  if (!address || !city || !/^[A-Z]{2}$/.test(state)) return null;
  const recordId = String(attributes.OBJECTID ?? attributes.CASE_NUM ?? "");
  const zip = String(attributes.DISPLAY_ZIP_CODE || "");
  const lat = Number(attributes.MAP_LATITUDE), lng = Number(attributes.MAP_LONGITUDE);
  const completeness = [address, city, state, zip, Number.isFinite(lat), Number.isFinite(lng)].filter(Boolean).length / 6;
  return {
    id: `hud-reo-public-listings:${recordId || `${state}-${zip}-${normAddress(address)}`}`,
    address, city, county: "", state, zip, price: null, priceLabel: "Not reported", arv: null, rehab: null, beds: null, baths: null, sqft: null, lot: null, year: null,
    type: "Single family", status: "HUD publicly listed · step 6", strategy: "Unspecified", lat: Number.isFinite(lat) ? lat : null, lng: Number.isFinite(lng) ? lng : null,
    image: "", images: [], description: "Imported from HUD's public REO layer. Verify property and sale details with HUD; this source does not report asking price or ARV.", distressed: false,
    sourceKind: "public-record", sourceName: source.name, verification: "source-attributed", sourceUrl: source.url, sourceRecordId: recordId, sourceFetchedAt: fetchedAt,
    sourceAttributions: [{ kind: "public-record", name: source.name, url: source.url, recordId, fetchedAt }], estimatedRentMonthly: null, estimatedOperatingCostsMonthly: null, estimatedCashFlowMonthly: null,
    opportunityType: "On-market", importedAt: fetchedAt, dataCompleteness: completeness,
    qualityWarnings: ["No source price or opening bid supplied.", "No sourced ARV supplied; valuation analysis is incomplete.", ...(!Number.isFinite(lat) || !Number.isFinite(lng) ? ["Coordinates unavailable; excluded from map markers."] : [])],
    sourceAcquiredAt: attributes.DATE_ACQUIRED || null, caseNumber: attributes.CASE_NUM || null
  };
}
const startedAt = new Date().toISOString();
let scanId = randomUUID(), source = null;
await upsert("scout_scan_runs", [{ id: scanId, source_id: null, source_name: "DealForge Scout", trigger, status: "running", started_at: startedAt, received: 0, imported: 0, updated: 0, unchanged: 0, duplicates: 0, rejected: 0, errors: [], summary: {} }], "id", 1);
try {
  const workspaces = await all("scout_workspaces?select=id,state");
  const latest = await request("scout_scan_runs?select=finished_at&status=in.(success,partial)&order=finished_at.desc&limit=1");
  const lastRun = latest?.[0]?.finished_at;
  if (trigger === "scheduled" && !isDue(workspaces, lastRun)) {
    const finishedAt = new Date().toISOString();
    await upsert("scout_scan_runs", [{ id: scanId, source_name: "DealForge Scout", trigger, status: "skipped", started_at: startedAt, finished_at: finishedAt, errors: [], summary: { reason: "No enabled workspace schedule is due." } }], "id", 1);
    console.log(JSON.stringify({ status: "skipped", reason: "No enabled workspace schedule is due.", lastRun: lastRun || null })); process.exit(0);
  }
  const sources = await request("scout_sources?select=*&enabled=eq.true&adapter_id=eq.hud-reo-public-listings&limit=20");
  source = sources?.[0];
  if (!source) throw new Error("No enabled source has an implemented adapter.");
  const selectedWorkspaces = trigger === "scheduled" ? workspaces.filter(w => w.state?.automation?.enabled && freqMs[w.state?.automation?.frequency]) : workspaces;
  const configuredLimits = selectedWorkspaces.map(w => Number(w.state?.automation?.maxRecords)).filter(n => Number.isFinite(n) && n > 0);
  const maxRecords = Math.min(10000, configuredLimits.length ? Math.min(...configuredLimits) : 10000);
  const requestedScopes = selectedWorkspaces.map(w => String(w.state?.automation?.stateScope || "").trim()).filter(Boolean);
  const invalidScopes = requestedScopes.filter(scope => scope.split(/[\s,]+/).some(code => !/^[A-Za-z]{2}$/.test(code)));
  if (invalidScopes.length) throw new Error(`Invalid state scope: ${invalidScopes[0]}. Use two-letter state codes separated by spaces or commas.`);
  const scopes = selectedWorkspaces.map(w => String(w.state?.automation?.stateScope || "").split(/[\s,]+/).map(x => x.trim().toUpperCase()).filter(x => /^[A-Z]{2}$/.test(x)));
  const states = scopes.length && scopes.every(x => x.length) ? [...new Set(scopes.flat())] : [];
  const fetchedAt = new Date().toISOString();
  const { features, nextObjectId, exhausted } = await fetchHudListings({ maxRecords, states, afterObjectId: Number(source.config?.cursor || 0) });
  const incoming = features.map(f => normalize(f.attributes || {}, source, fetchedAt));
  const rejectedRecords = incoming.filter(x => !x);
  const properties = incoming.filter(Boolean);
  const current = await all("scout_properties?select=id,address_key,source_record_id,property_data&scope_id=eq.global");
  const byAddress = new Map(current.map(row => [row.address_key, row]));
  const byRecord = new Map(current.filter(row => row.source_record_id).map(row => [String(row.source_record_id), row]));
  let added = 0, updated = 0, unchanged = 0, duplicates = 0;
  const propertyRows = [], provenanceRows = [], importRows = [], changedProperties = [], newProperties = [];
  for (const rawFeature of features) {
    let p = normalize(rawFeature.attributes || {}, source, fetchedAt); if (!p) continue;
    const keyAddress = addressKey(p), prior = byRecord.get(p.sourceRecordId) || byAddress.get(keyAddress), comparison = compareExistingRecord(prior, p);
    p = comparison.property;
    if (prior) { duplicates++; if (comparison.changed) { updated++; changedProperties.push(p); } else unchanged++; }
    else { added++; changedProperties.push(p); newProperties.push(p); }
    const id = p.id;
    propertyRows.push({ id, workspace_id: null, scope_id: "global", address_key: keyAddress, source_id: source.id, source_record_id: p.sourceRecordId || null, source_name: source.name, source_url: source.url, source_fetched_at: fetchedAt, state_code: p.state, county: null, zip: p.zip, opportunity_category: p.opportunityType, property_data: p, updated_at: fetchedAt });
    const attributes = rawFeature.attributes || {};
    provenanceRows.push({ property_id: id, source_id: source.id, source_record_id: p.sourceRecordId || "", source_name: source.name, source_url: source.url, fetched_at: fetchedAt, raw_record: attributes });
    importRows.push({ id: stableId(`${scanId}|${source.id}|${p.sourceRecordId || keyAddress}`), scan_id: scanId, source_id: source.id, property_id: id, record_key: p.sourceRecordId || keyAddress, outcome: comparison.outcome, raw_record: attributes });
  }
  await upsert("scout_properties", propertyRows, "scope_id,address_key");
  await upsert("scout_property_provenance", provenanceRows, "property_id,source_id,source_record_id");
  await upsert("scout_import_records", importRows, "id");

  const alerts = await all("scout_alerts?select=*&enabled=eq.true");
  const notificationRows = [];
  for (const alert of alerts) {
    const matched = newProperties.filter(p => matchesScoutCriteria(p, alert.criteria));
    for (const p of matched) {
      const id = stableId(`${alert.workspace_id}|${alert.id}|${p.id}|new_opportunity`);
      const emailTo = workspaces.find(w => w.id === alert.workspace_id)?.state?.automation?.notificationEmail || null;
      notificationRows.push({ id, workspace_id: alert.workspace_id, alert_id: alert.id, property_id: p.id, title: alert.name, message: `${p.address}, ${p.city}, ${p.state} matched a new source opportunity alert.`, notification_type: "new_opportunity", created_at: fetchedAt, delivery_channel: emailTo ? "email" : "in_app", delivery_status: emailTo ? "pending_email_provider" : "in_app", email_to: emailTo });
    }
    if (matched.length) await upsert("scout_alerts", [{ ...alert, last_triggered_at: fetchedAt, matched_property_ids: [...new Set([...(alert.matched_property_ids || []), ...matched.map(p => p.id)])] }], "id", 1);
  }
  if (notificationRows.length) await upsert("scout_notifications", notificationRows, "id");
  if (rejectedRecords.length) {
    const errors = rejectedRecords.slice(0, 200).map((_, i) => ({ id: randomUUID(), source_id: source.id, scan_id: scanId, occurred_at: fetchedAt, retryable: false, message: "Record missing a usable address, city, or state code.", detail: {} }));
    await upsert("scout_source_errors", errors, "id");
  }
  const finishedAt = new Date().toISOString(), status = rejectedRecords.length ? "partial" : "success";
  const nextSource = { ...source, config: { ...(source.config || {}), cursor: nextObjectId, cursorReset: exhausted, cursorUpdatedAt: finishedAt } };
  await upsert("scout_sources", [{ ...nextSource, last_checked_at: finishedAt, last_success_at: finishedAt, last_error: null, imported_count: Number(source.imported_count || 0) + added, error_count: Number(source.error_count || 0) + rejectedRecords.length, updated_at: finishedAt }], "id", 1);
  const summary = { sourceId: source.id, trigger, recordsReceived: features.length, newRecords: added, updatedRecords: updated, unchangedRecords: unchanged, duplicateMatches: duplicates, rejectedRecords: rejectedRecords.length, alertNotifications: notificationRows.length, geographicCoverage: [...new Set(properties.map(p => p.state))].sort(), categories: { "On-market": properties.length }, incrementalCursor: nextObjectId, cursorReset: exhausted };
  await upsert("scout_scan_runs", [{ id: scanId, source_id: source.id, source_name: source.name, trigger, status, started_at: startedAt, finished_at: finishedAt, received: features.length, imported: added, updated, unchanged, duplicates, rejected: rejectedRecords.length, errors: rejectedRecords.length ? ["Some HUD records did not contain required address fields."] : [], summary }], "id", 1);
  console.log(JSON.stringify({ status, scanId, ...summary }));
} catch (error) {
  const finishedAt = new Date().toISOString(), message = error instanceof Error ? error.message : String(error);
  if (source) {
    await upsert("scout_sources", [{ ...source, last_checked_at: finishedAt, last_error: message, error_count: Number(source.error_count || 0) + 1, updated_at: finishedAt }], "id", 1).catch(() => {});
    await upsert("scout_source_errors", [{ id: randomUUID(), source_id: source.id, scan_id: scanId, occurred_at: finishedAt, retryable: /HTTP (429|5\d\d)/.test(message), message, detail: { trigger } }], "id", 1).catch(() => {});
  }
  await upsert("scout_scan_runs", [{ id: scanId, source_id: source?.id || null, source_name: source?.name || "DealForge Scout", trigger, status: "error", started_at: startedAt, finished_at: finishedAt, received: 0, imported: 0, updated: 0, unchanged: 0, duplicates: 0, rejected: 0, errors: [message], summary: {} }], "id", 1).catch(() => {});
  console.error(JSON.stringify({ status: "error", scanId, message })); process.exitCode = 1;
}
