begin;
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
