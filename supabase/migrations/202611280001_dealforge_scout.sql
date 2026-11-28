-- DealForge Scout persistence. This migration is additive; it does not drop or rewrite local/browser data.
create table if not exists public.scout_workspaces (
  id text primary key,
  state jsonb not null default '{}'::jsonb,
  saved_property_ids text[] not null default '{}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.scout_sources (
  id text primary key,
  workspace_id text references public.scout_workspaces(id) on delete cascade,
  name text not null,
  url text not null default '',
  kind text not null default 'public-record',
  adapter_id text,
  enabled boolean not null default false,
  source_type text,
  coverage text,
  category text,
  access_method text,
  update_frequency text,
  permission_notes text,
  last_checked_at timestamptz,
  last_success_at timestamptz,
  last_error text,
  imported_count bigint not null default 0,
  error_count bigint not null default 0,
  config jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

create table if not exists public.scout_properties (
  id text primary key,
  workspace_id text references public.scout_workspaces(id) on delete cascade,
  scope_id text not null,
  address_key text not null,
  source_id text,
  source_record_id text,
  source_name text not null,
  source_url text,
  source_fetched_at timestamptz,
  state_code text,
  county text,
  zip text,
  opportunity_category text,
  property_data jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(scope_id, address_key)
);
create index if not exists scout_properties_geo_idx on public.scout_properties(state_code, county, zip);
create index if not exists scout_properties_category_idx on public.scout_properties(opportunity_category);

create table if not exists public.scout_scan_runs (
  id text primary key,
  source_id text,
  source_name text,
  trigger text not null default 'manual',
  status text not null,
  started_at timestamptz not null,
  finished_at timestamptz,
  received integer not null default 0,
  imported integer not null default 0,
  updated integer not null default 0,
  unchanged integer not null default 0,
  duplicates integer not null default 0,
  rejected integer not null default 0,
  errors jsonb not null default '[]'::jsonb,
  summary jsonb not null default '{}'::jsonb
);
create index if not exists scout_scan_runs_finished_idx on public.scout_scan_runs(finished_at desc);

create table if not exists public.scout_import_records (
  id text primary key,
  scan_id text references public.scout_scan_runs(id) on delete cascade,
  source_id text not null,
  property_id text,
  record_key text not null,
  outcome text not null,
  raw_record jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  unique(scan_id, source_id, record_key)
);

create table if not exists public.scout_property_provenance (
  property_id text not null,
  source_id text not null,
  source_record_id text not null default '',
  source_name text not null,
  source_url text,
  fetched_at timestamptz not null,
  raw_record jsonb not null default '{}'::jsonb,
  primary key(property_id, source_id, source_record_id)
);

create table if not exists public.scout_source_errors (
  id text primary key,
  source_id text not null,
  scan_id text,
  occurred_at timestamptz not null default now(),
  retryable boolean not null default false,
  message text not null,
  detail jsonb not null default '{}'::jsonb
);
create index if not exists scout_source_errors_source_idx on public.scout_source_errors(source_id, occurred_at desc);

create table if not exists public.scout_alerts (
  id text primary key,
  workspace_id text not null references public.scout_workspaces(id) on delete cascade,
  name text not null,
  criteria jsonb not null default '{}'::jsonb,
  enabled boolean not null default true,
  created_at timestamptz not null default now(),
  last_triggered_at timestamptz,
  matched_property_ids text[] not null default '{}'
);
create index if not exists scout_alerts_workspace_idx on public.scout_alerts(workspace_id, enabled);

create table if not exists public.scout_saved_properties (
  workspace_id text not null references public.scout_workspaces(id) on delete cascade,
  property_id text not null,
  created_at timestamptz not null default now(),
  primary key(workspace_id, property_id)
);

create table if not exists public.scout_notifications (
  id text primary key,
  workspace_id text not null references public.scout_workspaces(id) on delete cascade,
  alert_id text,
  property_id text,
  title text not null,
  message text not null,
  notification_type text not null default 'new_opportunity',
  created_at timestamptz not null default now(),
  read_at timestamptz,
  delivery_channel text not null default 'in_app',
  delivery_status text not null default 'pending_configuration',
  email_to text,
  email_sent_at timestamptz,
  unique(workspace_id, alert_id, property_id, notification_type)
);
create index if not exists scout_notifications_workspace_idx on public.scout_notifications(workspace_id, created_at desc);

alter table public.scout_workspaces enable row level security;
alter table public.scout_sources enable row level security;
alter table public.scout_properties enable row level security;
alter table public.scout_scan_runs enable row level security;
alter table public.scout_import_records enable row level security;
alter table public.scout_property_provenance enable row level security;
alter table public.scout_source_errors enable row level security;
alter table public.scout_alerts enable row level security;
alter table public.scout_saved_properties enable row level security;
alter table public.scout_notifications enable row level security;

revoke all on public.scout_workspaces, public.scout_sources, public.scout_properties,
  public.scout_scan_runs, public.scout_import_records, public.scout_property_provenance,
  public.scout_source_errors, public.scout_alerts, public.scout_saved_properties,
  public.scout_notifications from anon, authenticated;
grant select, insert, update, delete on public.scout_workspaces, public.scout_sources,
  public.scout_properties, public.scout_scan_runs, public.scout_import_records,
  public.scout_property_provenance, public.scout_source_errors, public.scout_alerts,
  public.scout_saved_properties, public.scout_notifications to service_role;

insert into public.scout_sources(id, name, url, kind, adapter_id, enabled, source_type, coverage, category, access_method, update_frequency, permission_notes, config)
values ('hud-reo-public-listings', 'HUD eGIS · Public REO Listings', 'https://egis.hud.gov/arcgis/rest/services/cpdmaps/HudSfReo/MapServer/1', 'public-record', 'hud-reo-public-listings', true, 'Government REO / public sale listing', 'United States', 'On-market / HUD REO', 'Public ArcGIS REST JSON query · CASE_STEP_NUMBER = 6 only', 'Manual scan until the GitHub Actions workflow is configured', 'HUD eGIS public query layer. Step 6 is publicly listed. Steps 1–5 are not yet listed; steps 7–10 are sold or closed and excluded. Retain attribution and review reuse conditions.', '{"maximumRecords":10000,"category":"On-market","where":"CASE_STEP_NUMBER=6"}'::jsonb)
on conflict (id) do nothing;

insert into public.scout_sources(id, name, url, kind, adapter_id, enabled, source_type, coverage, category, access_method, update_frequency, permission_notes, config)
values ('gsa-disposal-inventory', 'GSA Real Property Utilization & Disposal', 'https://disposal.gsa.gov/', 'public-record', 'manual-review', false, 'Federal public property disposition', 'United States', 'Government disposal / public sale', 'Public GSA disposition portal; user review only', 'Not monitored', 'GSA publicly describes its portal for property disposition and notices of availability. No permitted machine-readable feed/API was verified in this implementation; do not automate portal access. Register for notices and review GSA terms manually.', '{"automationStatus":"manual-only","candidate":"GSA public disposition portal"}'::jsonb)
on conflict (id) do nothing;
