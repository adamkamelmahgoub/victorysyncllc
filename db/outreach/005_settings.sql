-- Small settings the board's server needs, such as which Claude workspace pays for the videos. No keys or passwords here.
create table outreach.settings (id text primary key, value text not null check (length(value) <= 200));
alter table outreach.settings enable row level security;
revoke all on outreach.settings from public, anon, authenticated;

create function public.outreach_setting(p_id text) returns text language sql stable security definer set search_path = '' as $$ select value from outreach.settings where id = p_id $$;
revoke all on function public.outreach_setting(text) from public, anon, authenticated;
grant execute on function public.outreach_setting(text) to service_role;
