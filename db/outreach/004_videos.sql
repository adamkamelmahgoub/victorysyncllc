-- Videos made on the board. A job holds one company's page pictures, scenes and cost, never a key.
create table outreach.jobs (
  id       text primary key default encode(extensions.gen_random_bytes(12), 'hex'),
  company  text not null,
  status   text not null default 'pictures' check (status in ('pictures','writing','waiting','drawing','done','failed','stopped')),
  route    text not null default 'api' check (route in ('api','account')),
  by       text not null,
  pages    jsonb,
  scenes   jsonb,
  step     text not null default '',
  said     text not null default '',
  cost     numeric(8,4) not null default 0,
  file     text,
  made_at  timestamptz not null default now(),
  saved_at timestamptz not null default now()
);
create index jobs_recent on outreach.jobs (made_at);
alter table outreach.jobs enable row level security;
revoke all on outreach.jobs from public, anon, authenticated, service_role;
alter table outreach.passes add column job text references outreach.jobs (id);

create function outreach.month_cost() returns numeric language sql stable set search_path = '' as $$
  select coalesce(sum(cost), 0) from outreach.jobs where made_at >= date_trunc('month', now())
$$;
create function outreach.has_video_file(p_file text) returns boolean language sql stable set search_path = '' as $$
  select exists (select 1 from storage.objects o where o.bucket_id = 'outreach-videos' and o.name = p_file || '.mp4'
    and o.metadata->>'mimetype' = 'video/mp4' and (o.metadata->>'size')::bigint between 100000 and 30000000)
$$;

-- Everything the website asks about a job. The caller is a signed-in person, or a pass that belongs to that one job.
-- Null means neither. Starting and paying for a job need the person.
create function public.outreach_job(p_session text, p_pass text, p_op text, p_id text, p jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me text := outreach.me(p_session); ps outreach.passes; j outreach.jobs; c jsonb; l outreach.log; spent numeric; cap constant numeric := 100; day_cap constant integer := 25;
begin
  if me is null then
    select * into ps from outreach.passes where hash = p_pass and job is not null and done_at is null and made_at > now() - interval '45 minutes';
    if not found or p_op not in ('get','save','place','done') or p_id is distinct from ps.job and p_id <> '' then return null; end if;
    p_id := ps.job;
  end if;
  if p_op = 'start' then
    select data into c from outreach.items where kind = 'companies' and id = p_id;
    if c is null or c->'v'->>'say' is null or c ? 'client' then return '{"ok": false, "said": "This company has no video script."}'; end if;
    perform pg_advisory_xact_lock(720433);
    update outreach.jobs set status = 'stopped' where company = p_id and status not in ('done','failed','stopped') and route = 'api' and saved_at < now() - interval '30 minutes';
    select * into j from outreach.jobs where company = p_id and status not in ('done','failed','stopped') order by made_at desc limit 1;
    if not found then
      if (select count(*) from outreach.jobs where made_at > now() - interval '1 day') >= day_cap then return jsonb_build_object('ok', false, 'said', 'That’s ' || day_cap || ' videos in a day, the most the board makes. Try again tomorrow.'); end if;
      insert into outreach.jobs (company, by) values (p_id, me) returning * into j;
    end if;
  elsif p_op = 'list' then
    return jsonb_build_object('ok', true, 'spent', outreach.month_cost(), 'cap', cap, 'jobs', coalesce((select jsonb_agg(jsonb_build_object('id', x.id, 'company', x.company, 'status', x.status, 'said', x.said) order by x.made_at) from outreach.jobs x where x.by <> 'scheduled task' and status in ('waiting','drawing','pictures','writing') and saved_at > now() - interval '7 days'), '[]'));
  else
    select * into j from outreach.jobs where id = p_id for update;
    if not found then return '{"ok": false, "said": "That video is no longer on the list."}'; end if;
  end if;
  if p_op = 'save' and j.status not in ('done','stopped') then
    update outreach.jobs set status = coalesce(p->>'status', status), route = coalesce(p->>'route', route), pages = coalesce(p->'pages', pages), scenes = coalesce(p->'scenes', scenes),
      step = left(coalesce(p->>'step', step), 120), said = left(coalesce(p->>'said', said), 300), cost = cost + greatest(0, least(5, coalesce((p->>'cost')::numeric, 0))), saved_at = now() where id = j.id returning * into j;
  elsif p_op = 'stop' and j.status not in ('done','failed') then
    update outreach.jobs set status = 'stopped', saved_at = now() where id = j.id returning * into j;
  elsif p_op = 'place' then
    if j.status <> 'drawing' then return '{"ok": false, "said": "This video isn’t ready to be saved."}'; end if;
    update outreach.jobs set file = left(company, 60) || '-g' || floor(extract(epoch from clock_timestamp()) * 1000)::bigint, saved_at = now() where id = j.id returning * into j;
  elsif p_op = 'done' then
    if j.status <> 'drawing' or j.file is null or not outreach.has_video_file(j.file) then return '{"ok": false, "said": "The video didn’t arrive. Try again."}'; end if;
    update outreach.jobs set status = 'done', step = '', said = '', saved_at = now() where id = j.id returning * into j;
    if ps.hash is not null then update outreach.passes set used_at = now(), done_at = now(), file = j.file where hash = ps.hash; end if;
    insert into outreach.log (by, type, ref, data) values (case when me is null then 'scheduled task' else me end, 'video', j.company, jsonb_build_object('file', j.file, 'made', true)) returning * into l;
    return jsonb_build_object('ok', true, 'entry', outreach.entry(l));
  end if;
  select data into c from outreach.items where kind = 'companies' and id = j.company;
  spent := outreach.month_cost();
  return jsonb_build_object('ok', true, 'id', j.id, 'company', j.company, 'status', j.status, 'route', j.route, 'pages', j.pages, 'scenes', j.scenes, 'step', j.step, 'said', j.said, 'cost', j.cost, 'file', j.file, 'spent', spent, 'cap', cap)
    || case when p_op = 'get' and p ? 'full' then jsonb_build_object('about', jsonb_build_object('n', c->>'n', 't', c->>'t', 'c', c->>'c', 's', c->>'s', 'w', c->>'w', 'ad', c->>'ad', 'chk', c->>'chk', 'links', c->'links', 'say', c->'v'->>'say', 'show', c->'v'->>'show')) else '{}' end;
end $$;
revoke all on function public.outreach_job(text, text, text, text, jsonb) from public, anon, authenticated;
grant execute on function public.outreach_job(text, text, text, text, jsonb) to service_role;

/* ---------- for the scheduled tasks, by SQL only ---------- */

-- What waits for Claude on the account, oldest first.
create function outreach.videos_waiting() returns table (id text, company text, since timestamptz, script text, ad text, pages jsonb, before text) language sql stable set search_path = '' as $$
  select j.id, j.company, j.made_at, i.data->'v'->>'say', i.data->>'ad', j.pages, j.said from outreach.jobs j join outreach.items i on i.kind = 'companies' and i.id = j.company
  where j.status = 'waiting' and j.route = 'account' order by j.made_at
$$;
-- Opens a job without the API and returns its id, for the daily videos.
create function outreach.video_start(p_company text) returns text language plpgsql set search_path = '' as $$
declare r text;
begin
  if not exists (select 1 from outreach.items where kind = 'companies' and id = p_company and data->'v' ? 'say' and not data ? 'client') then raise exception 'No video script for %', p_company; end if;
  if (select count(*) from outreach.jobs where made_at > now() - interval '1 day') >= 40 then raise exception 'Too many videos in a day'; end if;
  insert into outreach.jobs (company, by, route) values (p_company, 'scheduled task', 'account') returning id into r;
  return r;
end $$;
-- A pass for one job. It opens /outreach?make#<pass>, which draws and saves that video and nothing else.
create function outreach.video_pass(p_job text) returns text language plpgsql set search_path = '' as $$
declare t text := encode(extensions.gen_random_bytes(32), 'hex'); c text;
begin
  select company into c from outreach.jobs where id = p_job and status not in ('done','stopped');
  if c is null then raise exception 'No open video with this id'; end if;
  if (select count(*) from outreach.passes where made_at > now() - interval '1 day') >= 80 then raise exception 'Too many passes in a day'; end if;
  insert into outreach.passes (hash, company, job) values (encode(sha256(convert_to(t, 'UTF8')), 'hex'), c, p_job);
  return t;
end $$;
create function outreach.video_step(p_job text, p_step text) returns void language sql set search_path = '' as $$
  update outreach.jobs set step = left(p_step, 120), saved_at = now() where id = p_job and status not in ('done','stopped')
$$;
create function outreach.video_scenes(p_job text, p_scenes jsonb) returns text language plpgsql set search_path = '' as $$
begin
  update outreach.jobs set scenes = p_scenes, status = 'drawing', step = '', said = '', saved_at = now() where id = p_job and status not in ('done','stopped');
  if not found then raise exception 'No open video with this id'; end if;
  return 'ready to draw';
end $$;
create function outreach.video_failed(p_job text, p_why text) returns void language sql set search_path = '' as $$
  update outreach.jobs set status = 'failed', said = left(p_why, 300), saved_at = now() where id = p_job and status not in ('done','stopped')
$$;
do $$ declare f text; begin
  for f in select p.oid::regprocedure::text from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'outreach' loop
    execute 'revoke all on function ' || f || ' from public, anon, authenticated, service_role';
  end loop;
end $$;
