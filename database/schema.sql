begin;
create table public.profiles (
 id uuid primary key references auth.users on delete cascade, full_name text not null,
 role text not null check (role = 'admin'), created_at timestamptz not null default now(),
 updated_at timestamptz not null default now()
);
create table public.potholes (
 id uuid primary key default gen_random_uuid(), pothole_code text unique not null,
 latitude double precision check (latitude between -90 and 90),
 longitude double precision check (longitude between -180 and 180),
 gps_accuracy numeric check (gps_accuracy >= 0), gps_captured_at timestamptz, location_source text not null default 'Unknown',
 location_verified boolean not null default false, location_name text not null default '',
 original_image_path text, annotated_image_path text, confidence double precision check (confidence between 0 and 1),
 estimated_severity text not null check (estimated_severity in ('Low','Medium','High')),
 verified_severity text check (verified_severity in ('Low','Medium','High')),
 status text not null default 'Pending' check (status in ('Pending','In Progress','Repaired')),
 source_type text not null check (source_type in ('Image','Video','Live Camera')),
 bounding_box jsonb, image_width integer check (image_width > 0), image_height integer check (image_height > 0),
 area_ratio double precision check (area_ratio between 0 and 1), observation_count integer not null default 1 check (observation_count > 0),
 first_detected_at timestamptz not null default now(), last_detected_at timestamptz not null default now(),
 repaired_at timestamptz, repair_verified_at timestamptz, repair_verified_by uuid references auth.users on delete set null, created_by uuid references auth.users on delete set null, notes text not null default '',
 is_archived boolean not null default false, created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(), check ((latitude is null) = (longitude is null))
);
create table public.detection_sessions (
 id uuid primary key default gen_random_uuid(), user_id uuid references auth.users on delete set null,
 source_type text not null check (source_type in ('Image','Video','Live Camera')),
 original_file_path text, processed_file_path text, processing_status text not null default 'Completed',
 progress integer not null default 100 check (progress between 0 and 100),
 total_frames integer, processed_frames integer, tracked_detection_count integer, processing_time numeric,
 created_at timestamptz not null default now(), completed_at timestamptz, error_message text
);
create table public.detection_history (
 id uuid primary key, pothole_id uuid not null references public.potholes on delete cascade,
 detection_session_id uuid not null references public.detection_sessions on delete cascade,
 confidence double precision not null check (confidence between 0 and 1), bounding_box jsonb not null,
 image_path text, latitude double precision check (latitude between -90 and 90),
 longitude double precision check (longitude between -180 and 180), gps_accuracy numeric check (gps_accuracy >= 0), gps_captured_at timestamptz,
 detected_at timestamptz not null default now(), source_type text not null check (source_type in ('Image','Video','Live Camera')),
 tracking_id uuid, idempotency_key uuid not null unique
);
create table public.repair_history (
 id uuid primary key default gen_random_uuid(), pothole_id uuid not null references public.potholes on delete cascade,
 previous_status text not null check (previous_status in ('Pending','In Progress','Repaired')),
 new_status text not null check (new_status in ('Pending','In Progress','Repaired')),
 repair_notes text not null default '', repair_image_path text, verified boolean not null default false,
 updated_by uuid references auth.users on delete set null, updated_at timestamptz not null default now()
);
create table public.app_settings (
 id uuid primary key references auth.users on delete cascade,
 user_id uuid not null unique references auth.users on delete cascade check (id=user_id),
 confidence_threshold double precision not null check (confidence_threshold between .01 and 1),
 iou_threshold double precision not null check (iou_threshold between .01 and 1),
 duplicate_radius double precision not null check (duplicate_radius between 1 and 100),
 low_severity_threshold double precision not null check (low_severity_threshold between .001 and .99),
 high_severity_threshold double precision not null check (high_severity_threshold between .001 and 1),
 auto_save_enabled boolean not null, frame_sampling_rate integer not null check (frame_sampling_rate between 1 and 120),
 live_detection_rate double precision not null check (live_detection_rate between .2 and 5),
 default_map_latitude double precision not null check (default_map_latitude between -90 and 90),
 default_map_longitude double precision not null check (default_map_longitude between -180 and 180),
 theme text not null check (theme in ('light','dark')), updated_at timestamptz not null default now(),
 check (low_severity_threshold < high_severity_threshold)
);
create index potholes_timeline on public.potholes(is_archived, first_detected_at desc);
create index potholes_status on public.potholes(status, source_type, estimated_severity);
create index observations_record on public.detection_history(pothole_id, detected_at desc);
create index observations_track on public.detection_history(detection_session_id, tracking_id);
create index repairs_record on public.repair_history(pothole_id, updated_at desc);
create function public.touch_updated_at() returns trigger language plpgsql set search_path='' as $$
begin new.updated_at := now(); return new; end $$;
create trigger profile_timestamp before update on public.profiles for each row execute function public.touch_updated_at();
create trigger pothole_timestamp before update on public.potholes for each row execute function public.touch_updated_at();
create trigger settings_timestamp before update on public.app_settings for each row execute function public.touch_updated_at();

create function public.change_repair_status(target uuid, next_status text, notes_text text, evidence text, actor uuid, verify_repair boolean default false)
returns jsonb language plpgsql set search_path='' as $$
declare item public.potholes;
begin
 select * into strict item from public.potholes where id=target and not is_archived for update;
 if verify_repair and (item.status <> 'Repaired' or next_status <> 'Repaired') then
   raise exception 'Complete the repair before verifying it';
 end if;
 insert into public.repair_history(pothole_id,previous_status,new_status,repair_notes,repair_image_path,updated_by,verified)
 values (target,item.status,next_status,notes_text,evidence,actor,verify_repair);
 update public.potholes set status=next_status, repaired_at=case when next_status='Repaired' then coalesce(repaired_at,now()) end,
 repair_verified_at=case when verify_repair then now() when next_status='Repaired' then repair_verified_at end,
 repair_verified_by=case when verify_repair then actor when next_status='Repaired' then repair_verified_by end
 where id=target returning * into item;
 return to_jsonb(item);
end $$;

create function public.save_observation(proposed jsonb, observation jsonb)
returns jsonb language plpgsql set search_path='' as $$
declare item public.potholes;
declare entry public.detection_history := jsonb_populate_record(null::public.detection_history, observation);
begin
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(entry.detection_session_id::text,0));
 select p.* into item from public.potholes p join public.detection_history h on h.pothole_id=p.id where h.id=entry.id;
 if found then return to_jsonb(item); end if;
 insert into public.detection_sessions(id,user_id,source_type,completed_at)
 values (entry.detection_session_id,(proposed->>'created_by')::uuid,entry.source_type,now()) on conflict do nothing;
 select p.* into item from public.potholes p join public.detection_history h on h.pothole_id=p.id
 where h.detection_session_id=entry.detection_session_id and h.tracking_id=entry.tracking_id and not p.is_archived
 limit 1 for update of p;
 if found then
   update public.potholes set observation_count=observation_count+1,last_detected_at=now(),
   confidence=greatest(confidence, entry.confidence),
   bounding_box=case when entry.confidence > confidence then proposed->'bounding_box' else bounding_box end,
   original_image_path=case when entry.confidence > confidence then proposed->>'original_image_path' else original_image_path end,
   annotated_image_path=case when entry.confidence > confidence then proposed->>'annotated_image_path' else annotated_image_path end,
   image_width=case when entry.confidence > confidence then (proposed->>'image_width')::integer else image_width end,
   image_height=case when entry.confidence > confidence then (proposed->>'image_height')::integer else image_height end,
   area_ratio=case when entry.confidence > confidence then (proposed->>'area_ratio')::double precision else area_ratio end,
   estimated_severity=case when entry.confidence > confidence then proposed->>'estimated_severity' else estimated_severity end
   where id=item.id returning * into item;
 else
   insert into public.potholes select (jsonb_populate_record(null::public.potholes, proposed)).* returning * into item;
 end if;
 entry.pothole_id := item.id;
 insert into public.detection_history select (entry).*;
 return to_jsonb(item);
end $$;
create function public.search_potholes(filters jsonb, page_number integer, page_size integer)
returns jsonb language sql stable set search_path='' as $$
with matches as materialized (
 select * from public.potholes p where
 p.is_archived = coalesce(filters->>'archived' = 'true', false)
 and (nullif(filters->>'severity','') is null or coalesce(p.verified_severity,p.estimated_severity)=filters->>'severity')
 and (nullif(filters->>'status','') is null or p.status=filters->>'status')
 and (nullif(filters->>'source','') is null or p.source_type=filters->>'source')
 and strpos(lower(p.pothole_code || ' ' || p.location_name), lower(coalesce(filters->>'q',''))) > 0
 and strpos(lower(p.location_name), lower(coalesce(filters->>'location',''))) > 0
 and p.first_detected_at >= coalesce(nullif(filters->>'start','')::date::timestamp at time zone 'UTC', '-infinity')
 and p.first_detected_at < coalesce((nullif(filters->>'end','')::date + 1)::timestamp at time zone 'UTC', 'infinity')
), numbered as (
 select to_jsonb(m) as item, row_number() over (order by
   case when filters->>'sort'='severity' then array_position(array['Low','Medium','High'],coalesce(m.verified_severity,m.estimated_severity)) end desc,
   m.first_detected_at desc,m.id) as seq
 from matches m
)
select jsonb_build_object('items',coalesce(
  (select jsonb_agg(item order by seq) from numbered where seq > (page_number-1)*page_size and seq <= page_number*page_size),'[]'::jsonb),
  'total',(select count(*) from matches),'page',page_number,'size',page_size)
$$;
revoke execute on function public.search_potholes(jsonb,integer,integer) from public, anon, authenticated;
grant execute on function public.search_potholes(jsonb,integer,integer) to service_role;
revoke execute on function public.change_repair_status(uuid,text,text,text,uuid,boolean) from public, anon, authenticated;
revoke execute on function public.save_observation(jsonb,jsonb) from public, anon, authenticated;
grant execute on function public.change_repair_status(uuid,text,text,text,uuid,boolean) to service_role;
grant execute on function public.save_observation(jsonb,jsonb) to service_role;
do $$
declare tbl text;
begin
 foreach tbl in array array['profiles','potholes','detection_sessions','detection_history','repair_history','app_settings'] loop
   execute format('alter table public.%I enable row level security', tbl);
   execute format('revoke all on public.%I from anon, authenticated', tbl);
   execute format('grant select, insert, update, delete on public.%I to service_role', tbl);
 end loop;
end $$;
commit;
