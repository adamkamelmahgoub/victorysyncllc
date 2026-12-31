-- One-time passes that let a scheduled task add an owner video without signing in.
-- A pass is made only through the database owner's connector. It adds one video to one company, once,
-- within ten minutes. It can't read, change or delete anything. The board keeps every earlier video.

create table outreach.passes (
  hash    text primary key,          -- never the pass itself
  company text not null,
  made_at timestamptz not null default now(),
  used_at timestamptz,
  file    text,
  done_at timestamptz
);
alter table outreach.passes enable row level security;
revoke all on outreach.passes from public, anon, authenticated, service_role;

-- For the scheduled task: makes a pass for one company and shows it this one time.
create function outreach.pass(p_company text) returns text language plpgsql set search_path = '' as $$
declare t text := encode(extensions.gen_random_bytes(32), 'hex');
begin
  if not exists (select 1 from outreach.items where kind = 'companies' and id = p_company) then raise exception 'Unknown company: %. Look it up with outreach.find()', p_company; end if;
  perform pg_advisory_xact_lock(720432);
  if (select count(*) from outreach.passes where made_at > now() - interval '1 day') >= 40 then raise exception 'Too many passes in a day'; end if;
  insert into outreach.passes (hash, company) values (encode(sha256(convert_to(t, 'UTF8')), 'hex'), p_company);
  return t;
end $$;

-- Takes a pass, once. Gives the only file name it may fill, or null.
create function public.outreach_pass_use(p_hash text) returns text language sql security definer set search_path = '' as $$
  update outreach.passes set used_at = now(), file = left(company, 60) || '-p' || floor(extract(epoch from clock_timestamp()) * 1000)::bigint
    where hash = p_hash and used_at is null and made_at > now() - interval '10 minutes' returning file
$$;

-- After the upload: puts the video on the company's page and in the history. True once, and only when the file is really there.
create function public.outreach_pass_done(p_hash text) returns boolean language plpgsql security definer set search_path = '' as $$
declare p outreach.passes;
begin
  update outreach.passes x set done_at = now()
    where x.hash = p_hash and x.done_at is null and x.used_at > now() - interval '15 minutes'
      and exists (select 1 from outreach.items where kind = 'companies' and id = x.company)
      and exists (select 1 from storage.objects o where o.bucket_id = 'outreach-videos' and o.name = x.file || '.mp4'
        and o.metadata->>'mimetype' = 'video/mp4' and (o.metadata->>'size')::bigint between 100000 and 30000000)
    returning * into p;
  if not found then return false; end if;
  insert into outreach.log (by, type, ref, data) values ('scheduled task', 'video', p.company, jsonb_build_object('file', p.file));
  return true;
end $$;

revoke all on function outreach.pass(text) from public, anon, authenticated, service_role;
revoke all on function public.outreach_pass_use(text), public.outreach_pass_done(text) from public, anon, authenticated;
grant execute on function public.outreach_pass_use(text), public.outreach_pass_done(text) to service_role;
