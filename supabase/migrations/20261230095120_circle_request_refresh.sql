-- Refresh existing opt-in shares from the owner's committed workspace only.
-- Never copy private notes, person identifiers, or arbitrary source fields.
create function viewstate_circle.workspace_request_facts(source jsonb) returns jsonb
language plpgsql immutable set search_path='' as $$
declare projection jsonb; budget jsonb;
begin
  if jsonb_typeof(source) is distinct from 'object' then return null; end if;
  select coalesce(jsonb_object_agg(key,value),'{}'::jsonb) into projection
  from jsonb_each(source) where key=any(array[
    'purpose','propertyType','preferredAreaIds','preferredAreaMode','unspecifiedFields',
    'preferredNearbyServices','commercialActivity','commercialServices','preferredAmenities',
    'preferredAmenityExclusions','catalogPreferences','floorUse','propertyUse',
    'masterBedroomsMinimum','driverRoom','bedroomsMinimum','bathroomsMinimum','centralAC','kitchens',
    'rentalPeriodId','occupancy','swimmingPool','gym','seaView']);
  select coalesce(jsonb_object_agg(key,value),'{}'::jsonb) into budget
  from jsonb_each(case when jsonb_typeof(source->'budget')='object' then source->'budget' else '{}'::jsonb end)
  where key=any(array['minimum','maximum','currencyCode']);
  projection := projection || jsonb_build_object('notes','','budget',budget);
  -- Match circleRequestFacts: free text is private; share approved catalog values only.
  if not coalesce(projection->>'commercialActivity'=any(array['retail','office','restaurant','clinic','warehouse']),false) then
    projection := projection - 'commercialActivity';
  end if;
  if jsonb_typeof(projection->'preferredNearbyServices')='array' then
    projection := jsonb_set(projection,'{preferredNearbyServices}',
      (select coalesce(jsonb_agg(value),'[]'::jsonb) from jsonb_array_elements(projection->'preferredNearbyServices')
        where value#>>'{}'=any(array['supermarket','school','hospital','mosque','restaurant','bus_station','bank_atm','pharmacy','club_gym','beach','cafe','laundry','clinic','nursery','park','shopping_center','other'])));
  end if;
  if source->>'purpose'='buy' then
    projection := projection - array['rentalPeriodId','occupancy','swimmingPool','gym','seaView'];
  end if;
  if not (projection ? 'preferredAreaMode') then
    projection := projection || jsonb_build_object('preferredAreaMode',
      case when projection->'preferredAreaIds'='[]'::jsonb then 'all_kuwait' else 'specific_areas' end);
  end if;
  if not coalesce(viewstate_circle.valid_request_facts(projection),false) then return null; end if;
  return projection;
end $$;
revoke all on function viewstate_circle.workspace_request_facts(jsonb) from public,anon,authenticated;

create function viewstate_circle.on_workspace_request_refresh() returns trigger
language plpgsql security definer set search_path='' as $$
declare circle uuid; shared record; source jsonb; projection jsonb; changed boolean;
begin
  for circle in select distinct r.circle_id from viewstate_circle.requests r
    where r.owner_id=new.user_id order by r.circle_id
  loop
    perform 1 from viewstate_circle.circles where id=circle for update;
    changed := false;
    for shared in select r.* from viewstate_circle.requests r
      where r.circle_id=circle and r.owner_id=new.user_id
    loop
      source := new.payload->'records'->('requirement/' || shared.source_key::text);
      -- Legacy RPC-only shares have no local source. Do not destroy those on unrelated syncs.
      if source is null then continue; end if;
      projection := viewstate_circle.workspace_request_facts(source);
      if source->>'id' is distinct from shared.source_key::text or projection is null then
        delete from viewstate_circle.requests where id=shared.id;
        changed := true;
      elsif shared.facts is distinct from projection then
        update viewstate_circle.requests set facts=projection,revision=revision+1 where id=shared.id;
        changed := true;
      end if;
    end loop;
    if changed then perform viewstate_circle.bump(circle); end if;
  end loop;
  return new;
end $$;
revoke all on function viewstate_circle.on_workspace_request_refresh() from public,anon,authenticated;
-- The existing lifecycle trigger handles deletion before this refresh runs.
create trigger circle_workspace_request_refresh after insert or update of payload
on public.account_workspaces for each row execute function viewstate_circle.on_workspace_request_refresh();
