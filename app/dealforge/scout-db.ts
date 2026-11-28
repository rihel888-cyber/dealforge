import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";

const supabaseUrl = () => process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL || "";
const secret = () => process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY || "";
export const scoutDatabaseConfigured = () => Boolean(supabaseUrl() && secret());
const restUrl = (table: string, query = "") => `${supabaseUrl().replace(/\/$/, "")}/rest/v1/${table}${query ? `?${query}` : ""}`;
export async function dbRequest<T = unknown>(table: string, query = "", init: RequestInit = {}): Promise<T> {
  if (!scoutDatabaseConfigured()) throw new Error("Supabase is not configured. Set SUPABASE_URL and SUPABASE_SECRET_KEY (or SUPABASE_SERVICE_ROLE_KEY). Apply the Scout migration first.");
  const response = await fetch(restUrl(table, query), { ...init, headers: { apikey: secret(), Authorization: `Bearer ${secret()}`, Accept: "application/json", ...(init.body ? { "Content-Type": "application/json" } : {}), ...init.headers }, cache: "no-store" });
  if (!response.ok) throw new Error(`Supabase ${table} request returned HTTP ${response.status}: ${(await response.text()).slice(0, 700)}`);
  if (response.status === 204) return undefined as T;
  const text = await response.text(); return (text ? JSON.parse(text) : undefined) as T;
}
export async function upsertRows(table: string, rows: Record<string, unknown>[], conflict: string, chunkSize = 150) {
  for (let i = 0; i < rows.length; i += chunkSize) {
    const chunk = rows.slice(i, i + chunkSize);
    await dbRequest(table, `on_conflict=${encodeURIComponent(conflict)}`, { method: "POST", headers: { Prefer: "resolution=merge-duplicates,return=minimal" }, body: JSON.stringify(chunk) });
  }
}

const cookieName = "df_scout_workspace";
const workspaceSecret = () => secret();
const signature = (id: string) => createHmac("sha256", workspaceSecret()).update(id).digest("base64url");
export function workspaceFromRequest(request: Request) {
  const raw = request.headers.get("cookie")?.split(";").map(x => x.trim()).find(x => x.startsWith(`${cookieName}=`))?.slice(cookieName.length + 1);
  if (!raw) return { id: randomUUID(), cookie: true };
  const [id, sig] = decodeURIComponent(raw).split(".");
  if (!id || !sig) return { id: randomUUID(), cookie: true };
  const expected = Buffer.from(signature(id)), given = Buffer.from(sig);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return { id: randomUUID(), cookie: true };
  return { id, cookie: false };
}
export function workspaceCookie(id: string) { return `${cookieName}=${encodeURIComponent(`${id}.${signature(id)}`)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=31536000${process.env.NODE_ENV === "production" ? "; Secure" : ""}`; }
