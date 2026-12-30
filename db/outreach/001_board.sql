-- The private outreach board at /outreach. Everything lives in its own schema, "outreach".
-- The website reaches it through seven functions that only the project's secret key may call.
-- No names, addresses or numbers belong in this file: the repository is public.

create schema outreach;
revoke all on schema outreach from public, anon, authenticated;

create table outreach.members (
  email    text primary key check (email = lower(trim(email)) and email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  active   boolean not null default true,
  added_at timestamptz not null default now()
);
create table outreach.codes (
  id      text primary key,
  email   text not null,
  ip      text not null,
  hash    text not null,          -- never the code itself; '' when the address may not sign in
  tries   integer not null default 0,
  used    boolean not null default false,
  sent_at timestamptz not null default now()
);
create index codes_recent on outreach.codes (sent_at);
create table outreach.sessions (
  hash  text primary key,
  email text not null references outreach.members (email) on delete cascade,
  until timestamptz not null
);
-- The board's contents: one row per company, plan item, past event, script and so on.
create table outreach.items (
  kind text not null check (kind in ('companies','plan','events','decide','autos','scripts','links','channels','money','goal')),
  id   text not null check (length(id) between 1 and 120),
  pos  integer not null default 0,
  data jsonb not null check (jsonb_typeof(data) = 'object' and pg_column_size(data) < 60000),
  updated_at timestamptz not null default now(),
  primary key (kind, id)
);
-- The page's own script. It is kept here because it names companies and plans, and the repository is public.
create table outreach.app (one boolean primary key default true check (one), script text not null);
-- Every change made on the board, oldest first. Nothing is overwritten: an undo is a new row.
create table outreach.log (
  id   bigint generated always as identity primary key,
  at   timestamptz not null default now(),
  by   text not null,
  type text not null check (type in ('done','answer','stage','note','fee','pick','video','move','todo','undo')),
  ref  text not null default '' check (length(ref) <= 140),
  data jsonb not null default '{}'
);

do $$ declare t text; begin
  for t in select tablename from pg_tables where schemaname = 'outreach' loop
    execute format('alter table outreach.%I enable row level security', t);
    execute format('revoke all on outreach.%I from public, anon, authenticated, service_role', t);
  end loop;
end $$;

/* ---------- signing in ---------- */

-- Remembers a new code. True when the address may sign in and no limit is reached, so the website should send it.
create function public.outreach_code_new(p_email text, p_id text, p_hash text, p_ip text) returns boolean
language plpgsql security definer set search_path = '' as $$
declare ok boolean;
begin
  perform pg_advisory_xact_lock(720431);
  delete from outreach.codes where sent_at < now() - interval '2 days';
  delete from outreach.sessions where until < now();
  if (select count(*) from outreach.codes where ip = p_ip and sent_at > now() - interval '1 hour') >= 20
    or (select count(*) from outreach.codes where sent_at > now() - interval '1 hour') >= 300 then return false; end if;
  ok := exists (select 1 from outreach.members where email = p_email and active)
    and (select count(*) from outreach.codes where email = p_email and hash <> '' and sent_at > now() - interval '1 hour') < 6;
  insert into outreach.codes (id, email, ip, hash) values (p_id, left(p_email, 200), p_ip, case when ok then p_hash else '' end);
  return ok;
end $$;

-- Takes one of five tries, then opens a session. 'ok', 'wrong' or 'over'.
create function public.outreach_code_use(p_id text, p_hash text, p_session text) returns text
language plpgsql security definer set search_path = '' as $$
declare c outreach.codes;
begin
  update outreach.codes set tries = tries + 1
    where id = p_id and not used and tries < 5 and sent_at > now() - interval '10 minutes' returning * into c;
  if not found then return 'over'; end if;
  if c.hash = '' or c.hash <> p_hash then return case when c.tries >= 5 then 'over' else 'wrong' end; end if;
  update outreach.codes set used = true where id = p_id;
  if not exists (select 1 from outreach.members where email = c.email and active) then return 'over'; end if;
  insert into outreach.sessions (hash, email, until) values (p_session, c.email, now() + interval '30 days');
  return 'ok';
end $$;

create function outreach.me(p_session text) returns text language sql stable security definer set search_path = '' as $$
  select m.email from outreach.sessions s join outreach.members m using (email) where s.hash = p_session and s.until > now() and m.active
$$;

/* ---------- reading ---------- */

create function outreach.entry(l outreach.log) returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object('id', l.id, 'at', to_char(l.at at time zone 'Africa/Cairo', 'YYYY-MM-DD HH24:MI'), 'by', l.by, 'type', l.type, 'ref', l.ref, 'data', l.data)
$$;

-- The whole board, or null when the session is no longer good.
create function public.outreach_read(p_session text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare me text := outreach.me(p_session); r jsonb;
begin
  if me is null then return null; end if;
  select jsonb_object_agg(kind, rows) into r from (select kind, jsonb_agg(data order by pos, id) as rows from outreach.items where kind not in ('money','goal') group by kind) x;
  return jsonb_build_object('companies', '[]'::jsonb, 'plan', '[]'::jsonb, 'events', '[]'::jsonb, 'decide', '[]'::jsonb, 'autos', '[]'::jsonb, 'scripts', '[]'::jsonb, 'links', '[]'::jsonb, 'channels', '[]'::jsonb)
    || coalesce(r, '{}') || jsonb_build_object('me', jsonb_build_object('email', me),
      'money', (select data from outreach.items where kind = 'money' and id = 'all'), 'goal', (select data from outreach.items where kind = 'goal' and id = 'all'),
      'log', coalesce((select jsonb_agg(outreach.entry(l) order by l.id) from outreach.log l), '[]'));
end $$;

create function public.outreach_app(p_session text) returns text language sql stable security definer set search_path = '' as $$
  select script from outreach.app where outreach.me(p_session) is not null
$$;

/* ---------- changing ---------- */

-- One change by a signed-in person. Null when the session is no longer good.
create function public.outreach_act(p_session text, p_type text, p_ref text, p jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me text := outreach.me(p_session); l outreach.log; d jsonb := '{}'; x text; bad constant jsonb := '{"ok": false, "said": "That can’t be saved. Check it and try again."}';
begin
  if me is null then return null; end if;
  if p_type = 'sign_out' then delete from outreach.sessions where hash = p_session; return '{"ok": true}'; end if;
  if jsonb_typeof(p) is distinct from 'object' or length(p::text) > 6000 or length(coalesce(p_ref, '')) > 140 then return bad; end if;
  if p_type in ('answer','stage','note','video','upload') and not exists (select 1 from outreach.items where kind = 'companies' and id = p_ref) then return bad; end if;
  if (select count(*) from outreach.log where by = me and at > now() - interval '1 hour') > 1000 then return '{"ok": false, "said": "Too many changes in an hour. Try again later."}'; end if;
  case p_type
    when 'done' then
      if jsonb_typeof(p->'on') is distinct from 'boolean' or p_ref !~ '^[a-z0-9:.-]{1,140}$' then return bad; end if;
      d := jsonb_strip_nulls(jsonb_build_object('on', p->'on', 'ch', left(p->>'ch', 20), 'who', left(p->>'who', 40), 'v', left(p->>'v', 80)));
      -- Two taps on the same button count once.
      select * into l from outreach.log where type = 'done' and ref = p_ref order by id desc limit 1;
      if found and l.data->'on' = d->'on' and not exists (select 1 from outreach.log u where u.type = 'undo' and u.ref = l.id::text) then return jsonb_build_object('ok', true, 'entry', outreach.entry(l)); end if;
    when 'answer' then
      if p->>'out' not in ('yes','question','booked','held','signed','later','no') or p->>'out' is null then return bad; end if;
      d := jsonb_build_object('out', p->>'out', 'note', left(coalesce(p->>'note', ''), 600), 'who', left(coalesce(p->>'who', ''), 40));
    when 'stage' then if p->>'to' is null or p->>'to' not in ('hold','open') then return bad; end if; d := jsonb_build_object('to', p->>'to');
    when 'note' then x := left(trim(coalesce(p->>'x', '')), 1000); if x = '' then return bad; end if; d := jsonb_build_object('x', x);
    when 'fee' then
      if jsonb_typeof(p->'fee') is distinct from 'number' or (p->>'fee')::numeric not between 0 and 1000000 or p_ref !~ '^[a-z0-9-]{1,40}$' then return bad; end if;
      d := jsonb_build_object('fee', round((p->>'fee')::numeric, 2));
    when 'move' then
      if p->>'d' is null or p->>'d' !~ '^20\d\d-\d\d-\d\d$' then return bad; end if; d := jsonb_build_object('d', p->>'d');
    when 'todo' then
      x := left(trim(coalesce(p->>'t', '')), 160);
      if x = '' or p->>'d' is null or p->>'d' !~ '^20\d\d-\d\d-\d\d$' or coalesce(p->>'h', '') !~ '^(\d\d:\d\d)?$' or coalesce(p->>'who', '') !~ '^[[:alpha:] ]{1,40}$' then return bad; end if;
      d := jsonb_build_object('t', x, 'd', p->>'d', 'h', coalesce(p->>'h', ''), 'who', p->>'who', 'x', left(trim(coalesce(p->>'x', '')), 600));
    when 'video' then if p->>'file' is null or p->>'file' !~ '^[a-z0-9-]{1,120}$' then return bad; end if; d := jsonb_build_object('file', p->>'file');
    when 'undo' then if p_ref !~ '^\d{1,15}$' or not exists (select 1 from outreach.log where id = p_ref::bigint and type <> 'undo') then return bad; end if;
    when 'upload' then return '{"ok": true}';   -- the website asks this before it lets a file in
    else return bad;
  end case;
  insert into outreach.log (by, type, ref, data) values (me, p_type, coalesce(p_ref, ''), d) returning * into l;
  return jsonb_build_object('ok', true, 'entry', outreach.entry(l));
end $$;

-- The newest video for a company, by file name. Null when the session is no longer good or there is none.
create function public.outreach_video(p_session text, p_company text) returns text
language sql stable security definer set search_path = '' as $$
  select coalesce((select l.data->>'file' from outreach.log l where l.type = 'video' and l.ref = p_company and not exists (select 1 from outreach.log u where u.type = 'undo' and u.ref = l.id::text) order by l.id desc limit 1),
    (select data->'v'->>'file' from outreach.items where kind = 'companies' and id = p_company)) where outreach.me(p_session) is not null
$$;

-- Fills the board from one file: {"script": "...", "items": [[kind, id, position, data], ...]}. What people changed on the board stays.
create function public.outreach_load(p_session text, p jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare n integer;
begin
  if outreach.me(p_session) is null then return null; end if;
  if jsonb_typeof(p->'items') is distinct from 'array' or jsonb_array_length(p->'items') < 1 or coalesce(length(p->>'script'), 0) < 1000 then return '{"ok": false}'; end if;
  delete from outreach.items where true;
  insert into outreach.items (kind, id, pos, data) select x->>0, x->>1, (x->>2)::integer, x->3 from jsonb_array_elements(p->'items') x;
  get diagnostics n = row_count;
  insert into outreach.app (script) values (p->>'script') on conflict (one) do update set script = excluded.script;
  return jsonb_build_object('ok', true, 'rows', n);
end $$;

/* ---------- for the scheduled tasks, which reach the database through its owner's connector ---------- */

-- Adds or changes one thing. New values are merged over the old ones.
create function outreach.put(p_kind text, p_id text, p jsonb, p_pos integer default null) returns text language sql set search_path = '' as $$
  insert into outreach.items as i (kind, id, pos, data) values (p_kind, p_id, coalesce(p_pos, 100000), p || case when p_kind in ('companies','plan') then jsonb_build_object('id', p_id) else '{}' end)
  on conflict (kind, id) do update set data = i.data || excluded.data, pos = coalesce(p_pos, i.pos), updated_at = now() returning id
$$;
-- Finds a company by part of its name, website or email, best match first.
create function outreach.find(p text) returns table (id text, name text, owner text, stage text) language sql stable set search_path = '' as $$
  select i.id, i.data->>'n', i.data->>'o', i.data->>'stage' from outreach.items i where i.kind = 'companies'
    and (strpos(lower(i.data->>'n'), lower(trim(p))) > 0 or lower(i.data->>'em') = lower(trim(p)) or lower(i.data->>'w') = lower(trim(p))) order by length(i.data->>'n') limit 10
$$;
-- Records one thing that happened. Running it again with the same time, channel, title and company adds nothing.
-- p_first: the first message to that company, so it counts as reached.
create function outreach.happened(p_at timestamp, p_channel text, p_title text, p_who text default null, p_company text default null, p_text text default null, p_first boolean default false, p_source text default null) returns text language plpgsql set search_path = '' as $$
declare r text;
begin
  if p_channel is null or p_channel not in ('known','videos','emails','partners','linkedin','forms','upwork','inbound','social','built') then raise exception 'Unknown channel: %', p_channel; end if;
  if p_company is not null and not exists (select 1 from outreach.items where kind = 'companies' and id = p_company) then raise exception 'Unknown company: %. Look it up with outreach.find()', p_company; end if;
  insert into outreach.items (kind, id, pos, data)
  values ('events', md5(p_at::text || p_channel || p_title || coalesce(p_company, '')), 0,
    jsonb_strip_nulls(jsonb_build_object('at', to_char(p_at, 'YYYY-MM-DD HH24:MI'), 'ch', p_channel, 't', p_title, 'who', p_who, 'co', p_company, 'x', p_text, 'src', p_source, 'new', case when p_first then 1 end)))
  on conflict (kind, id) do nothing returning id into r;
  if r is null then return 'already there'; end if;
  update outreach.items set updated_at = now(), data = data || jsonb_build_object('last', to_char(p_at, 'YYYY-MM-DD'), 'stage', case when p_first and data->>'stage' in ('open','planned','unknown') then 'reached' else data->>'stage' end)
    where kind = 'companies' and id = p_company;
  return 'added';
end $$;
-- Records an answer a scheduled task found. The same answer for the same company on the same day counts once, even if someone took it back.
create function outreach.answered(p_company text, p_out text, p_note text default '', p_who text default null) returns text language plpgsql set search_path = '' as $$
begin
  if p_out is null or p_out not in ('yes','question','booked','held','signed','later','no') then raise exception 'Unknown answer: %', p_out; end if;
  if not exists (select 1 from outreach.items where kind = 'companies' and id = p_company) then raise exception 'Unknown company: %. Look it up with outreach.find()', p_company; end if;
  if exists (select 1 from outreach.log where type = 'answer' and ref = p_company and data->>'out' = p_out and at > now() - interval '20 hours') then return 'already there'; end if;
  insert into outreach.log (by, type, ref, data) values ('scheduled task', 'answer', p_company, jsonb_build_object('out', p_out, 'note', left(coalesce(p_note, ''), 600), 'who', left(coalesce(p_who, ''), 40)));
  return 'added';
end $$;

revoke all on all functions in schema outreach from public, anon, authenticated;
revoke all on function public.outreach_code_new(text, text, text, text), public.outreach_code_use(text, text, text), public.outreach_read(text), public.outreach_app(text), public.outreach_load(text, jsonb), public.outreach_act(text, text, text, jsonb), public.outreach_video(text, text) from public, anon, authenticated;
grant execute on function public.outreach_code_new(text, text, text, text), public.outreach_code_use(text, text, text), public.outreach_read(text), public.outreach_app(text), public.outreach_load(text, jsonb), public.outreach_act(text, text, text, jsonb), public.outreach_video(text, text) to service_role;
