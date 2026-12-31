begin;
create table if not exists blinkman_private.write_limits (
  window_id bigint not null, kind text not null, key_hash text not null,
  hits integer not null, primary key(window_id,kind,key_hash)
);
alter table blinkman_private.write_limits enable row level security;
revoke all on blinkman_private.write_limits from public, anon, authenticated;
create or replace function blinkman_private.guard_writes()
returns trigger language plpgsql security definer set search_path='' as $$
declare
  op text := tg_table_name;
  w bigint := floor(extract(epoch from clock_timestamp())/600);
  headers jsonb := coalesce(nullif(current_setting('request.headers',true),''),'{}')::jsonb;
  address text := btrim(coalesce(headers->>'cf-connecting-ip',split_part(headers->>'x-forwarded-for',',',1),''));
  bucket text;
  max_hits integer;
  comment_write boolean := op='blinkman_comments';
  post text;
begin
  if comment_write then
    post:=new.item;
  else
    post:=new.post_id;
  end if;
  if post !~ '^(m[0-9]{15,22}|hello|motion|clock|palette|cz10|cctv|pixels|notes)$' then
    raise exception 'Unknown item' using errcode='22023';
  end if;
  delete from blinkman_private.write_limits where window_id<w-1;
  for bucket in select 'all' union all
    select encode(sha256(convert_to(w::text || ':' || left(address,80),'utf8')),'hex') where address<>''
  loop
    max_hits:=case when bucket='all' then case when comment_write then 150 else 1800 end
                   else case when comment_write then 8 else 60 end end;
    insert into blinkman_private.write_limits as b values (w,op,bucket,1)
      on conflict(window_id,kind,key_hash) do update set hits=b.hits+1 where b.hits<max_hits;
    if not found then raise exception 'Please slow down' using errcode='PT429'; end if;
  end loop;
  if comment_write then
    if exists(select 1 from public.blinkman_comments c where c.item=post and c.created>=now()-interval '2 minutes'
        and c.nick=new.nick and btrim(c.body)=btrim(new.body)) then
      raise exception 'Comment already submitted' using errcode='PT409';
    end if;
  end if;
  return new;
end
$$;
revoke all on function blinkman_private.guard_writes() from public,anon,authenticated;
create or replace trigger blinkman_limit_comments before insert on public.blinkman_comments
  for each row execute function blinkman_private.guard_writes();
create or replace trigger blinkman_limit_likes before insert on blinkman_private.post_likes
  for each row execute function blinkman_private.guard_writes();
commit;
begin;
alter policy "Blinkman owner uploads media" on storage.objects to authenticated
 with check (bucket_id='blinkman-media'
 and (select exists (select 1 from public.blinkman_owners where id = (select auth.uid())))
 and name ~ '^attachments/v2/[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}[.][a-z0-9]{1,10}$'
 and name !~ '[.](html?|xhtml|js|mjs|svgz?|exe|dll|msi|bat|cmd|ps1|scr|vbs|jar|heic|heif|mov|mkv|avi|m4v|dng|raw)$');
commit;
