-- Blinkman studio-data / v1. Additive migration, run once as the project owner.
-- No client grants, webhooks or public RPCs. Existing posts and moderation policies stay intact.
begin;
do $check$
begin
 if to_regclass('vault.decrypted_secrets') is null or to_regclass('blinkman_private.post_likes') is null then
   raise exception 'Vault and Blinkman likes must be present';
 end if;
end
$check$;
create table if not exists blinkman_private.studio_settings (
 singleton boolean primary key default true check (singleton),
 wx_key uuid, ai_key uuid,
 model text not null default 'deepseek-flash',
 notified_through timestamptz not null default now(),
 send_day date, attempts smallint not null default 0 check (attempts between 0 and 5),
 last_send timestamptz, result text not null default '',
 ai_day date, ai_calls integer not null default 0
);
alter table blinkman_private.studio_settings enable row level security;
revoke all on blinkman_private.studio_settings from public, anon, authenticated;
insert into blinkman_private.studio_settings(singleton) values(true) on conflict do nothing;

create table if not exists blinkman_private.studio_counts (
 day date not null,
 item varchar(65) not null,
 visitor uuid not null,
 source varchar(12) not null, device varchar(12) not null,
 views integer not null default 0, shares integer not null default 0, posters integer not null default 0,
 primary key(day,item,visitor,source,device)
);
alter table blinkman_private.studio_counts enable row level security;
revoke all on blinkman_private.studio_counts from public, anon, authenticated;

create table if not exists blinkman_private.studio_windows (
 slot bigint primary key, hits integer not null
);
alter table blinkman_private.studio_windows enable row level security;
revoke all on blinkman_private.studio_windows from public, anon, authenticated;
commit;
select 'studio-data-v1' as migration, count(*) as ready
from blinkman_private.studio_settings where singleton;

