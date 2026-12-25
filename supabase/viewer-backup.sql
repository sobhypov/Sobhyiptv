-- Optional, run as project owner. Requires devices.id (uuid), license_id
-- and the app's device_sync RPC which validates p_secret and reports an active license.
begin;
create schema if not exists sobhy_private;
revoke all on schema sobhy_private from public, anon, authenticated;
create table if not exists sobhy_private.viewer_backup (
  license_key text not null,
  viewer integer not null check(viewer between 0 and 3),
  payload jsonb not null check(jsonb_typeof(payload)='object' and octet_length(payload::text)<=131072),
  saved_at timestamptz not null default now(),
  primary key (license_key, viewer)
);
alter table sobhy_private.viewer_backup enable row level security;
revoke all on sobhy_private.viewer_backup from public, anon, authenticated;

create or replace function public.sobhy_viewer_backup(
  p_id uuid, p_secret text, p_version text, p_viewer integer, p_payload jsonb
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  status jsonb;
  owner_key text;
  result jsonb;
begin
  if p_id is null or nullif(p_secret,'') is null or p_viewer is null or p_viewer not between 0 and 3 then
    raise exception 'invalid_request';
  end if;
  select license_id::text into owner_key from public.devices where id=p_id for update;
  if owner_key is null then raise exception 'inactive'; end if;
  status := public.device_sync(p_id=>p_id, p_secret=>p_secret, p_version=>p_version,
                               p_minutes=>0, p_last_msg=>0)::jsonb;
  if (status #>> '{license,state}') is distinct from 'active'
     or (status #>> '{license,expires_at}')::timestamptz <= now()
     or not exists (select 1 from public.devices where id=p_id and license_id::text=owner_key) then
    raise exception 'inactive';
  end if;
  if p_payload is not null then
    insert into sobhy_private.viewer_backup (license_key,viewer,payload)
      values (owner_key,p_viewer,p_payload)
      on conflict (license_key,viewer) do update set payload=excluded.payload,saved_at=now();
  end if;
  select payload into result from sobhy_private.viewer_backup where license_key=owner_key and viewer=p_viewer;
  return result;
end;
$$;
revoke all on function public.sobhy_viewer_backup(uuid,text,text,integer,jsonb) from public;
grant execute on function public.sobhy_viewer_backup(uuid,text,text,integer,jsonb) to anon, authenticated;
commit;
