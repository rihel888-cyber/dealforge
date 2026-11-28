const endpoint = "https://egis.hud.gov/arcgis/rest/services/cpdmaps/HudSfReo/MapServer/1/query";
const fields = "OBJECTID,CASE_NUM,CASE_STEP_NUMBER,CITY,STATE_CODE,DISPLAY_ZIP_CODE,MAP_LATITUDE,MAP_LONGITUDE,DATE_ACQUIRED,ADDRESS";

async function retry(fn, attempts = 3) {
  let last;
  for (let i = 0; i < attempts; i++) {
    try { return await fn(); }
    catch (error) { last = error; if (i + 1 === attempts || error?.retryable === false) break; await new Promise(r => setTimeout(r, 350 * 2 ** i)); }
  }
  throw last;
}

export async function fetchHudListings({ maxRecords = 10000, states = [], afterObjectId = 0, fetcher = fetch } = {}) {
  const features = []; let lastObjectId = Number(afterObjectId) || 0, exhausted = false;
  for (let offset = 0; offset < maxRecords; offset += 1000) {
    const url = new URL(endpoint);
    const normalizedStates = [...new Set(states.map(x => String(x).trim().toUpperCase()).filter(x => /^[A-Z]{2}$/.test(x)))];
    const pageSize = Math.min(1000, maxRecords - offset);
    const clauses = ["CASE_STEP_NUMBER=6", `OBJECTID > ${lastObjectId}`];
    if (normalizedStates.length) clauses.push(`STATE_CODE IN (${normalizedStates.map(x => `'${x}'`).join(",")})`);
    url.search = new URLSearchParams({ where: clauses.join(" AND "), outFields: fields, returnGeometry: "false", orderByFields: "OBJECTID ASC", resultRecordCount: String(pageSize), resultOffset: "0", f: "json" }).toString();
    const result = await retry(async () => {
      const response = await fetcher(url, { headers: { Accept: "application/json" }, signal: AbortSignal.timeout(25_000) });
      if (!response.ok) { const e = new Error(`HUD eGIS HTTP ${response.status}`); e.retryable = response.status === 429 || response.status >= 500; throw e; }
      const data = await response.json();
      if (data.error) { const e = new Error(data.error.message || "HUD layer query failed"); e.retryable = false; throw e; }
      return data;
    });
    const page = Array.isArray(result.features) ? result.features : [];
    features.push(...page);
    const ids = page.map(feature=>Number(feature.attributes?.OBJECTID)).filter(Number.isFinite);
    if (ids.length) lastObjectId = Math.max(lastObjectId, ...ids);
    if (!page.length) { exhausted = true; break; }
    if (!result.exceededTransferLimit && page.length < pageSize) { exhausted = true; break; }
  }
  return { features, scannedAt: new Date().toISOString(), sourceUrl: endpoint, lastObjectId, exhausted, nextObjectId: exhausted ? 0 : lastObjectId };
}

export const HUD_LAYER_URL = endpoint;
