begin;
create schema if not exists blinkman_private;
revoke all on schema blinkman_private from public, anon, authenticated;
create table if not exists blinkman_private.post_likes (
  post_id text not null,
  visitor uuid not null,
  primary key (post_id,visitor)
);
alter table blinkman_private.post_likes enable row level security;
revoke all on blinkman_private.post_likes from public, anon, authenticated;
create or replace function public.blink_reaction(p_item text, p_actor uuid, p_like boolean default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  if p_item is null or p_item !~ '^[a-zA-Z0-9_-]{1,64}$' or p_actor is null then
    raise exception 'Invalid reaction' using errcode='22023';
  end if;
  if p_like is true then
    insert into blinkman_private.post_likes(post_id,visitor) values(p_item,p_actor) on conflict do nothing;
  elsif p_like is false then
    delete from blinkman_private.post_likes where post_id=p_item and visitor=p_actor;
  end if;
  return (select jsonb_build_object('total',count(*),'liked',coalesce(bool_or(visitor=p_actor),false))
    from blinkman_private.post_likes where post_id=p_item);
end
$$;
revoke all on function public.blink_reaction(text,uuid,boolean) from public;
grant execute on function public.blink_reaction(text,uuid,boolean) to anon,authenticated;
notify pgrst,'reload schema';
commit;
