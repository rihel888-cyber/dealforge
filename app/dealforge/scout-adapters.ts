import { retryTransient } from "./import-pipeline";

const HUD_LAYER = "https://egis.hud.gov/arcgis/rest/services/cpdmaps/HudSfReo/MapServer/1/query";
const HUD_FIELDS = "OBJECTID,CASE_NUM,CASE_STEP_NUMBER,STREET_NUM,DIRECTION_PREFIX,STREET_NAME,CITY,STATE_CODE,DISPLAY_ZIP_CODE,MAP_LATITUDE,MAP_LONGITUDE,DATE_ACQUIRED,ADDRESS";
export type HudFeature = { attributes: Record<string, string | number | null> };

/** Official public HUD eGIS feature query. Only CASE_STEP_NUMBER=6 (HUD-described public listings) is ingested. */
export async function fetchHudPublicListings(fetcher: typeof fetch = fetch) {
  const all: HudFeature[] = []; let offset = 0, more = true;
  while (more && offset < 10000) {
    const url = new URL(HUD_LAYER); url.search = new URLSearchParams({ where: "CASE_STEP_NUMBER=6", outFields: HUD_FIELDS, returnGeometry: "false", orderByFields: "OBJECTID ASC", resultRecordCount: "1000", resultOffset: String(offset), f: "json" }).toString();
    const payload = await retryTransient(async () => {
      const response = await fetcher(url, { headers: { Accept: "application/json" }, signal: AbortSignal.timeout(20_000), cache: "no-store" });
      if (!response.ok) throw new Error(`HUD eGIS returned HTTP ${response.status}.`);
      const body = await response.json() as { error?: { message?: string }; features?: HudFeature[]; exceededTransferLimit?: boolean };
      if (body.error) throw new Error(body.error.message || "HUD eGIS query failed.");
      return body;
    }, 3, 300, error => !(error instanceof Error && /HTTP 4\d\d/.test(error.message)));
    const features = Array.isArray(payload.features) ? payload.features : [];
    all.push(...features); offset += features.length; more = Boolean(payload.exceededTransferLimit) || features.length === 1000;
    if (!features.length) more = false;
  }
  if (all.length >= 10000 && more) throw new Error("HUD layer exceeded the 10,000 record scan safety limit; narrow the source query before importing.");
  return { features: all, scannedAt: new Date().toISOString(), sourceUrl: HUD_LAYER, capped: all.length >= 10000 };
}
