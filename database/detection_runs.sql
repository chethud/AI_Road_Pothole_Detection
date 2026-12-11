begin;
create table if not exists public.detection_runs (
 id uuid primary key,
 filename text not null,
 source_type text not null check (source_type in ('Image','Video')),
 status text not null check (status in ('Queued','Processing','Completed','Cancelled','Failed')),
 created_at timestamptz not null,
 completed_at timestamptz,
 candidate_count integer check (candidate_count >= 0),
 result jsonb not null default '{}'::jsonb
);
create index if not exists detection_runs_recent on public.detection_runs (created_at desc, id);
create index if not exists detection_runs_source_recent on public.detection_runs (source_type, created_at desc, id);
alter table public.detection_runs enable row level security;
revoke all on public.detection_runs from anon, authenticated;
grant select, insert, update, delete on public.detection_runs to service_role;
commit;
