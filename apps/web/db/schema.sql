-- Gotmar storage schema (Postgres). The app also creates these on first use.
-- Kept in sync with SCHEMA in lib/db.ts (scripts/server-test.mjs checks it).

create table if not exists gotmar_sites (
     site_key text primary key,
     dashboard_key_hash text not null unique,
     owner_id text,
     doc jsonb not null,
     created_at timestamptz not null default now()
   );

create index if not exists gotmar_sites_owner on gotmar_sites (owner_id);

create table if not exists gotmar_hits (
     id bigserial primary key,
     site_key text not null,
     ts bigint not null,
     hit jsonb not null
   );

create index if not exists gotmar_hits_site_ts on gotmar_hits (site_key, ts);

create index if not exists gotmar_hits_ts on gotmar_hits (ts);

create table if not exists gotmar_docs (
     name text primary key,
     value jsonb not null,
     updated_at timestamptz not null default now()
   );

-- Daily hit counts per site, shared by every server instance for the collector's daily cap.
create table if not exists gotmar_usage (
     site_key text not null,
     day text not null,
     count bigint not null default 0,
     primary key (site_key, day)
   );

-- Row-level security with no policies: hosts like Supabase expose the public schema over a REST API,
-- and this shuts that out. The app's own connection (the table owner) is not affected.
alter table gotmar_sites enable row level security;
alter table gotmar_hits enable row level security;
alter table gotmar_docs enable row level security;
alter table gotmar_usage enable row level security;
