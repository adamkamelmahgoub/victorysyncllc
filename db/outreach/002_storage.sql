-- A private place for the owner videos. Files open only through short-lived links the website signs after checking the session.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('outreach-videos', 'outreach-videos', false, 50000000, array['video/mp4','video/webm','video/quicktime','image/jpeg'])
on conflict (id) do nothing;
