insert into storage.buckets (id, name, public, allowed_mime_types)
values ('pothole-images','pothole-images',false,array['image/jpeg']),
       ('pothole-videos','pothole-videos',false,array['video/mp4','video/x-msvideo']),
       ('repair-evidence','repair-evidence',false,array['image/jpeg'])
on conflict (id) do update set public=false, allowed_mime_types=excluded.allowed_mime_types;
-- Private objects are served through Flask after administrator authorization.
-- Restrictive policies keep these buckets private even if another broad policy exists.
create policy potholewatch_private_objects on storage.objects as restrictive for all to anon, authenticated
using (bucket_id not in ('pothole-images','pothole-videos','repair-evidence'))
with check (bucket_id not in ('pothole-images','pothole-videos','repair-evidence'));
