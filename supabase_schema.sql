-- 新年好运盲盒：Supabase schema
-- 在 Supabase SQL Editor 中执行。正式版只允许 Edge Function 使用 service_role 访问。

begin;

create table if not exists public.participants (
  id uuid primary key default gen_random_uuid(),
  display_name text not null unique check (display_name in ('素珍','欣儿','沫沫')),
  access_code_hash text not null unique,
  submitted_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists public.keywords (
  id uuid primary key default gen_random_uuid(),
  participant_id uuid not null references public.participants(id) on delete cascade,
  word text not null check (char_length(word) between 1 and 20),
  drawn_by uuid references public.participants(id),
  created_at timestamptz not null default now(),
  unique (participant_id, word),
  check (drawn_by is null or drawn_by <> participant_id)
);

create table if not exists public.draws (
  id uuid primary key default gen_random_uuid(),
  participant_id uuid not null unique references public.participants(id) on delete cascade,
  keyword_id uuid not null unique references public.keywords(id),
  drawn_at timestamptz not null default now()
);

alter table public.participants enable row level security;
alter table public.keywords enable row level security;
alter table public.draws enable row level security;

-- 不给 anon/authenticated 直接读写权限；Edge Function 使用 service_role。
revoke all on public.participants from public, anon, authenticated;
revoke all on public.keywords from public, anon, authenticated;
revoke all on public.draws from public, anon, authenticated;

create or replace function public.submit_keywords(p_participant_id uuid, p_words text[])
returns void
language plpgsql
security definer
set search_path = pg_catalog, public, pg_temp
as $$
declare
  v_submitted_at timestamptz;
  v_word text;
begin
  select submitted_at into v_submitted_at
  from participants where id = p_participant_id for update;

  if not found then raise exception 'PARTICIPANT_NOT_FOUND'; end if;
  if v_submitted_at is not null then raise exception 'ALREADY_SUBMITTED'; end if;
  if array_ndims(p_words) is distinct from 1 or cardinality(p_words) < 3 or array_length(p_words, 1) > 5 then
    raise exception 'WORD_COUNT_MUST_BE_3_TO_5';
  end if;

  if exists (
    select 1 from (
      select lower(trim(x)) as w from unnest(p_words) x
    ) q where w is null or w = '' or char_length(w)>20
  ) then raise exception 'EMPTY_WORD'; end if;

  if (select count(distinct lower(trim(x))) from unnest(p_words) x)
      <> array_length(p_words, 1) then
    raise exception 'DUPLICATE_WORD'; end if;

  foreach v_word in array p_words loop
    insert into keywords(participant_id, word) values (p_participant_id, trim(v_word));
  end loop;

  update participants set submitted_at = now() where id = p_participant_id;
end;
$$;

-- drawn_by stores a sealed allocation. Only draws records a reveal.
create unique index if not exists unique_box_author
  on public.keywords(participant_id) where drawn_by is not null;

create or replace function public.seal_cycle()
returns void language plpgsql security definer
set search_path = pg_catalog, public, pg_temp as $$
declare
  ids uuid[];
  step integer;
  chosen uuid;
begin
  select array_agg(id order by id) into ids from public.participants where submitted_at is not null;
  if cardinality(ids) is distinct from 3 then return; end if;
  if exists(select from public.keywords where drawn_by is not null) then
    if (select count(*) from public.keywords where drawn_by is not null) <> 3 then
      raise exception 'INCOMPLETE_LEGACY_ALLOCATION';
    end if;
    return;
  end if;
  step := case when random() < 0.5 then 1 else 2 end;
  for i in 1..3 loop
    select k.id into strict chosen from public.keywords k
    where k.participant_id = ids[1 + ((i-1+step)%3)]
    order by random() limit 1;
    update public.keywords set drawn_by=ids[i] where id=chosen;
  end loop;
end;
$$;
revoke all on function public.seal_cycle() from public,anon,authenticated,service_role;

create or replace function public.draw_one_keyword(p_participant_id uuid)
returns table(keyword text) language plpgsql security definer
set search_path = pg_catalog, public, pg_temp as $$
declare
  selected public.keywords%rowtype;
begin
  perform 1 from public.participants where id=p_participant_id for update;
  if not found then raise exception 'PARTICIPANT_NOT_FOUND'; end if;
  if exists(select from public.draws where participant_id=p_participant_id) then
    raise exception 'ALREADY_DRAWN';
  end if;
  select * into selected from public.keywords where drawn_by=p_participant_id;
  if not found then raise exception 'NOT_READY'; end if;
  insert into public.draws(participant_id,keyword_id) values(p_participant_id,selected.id);
  return query select selected.word;
end;
$$;

revoke all on function public.submit_keywords(uuid, text[]) from public, anon, authenticated;
revoke all on function public.draw_one_keyword(uuid) from public, anon, authenticated;

revoke execute on function public.submit_keywords(uuid,text[]),public.draw_one_keyword(uuid) from service_role;
revoke all on public.participants,public.keywords,public.draws from service_role;
create unique index if not exists unique_box_word on public.keywords(lower(btrim(word)));
create unique index if not exists unique_box_drawer on public.keywords(drawn_by);

create or replace function public.blindbox_by_id(p_id text,p_action text,p_words text[])
returns jsonb language plpgsql security definer
set search_path = pg_catalog, public, pg_temp as $$
declare
  who uuid;
  result jsonb;
begin
  -- Lock all three in the same order before checking submission state.
  if p_action='submit' then
    perform id from public.participants order by id for update;
  end if;
  select id into who from public.participants where access_code_hash=split_part(p_id,':',2) and display_name=case split_part(p_id,':',1) when 'suzhen' then '素珍' when 'xiner' then '欣儿' when 'momo' then '沫沫' end for update;
  if not found then raise exception 'INVALID_ID'; end if;
  if p_action='submit' then
    perform public.submit_keywords(who,p_words);
    perform public.seal_cycle();
  elsif p_action='draw' then
    perform public.draw_one_keyword(who);
  elsif p_action='owner' then
    if (select count(*) from public.draws) <> 3 then raise exception 'NOT_READY'; end if;
    select jsonb_build_object('owner',a.display_name) into strict result
      from public.draws d
      join public.keywords k on k.id=d.keyword_id
      join public.participants a on a.id=k.participant_id
      where d.participant_id=who;
    return result;
  elsif p_action is distinct from 'status' then
    raise exception 'BAD_ACTION';
  end if;
  select jsonb_build_object(
    'me',p.display_name,'submitted',p.submitted_at is not null,
    'progress',(select jsonb_object_agg(display_name,submitted_at is not null) from public.participants),
    'completed',(select count(*) from public.participants where submitted_at is not null),
    'keyword',(select k.word from public.draws d join public.keywords k on k.id=d.keyword_id where d.participant_id=who)
  ) into result from public.participants p where p.id=who;
  return result;
end;
$$;
revoke all on function public.blindbox_by_id(text,text,text[]) from public,anon,authenticated;
grant execute on function public.blindbox_by_id(text,text,text[]) to service_role;
commit;
