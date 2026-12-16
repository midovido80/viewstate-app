-- Preserve the existing Android pair; iOS has a separate channel and runtime.
create or replace function public.vs_circle_update_device(p_token text,p_channel text,p_runtime text)
returns void language plpgsql security definer set search_path='' as $$
declare who uuid := viewstate_circle.actor();
begin
  update viewstate_circle.push_devices set update_channel=p_channel,update_runtime=p_runtime
  where user_id=who and token=p_token and ((p_channel='viewstate-next-pilot' and p_runtime ~ '^viewstate-next-android-[0-9]{1,6}$')
      or (p_channel='viewstate-ios-pilot' and p_runtime ~ '^viewstate-next-ios-[0-9]{1,6}$'))
    and (update_channel,update_runtime) is distinct from (p_channel,p_runtime);
end $$;

create or replace function public.vs_circle_announce_update(p_group uuid,p_channel text,p_runtime text)
returns integer language plpgsql security definer set search_path='' as $$
declare queued integer;
begin
  if p_group is null or p_channel is null or p_runtime is null
    or not ((p_channel='viewstate-next-pilot' and p_runtime ~ '^viewstate-next-android-[0-9]{1,6}$')
      or (p_channel='viewstate-ios-pilot' and p_runtime ~ '^viewstate-next-ios-[0-9]{1,6}$')) then
    raise exception 'PILOT_UPDATE_INVALID' using errcode='22023';
  end if;
  insert into viewstate_circle.update_announcements(id,channel,runtime)
  values(p_group,p_channel,p_runtime) on conflict do nothing;
  if not found then
    return 0;
  end if;
  -- The app badge comes from Expo's device-specific availability check.
  -- These entries are internal delivery records, hidden from the account inbox.
  with notices as (
    insert into viewstate_circle.notification_inbox(recipient,origin,kind,read_at,deliver)
    select distinct d.user_id,p_group,'app_update',now(),false
    from viewstate_circle.push_devices d where d.update_channel=p_channel and d.update_runtime=p_runtime
    returning id,recipient
  )
  insert into viewstate_circle.notification_delivery(notice_id,token)
  select n.id,d.token from notices n
  join viewstate_circle.push_devices d on d.user_id=n.recipient
  where d.update_channel=p_channel and d.update_runtime=p_runtime;
  get diagnostics queued=row_count;
  return queued;
end $$;
