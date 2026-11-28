import { NextResponse } from "next/server";
import { createHash } from "node:crypto";
import { dbRequest, scoutDatabaseConfigured, upsertRows, workspaceCookie, workspaceFromRequest } from "../../../../dealforge/scout-db";
import { HUD_SOURCE, ImportState } from "../../../../dealforge/import-pipeline";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
type Row = Record<string, any>;
const rows = async (table: string, query: string) => {
  const output: Row[] = [];
  for (let offset = 0; ; offset += 1000) {
    const part = await dbRequest<Row[]>(table, `${query}${query ? "&" : ""}limit=1000&offset=${offset}`);
    output.push(...part); if (part.length < 1000) return output;
  }
};
const byId = <T extends { id: string }>(...arrays: T[][]) => [...new Map(arrays.flat().map(x => [x.id, x])).values()];
function sourceFromRow(r: Row) { return { id: r.id, name: r.name, url: r.url, kind: r.kind, enabled: r.enabled, createdAt: r.config?.createdAt || r.updated_at, importedCount: Number(r.imported_count || 0), errorCount: Number(r.error_count || 0), adapterId: r.adapter_id || undefined, sourceType: r.source_type || undefined, coverage: r.coverage || undefined, category: r.category || undefined, accessMethod: r.access_method || undefined, updateFrequency: r.update_frequency || undefined, permissionNotes: r.permission_notes || undefined, lastCheckedAt: r.last_checked_at || undefined, lastSuccessAt: r.last_success_at || undefined, lastError: r.last_error || undefined, lastAttemptAt: r.config?.lastAttemptAt || undefined, adapterConfig: r.config || {} }; }
function alertFromRow(r: Row) { return { id: r.id, name: r.name, criteria: r.criteria || {}, enabled: r.enabled, createdAt: r.created_at, lastTriggeredAt: r.last_triggered_at || undefined, matchedIds: r.matched_property_ids || [] }; }
function notificationFromRow(r: Row) { return { id: r.id, alertId: r.alert_id || "", title: r.title, message: r.message, propertyId: r.property_id || "", createdAt: r.created_at, read: Boolean(r.read_at) }; }

export async function GET(request: Request) {
  if (!scoutDatabaseConfigured()) return NextResponse.json({ configured: false, reason: "Set Supabase project URL and server secret, then apply supabase/migrations/202611280001_dealforge_scout.sql." });
  try {
    const ws = workspaceFromRequest(request);
    const encoded = encodeURIComponent(ws.id);
    let workspaceRows = await dbRequest<Row[]>("scout_workspaces", `id=eq.${encoded}&select=state,saved_property_ids`);
    if (!workspaceRows.length) { await upsertRows("scout_workspaces", [{ id: ws.id, state: {}, saved_property_ids: [] }], "id", 1); workspaceRows = await dbRequest<Row[]>("scout_workspaces", `id=eq.${encoded}&select=state,saved_property_ids`); }
    const [sourceRows, propertyRows, scanRows, alertRows, notificationRows, savedRows, sourceErrors] = await Promise.all([
      rows("scout_sources", `select=*&or=(workspace_id.is.null,workspace_id.eq.${encoded})&order=updated_at.desc`),
      rows("scout_properties", `select=id,workspace_id,property_data&or=(workspace_id.is.null,workspace_id.eq.${encoded})&order=updated_at.desc`),
      dbRequest<Row[]>("scout_scan_runs", "select=*&order=finished_at.desc&limit=100"),
      dbRequest<Row[]>("scout_alerts", `workspace_id=eq.${encoded}&select=*&order=created_at.desc`),
      dbRequest<Row[]>("scout_notifications", `workspace_id=eq.${encoded}&select=*&order=created_at.desc&limit=200`),
      dbRequest<Row[]>("scout_saved_properties", `workspace_id=eq.${encoded}&select=property_id`),
      dbRequest<Row[]>("scout_source_errors", "select=id,source_id,occurred_at,retryable,message&order=occurred_at.desc&limit=100")
    ]);
    const stored = workspaceRows[0]?.state || {};
    const dbProperties = propertyRows.map(r => r.property_data).filter(Boolean);
    const logRows = scanRows.map(r => ({ id: r.id, scanId: r.id, sourceId: r.source_id || "", sourceName: r.source_name || "Scout", startedAt: r.started_at, finishedAt: r.finished_at || r.started_at, status: r.status, trigger: r.trigger, received: r.received || 0, imported: r.imported || 0, updated: r.updated || 0, unchanged: r.unchanged || 0, duplicates: r.duplicates || 0, rejected: r.rejected || 0, errors: r.errors || [] }));
    const successfulScanAt = logRows.filter(l=>l.status === "success" || l.status === "partial").map(l=>l.finishedAt).sort().at(-1);
    const result: ImportState = {
      sources: byId((stored.sources || []) as ImportState["sources"], sourceRows.map(sourceFromRow) as ImportState["sources"]),
      properties: byId((stored.properties || []) as ImportState["properties"], dbProperties as ImportState["properties"]),
      logs: byId((stored.logs || []) as ImportState["logs"], logRows as ImportState["logs"]).sort((a,b)=>b.finishedAt.localeCompare(a.finishedAt)).slice(0,200),
      alerts: byId((stored.alerts || []) as NonNullable<ImportState["alerts"]>, alertRows.map(alertFromRow) as NonNullable<ImportState["alerts"]>),
      notifications: byId((stored.notifications || []) as NonNullable<ImportState["notifications"]>, notificationRows.map(notificationFromRow) as NonNullable<ImportState["notifications"]>).slice(0,200),
      lastScanAt: [stored.lastScanAt, successfulScanAt].filter(Boolean).sort().at(-1),
      automation: stored.automation
    };
    if (!result.sources.some(s => s.id === HUD_SOURCE.id)) result.sources.unshift(HUD_SOURCE);
    return NextResponse.json({ configured: true, workspaceId: ws.id, state: result, sourceErrors: sourceErrors.map(e=>({ id:e.id,sourceId:e.source_id,occurredAt:e.occurred_at,retryable:e.retryable,message:e.message })), savedIds: [...new Set([...(workspaceRows[0]?.saved_property_ids || []), ...savedRows.map(r => r.property_id)])] }, { headers: { "Cache-Control": "no-store", ...(ws.cookie ? { "Set-Cookie": workspaceCookie(ws.id) } : {}) } });
  } catch (error) { return NextResponse.json({ error: error instanceof Error ? error.message : "Could not load Scout workspace." }, { status: 503, headers: { "Cache-Control": "no-store" } }); }
}

export async function PUT(request: Request) {
  if (!scoutDatabaseConfigured()) return NextResponse.json({ configured: false, error: "Supabase persistence is not configured." }, { status: 503 });
  try {
    const ws = workspaceFromRequest(request);
    if (ws.cookie) return NextResponse.json({ error: "Workspace session expired. Reload Scout to create a new session." }, { status: 401 });
    const body = await request.json();
    const state = body?.state as ImportState;
    if (!state || !Array.isArray(state.sources) || !Array.isArray(state.properties) || !Array.isArray(state.logs)) return NextResponse.json({ error: "Invalid Scout workspace payload." }, { status: 400 });
    const savedIds: string[] = Array.isArray(body.savedIds) ? [...new Set((body.savedIds as unknown[]).filter((x: unknown): x is string => typeof x === "string"))] : [];
    await upsertRows("scout_workspaces", [{ id: ws.id, state: { lastScanAt: state.lastScanAt, automation: state.automation || body.automation || {} }, saved_property_ids: savedIds, updated_at: new Date().toISOString() }], "id", 1);
    const sources = state.sources.map(s => ({ id: s.id, workspace_id: s.id === HUD_SOURCE.id ? null : ws.id, name: s.name, url: s.url, kind: s.kind, adapter_id: s.adapterId || null, enabled: s.enabled, source_type: s.sourceType || null, coverage: s.coverage || null, category: s.category || null, access_method: s.accessMethod || null, update_frequency: s.updateFrequency || null, permission_notes: s.permissionNotes || null, last_checked_at: s.lastCheckedAt || null, last_success_at: s.lastSuccessAt || null, last_error: s.lastError || null, imported_count: s.importedCount || 0, error_count: s.errorCount || 0, config: { ...(s.adapterConfig || {}), createdAt: s.createdAt, lastAttemptAt: s.lastAttemptAt } }));
    await upsertRows("scout_sources", sources, "id");
    const propertyRows = state.properties.map(p => {
      const isHud = p.sourceName === HUD_SOURCE.name || p.sourceAttributions?.some(a => a.name === HUD_SOURCE.name);
      const scope = isHud ? "global" : ws.id;
      const source = state.sources.find(s => s.name === p.sourceName) || state.sources.find(s => s.url === p.sourceUrl);
      return { id: p.id, workspace_id: isHud ? null : ws.id, scope_id: scope, address_key: `${p.state}|${(p.zip || "").replace(/\D/g, "")}|${p.address.toLowerCase().replace(/[^a-z0-9]/g, "")}`, source_id: source?.id || p.sourceName, source_record_id: p.sourceRecordId || null, source_name: p.sourceName, source_url: p.sourceUrl || null, source_fetched_at: p.sourceFetchedAt || null, state_code: p.state, county: p.county || null, zip: p.zip || null, opportunity_category: p.opportunityType, property_data: p, updated_at: new Date().toISOString() };
    });
    if (propertyRows.length) await upsertRows("scout_properties", propertyRows, "scope_id,address_key");
    const provenance = state.properties.flatMap(p => (p.sourceAttributions || []).map(a => ({ property_id: p.id, source_id: state.sources.find(s => s.name === a.name)?.id || a.name, source_record_id: a.recordId || "", source_name: a.name, source_url: a.url || null, fetched_at: a.fetchedAt, raw_record: {} })));
    if (provenance.length) await upsertRows("scout_property_provenance", provenance, "property_id,source_id,source_record_id");
    const logRows = state.logs.map(l => ({ id: l.id, source_id: l.sourceId, source_name: l.sourceName, trigger: l.trigger || (l.scanId ? "manual" : "file_import"), status: l.status, started_at: l.startedAt, finished_at: l.finishedAt, received: l.received, imported: l.imported, updated: l.updated || 0, unchanged: l.unchanged || 0, duplicates: l.duplicates, rejected: l.rejected, errors: l.errors || [], summary: { scanId: l.scanId || null } }));
    if (logRows.length) await upsertRows("scout_scan_runs", logRows, "id");
    const manualImports = state.properties.filter(p => p.sourceKind !== "demo" && p.sourceName !== HUD_SOURCE.name).map(p => {
      const source = state.sources.find(s => s.name === p.sourceName) || state.sources.find(s => s.url === p.sourceUrl);
      const log = state.logs.find(l => l.sourceId === source?.id);
      const scanId = log?.scanId || log?.id || null;
      const sourceId = source?.id || p.sourceName;
      const recordKey = p.sourceRecordId || p.id;
      return { id: createHash("sha256").update(`${scanId || "legacy"}|${sourceId}|${recordKey}`).digest("hex"), scan_id: scanId, source_id: sourceId, property_id: p.id, record_key: recordKey, outcome: "imported", raw_record: p };
    });
    if (manualImports.length) await upsertRows("scout_import_records", manualImports, "id");
    const sourceErrors = state.logs.filter(l => l.status === "error" || l.rejected > 0).map(l => ({ id: l.id, source_id: l.sourceId, scan_id: l.scanId || l.id, occurred_at: l.finishedAt, retryable: l.status === "error" && l.errors.some(e => /HTTP (429|5\d\d)|timeout|network/i.test(e)), message: (l.errors || []).join(" · ") || `${l.rejected} source records were rejected.`, detail: { status: l.status, rejected: l.rejected } }));
    if (sourceErrors.length) await upsertRows("scout_source_errors", sourceErrors, "id");
    const encoded = encodeURIComponent(ws.id);
    await dbRequest("scout_saved_properties", `workspace_id=eq.${encoded}`, { method: "DELETE", headers: { Prefer: "return=minimal" } });
    if (savedIds.length) await upsertRows("scout_saved_properties", savedIds.map(property_id => ({ workspace_id: ws.id, property_id })), "workspace_id,property_id");
    const alerts = (state.alerts || []).map(a => ({ id: a.id, workspace_id: ws.id, name: a.name, criteria: a.criteria, enabled: a.enabled, created_at: a.createdAt, last_triggered_at: a.lastTriggeredAt || null, matched_property_ids: a.matchedIds || [] }));
    await dbRequest("scout_alerts", `workspace_id=eq.${encoded}`, { method: "DELETE", headers: { Prefer: "return=minimal" } });
    if (alerts.length) await upsertRows("scout_alerts", alerts, "id");
    const notifications = (state.notifications || []).map(n => ({ id: n.id, workspace_id: ws.id, alert_id: n.alertId || null, property_id: n.propertyId || null, title: n.title, message: n.message, notification_type: "new_opportunity", created_at: n.createdAt, read_at: n.read ? n.createdAt : null, delivery_channel: "in_app", delivery_status: "pending_configuration" }));
    if (notifications.length) await upsertRows("scout_notifications", notifications, "id");
    return NextResponse.json({ configured: true, persisted: { sources: sources.length, properties: propertyRows.length, logs: logRows.length, alerts: alerts.length, saved: savedIds.length } }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) { return NextResponse.json({ error: error instanceof Error ? error.message : "Could not save Scout workspace." }, { status: 503 }); }
}
