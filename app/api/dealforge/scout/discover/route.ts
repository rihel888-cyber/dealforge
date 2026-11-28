import { NextResponse } from "next/server";
import { retryTransient } from "../../../../dealforge/import-pipeline";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => ({}));
    const query = typeof body?.query === "string" ? body.query.trim().slice(0, 120) : "";
    if (query.length < 2) return NextResponse.json({ error: "Enter at least two search characters." }, { status: 400 });
    const url = new URL("https://api.gsa.gov/technology/datagov/v4/search");
    url.searchParams.set("q", query); url.searchParams.set("per_page", "15");
    const key = process.env.DATA_GOV_API_KEY || "DEMO_KEY";
    const response = await retryTransient(async () => {
      const r = await fetch(url, { headers: { "X-Api-Key": key, Accept: "application/json" }, signal: AbortSignal.timeout(12_000), cache: "no-store" });
      if (!r.ok) throw new Error(`Data.gov returned HTTP ${r.status}${r.status === 403 ? ". Configure DATA_GOV_API_KEY for a free key." : r.status === 429 ? ". The exploratory DEMO_KEY is rate limited; retry later or configure a free key." : "."}`);
      return r.json() as Promise<{ results?: Array<Record<string, unknown>> }>;
    }, 2, 300, error => !(error instanceof Error && /HTTP 4\d\d/.test(error.message)));
    const candidates = (response.results || []).map(r => {
      const dcat = r.dcat && typeof r.dcat === "object" ? r.dcat as Record<string, unknown> : {};
      const distributions = Array.isArray(dcat.distribution) ? dcat.distribution as Array<Record<string, unknown>> : [];
      return { id: String(dcat.identifier || r.id || r.title || crypto.randomUUID()), name: String(dcat.title || r.title || "Untitled dataset"), description: String(dcat.description || r.description || ""), publisher: String((dcat.publisher as Record<string, unknown> | undefined)?.name || r.organization || "Publisher not reported"), accessLevel: String(dcat.accessLevel || r.accessLevel || "Not reported"), license: String(dcat.license || "Not reported"), landingPage: String(dcat.landingPage || r.landingPage || ""), coverage: String(dcat.spatial || "Not reported"), updateFrequency: String(dcat.accrualPeriodicity || "Not reported"), lastModified: String(dcat.modified || r.last_harvested_date || "Not reported"), distributions: distributions.slice(0, 8).map(x => ({ title: String(x.title || x.description || "Resource"), url: String(x.accessURL || x.downloadURL || ""), format: String(x.mediaType || x.format || "Unknown") })) };
    });
    return NextResponse.json({ candidates, discoveryMethod: process.env.DATA_GOV_API_KEY ? "Data.gov catalog API" : "Data.gov exploratory DEMO_KEY (manual requests only; low rate limit)", discoveredAt: new Date().toISOString() }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Dataset search failed.";
    return NextResponse.json({ error: message }, { status: 502, headers: { "Cache-Control": "no-store" } });
  }
}
