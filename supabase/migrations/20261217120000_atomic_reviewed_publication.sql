-- A staged cover remains private until facts and its explicit approval commit together.
-- Old publication RPCs remain available for installed clients.
create function public.vs_circle_publish_reviewed(
 p_circle uuid,p_source text,p_expected bigint,p_operation uuid,p_facts jsonb,
 p_object text,p_approved boolean
) returns jsonb language plpgsql security definer set search_path='' as $$
declare who uuid:=viewstate_circle.actor(); result jsonb; previous_operation uuid; previous_object text;
begin
 perform pg_advisory_xact_lock(hashtextextended(who::text,0));
 perform viewstate_circle.require_member(p_circle);
 select p.last_operation into previous_operation from viewstate_circle.properties p
 where p.circle_id=p_circle and p.publisher_id=who and p.source_key=p_source;
 select c.object_name into previous_object from viewstate_circle.property_covers c
 where c.circle_id=p_circle and c.publisher_id=who and c.source_key=p_source;
 if p_approved is distinct from (p_object is not null) then
  raise exception 'CIRCLE_COVER_APPROVAL_REQUIRED' using errcode='42501';
 end if;
 if previous_operation=p_operation and previous_object is distinct from p_object then
  raise exception 'CIRCLE_OPERATION_REUSED' using errcode='22023';
 end if;
 result:=public.vs_circle_publish(p_circle,p_source,p_expected,p_operation,p_facts,false);
 if previous_operation is distinct from p_operation then
  perform public.vs_circle_set_cover(p_circle,p_source,p_object,p_approved);
 end if;
 return result;
end $$;
revoke all on function public.vs_circle_publish_reviewed(uuid,text,bigint,uuid,jsonb,text,boolean) from public,anon;
grant execute on function public.vs_circle_publish_reviewed(uuid,text,bigint,uuid,jsonb,text,boolean) to authenticated;
