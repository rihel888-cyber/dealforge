import { properties, Property, PropertySourceKind, PropertyVerification } from "./data";

export type PropertySourceAdapter = {
  id: string;
  kind: PropertySourceKind;
  label: string;
  listProperties(): Promise<readonly Property[]>;
};

export type SourceDirectoryEntry = {
  kind: PropertySourceKind;
  label: string;
  state: "available" | "integration-required";
  description: string;
};

export type PublicSourceCatalogEntry = { id: string; name: string; sourceType: string; coverage: string; url: string; method: string; cadence: string; setup: string; status: "Public portal" | "Public catalog API" | "Jurisdiction-specific" };
export const publicSourceCatalog: readonly PublicSourceCatalogEntry[] = [
  { id: "hud-homestore", name: "HUD HomeStore", sourceType: "Federal REO listings", coverage: "Nationwide", url: "https://www.hudhomestore.gov/", method: "Public search portal; no general data feed confirmed", cadence: "Inventory changes as properties are listed", setup: "Open the official listing portal; use a permitted feed or manual export if HUD provides one for your use case.", status: "Public portal" },
  { id: "gsa-real-estate", name: "GSA Real Estate Sales", sourceType: "Federal surplus property / auction", coverage: "Nationwide + territories", url: "https://realestatesales.gov/", method: "Public sales portal; auction partner workflows may apply", cadence: "Per sale/event", setup: "Review sale terms and property-specific bid documents at source.", status: "Public portal" },
  { id: "usagov-gov-sales", name: "USAGov Government Real Estate Sales", sourceType: "Official source directory", coverage: "Nationwide", url: "https://www.usa.gov/real-estate-sales", method: "Official links to HUD, USDA, FDIC, Treasury, USMS and Fannie Mae portals", cadence: "Directory maintained by USAGov", setup: "Follow the linked agency's access and sale process; this directory is not a property feed.", status: "Public portal" },
  { id: "data-gov", name: "Data.gov Catalog", sourceType: "Open-data dataset metadata", coverage: "Federal, state, local, tribal", url: "https://catalog.data.gov/", method: "Public CKAN metadata search; catalog contains dataset descriptions/URLs, not property records", cadence: "Publisher dependent", setup: "Search dataset metadata, review its license and access terms, then import a permitted CSV/JSON resource.", status: "Public catalog API" },
  { id: "county-assessor", name: "County assessor / GIS portals", sourceType: "Assessment / parcel records", coverage: "County-specific", url: "https://www.usa.gov/local-governments", method: "Portal download, open-data API, or records request varies by county", cadence: "County-specific; often periodic", setup: "Confirm reuse terms, fields, and update schedule with each county.", status: "Jurisdiction-specific" },
  { id: "county-auctions", name: "County clerk / sheriff / treasurer sale notices", sourceType: "Foreclosure, sheriff, tax sale notices", coverage: "County-specific", url: "https://www.usa.gov/local-governments", method: "Official notice, portal, or contracted auction platform; varies by jurisdiction", cadence: "Sale-calendar dependent", setup: "Use official county notices and verify case status, title, redemption, and bidding rules.", status: "Jurisdiction-specific" },
];

export const sourceDirectory: readonly SourceDirectoryEntry[] = [
  { kind: "demo", label: "DealForge sample dataset", state: "available", description: "Fictional records and illustrative estimates for product exploration." },
  { kind: "imported", label: "Investor file import", state: "integration-required", description: "Designed for user-supplied CSV or spreadsheet records with import provenance." },
  { kind: "public-record", label: "Public property records", state: "integration-required", description: "Requires an approved public-record feed and jurisdiction-specific source attribution." },
  { kind: "third-party", label: "Licensed property data", state: "integration-required", description: "Requires a licensed provider integration and its usage terms." },
  { kind: "user-created", label: "User-created property", state: "integration-required", description: "Designed for properties entered and maintained by the workspace user." },
];

export const demoPropertySource: PropertySourceAdapter = {
  id: "dealforge-demo-v1",
  kind: "demo",
  label: "DealForge sample dataset",
  async listProperties() { return properties; },
};

/** A small registry keeps provider-specific access behind one normalized property interface. */
export class PropertySourceRegistry {
  private readonly adapters = new Map<string, PropertySourceAdapter>();
  register(adapter: PropertySourceAdapter) {
    if (this.adapters.has(adapter.id)) throw new Error(`Property source already registered: ${adapter.id}`);
    this.adapters.set(adapter.id, adapter);
  }
  list() { return [...this.adapters.values()]; }
  async load(id: string): Promise<readonly Property[]> {
    const source = this.adapters.get(id);
    if (!source) throw new Error(`Unknown property source: ${id}`);
    const rows = await source.listProperties();
    return rows.map(row => ({ ...row, sourceKind: source.kind, sourceName: source.label }));
  }
}

export const propertySourceRegistry = new PropertySourceRegistry();
propertySourceRegistry.register(demoPropertySource);

export function getRecordTrustLabel(kind: PropertySourceKind, verification: PropertyVerification) {
  if (kind === "demo" || verification === "illustrative") return "Illustrative demo";
  if (verification === "verified") return "Verified source record";
  if (verification === "source-attributed") return "Source attributed";
  return "Unverified record";
}
