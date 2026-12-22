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

create or replace function public.draw_one_keyword(p_participant_id uuid)
returns table(keyword text)
language plpgsql
security definer
set search_path = pg_catalog, public, pg_temp
as $$
declare
  v_all_submitted boolean;
  v_existing_keyword text;
  v_keyword_id uuid;
  v_word text;
begin
  -- 同一参与者并发点击时串行化，保证每人最多抽一次。
  perform 1 from participants where id = p_participant_id for update;
  if not found then raise exception 'PARTICIPANT_NOT_FOUND'; end if;

  select count(*) = 3 and bool_and(submitted_at is not null)
    into v_all_submitted from participants;
  if not coalesce(v_all_submitted, false) then raise exception 'NOT_READY'; end if;

  select k.word into v_existing_keyword
  from draws d join keywords k on k.id = d.keyword_id
  where d.participant_id = p_participant_id;

  if v_existing_keyword is not null then
    raise exception 'ALREADY_DRAWN';
  end if;

  select id, word into v_keyword_id, v_word
  from keywords
  where participant_id <> p_participant_id and drawn_by is null
  order by random()
  limit 1
  for update skip locked;

  if v_keyword_id is null then raise exception 'NO_ELIGIBLE_KEYWORD'; end if;

  update keywords set drawn_by = p_participant_id where id = v_keyword_id;
  insert into draws(participant_id, keyword_id) values (p_participant_id, v_keyword_id);

  return query select v_word;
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
  select id into who from public.participants where display_name=case p_id when 'suzhen' then '素珍' when 'xiner' then '欣儿' when 'momo' then '沫沫' end for update;
  if not found then raise exception 'INVALID_ID'; end if;
  if p_action='submit' then
    perform public.submit_keywords(who,p_words);
  elsif p_action='draw' then
    perform public.draw_one_keyword(who);
  elsif p_action is distinct from 'status' then
    raise exception 'BAD_ACTION';
  end if;
  select jsonb_build_object(
    'me',p.display_name,'submitted',p.submitted_at is not null,
    'completed',(select count(*) from public.participants where submitted_at is not null),
    'keyword',(select k.word from public.draws d join public.keywords k on k.id=d.keyword_id where d.participant_id=who)
  ) into result from public.participants p where p.id=who;
  return result;
end;
$$;
revoke all on function public.blindbox_by_id(text,text,text[]) from public,anon,authenticated;
grant execute on function public.blindbox_by_id(text,text,text[]) to service_role;
commit;
