import { NextResponse } from "next/server";
import { fetchHudPublicListings } from "../../../../dealforge/scout-adapters";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => ({}));
    if (body?.sourceId !== "hud-reo-public-listings") return NextResponse.json({ error: "No automatic adapter is configured for that source. Use an authorized CSV/JSON import for manual feeds." }, { status: 400 });
    const result = await fetchHudPublicListings();
    return NextResponse.json(result, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Source scan failed.";
    return NextResponse.json({ error: message }, { status: 502, headers: { "Cache-Control": "no-store" } });
  }
}
