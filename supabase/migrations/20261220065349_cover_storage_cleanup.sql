-- Only orphan public-projection covers are collected; private workspace data is untouched.
-- Storage bytes MUST be deleted through Storage API, never DELETE storage.objects.
create table viewstate_circle.cover_cleanup (
 object_name text primary key,
 not_before timestamptz not null default (now()+interval '24 hours'),
 claim_id uuid,
 lease_until timestamptz,
 attempts integer not null default 0
);
alter table viewstate_circle.cover_cleanup enable row level security;
revoke all on viewstate_circle.cover_cleanup from public,anon,authenticated;

create function viewstate_circle.queue_old_cover() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if tg_op='DELETE' or old.object_name is distinct from new.object_name then
  insert into viewstate_circle.cover_cleanup(object_name) values(old.object_name)
  on conflict do nothing;
 end if;
 return null;
end $$;
revoke all on function viewstate_circle.queue_old_cover() from public,anon,authenticated;
create trigger queue_old_cover after delete or update on viewstate_circle.property_covers
for each row execute function viewstate_circle.queue_old_cover();

create function viewstate_circle.unlink_withdrawn_cover() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if new.state<>'published' or new.source_deleted then
  delete from viewstate_circle.property_covers
  where circle_id=new.circle_id and publisher_id=new.publisher_id and source_key=new.source_key;
 end if;
 return null;
end $$;
revoke all on function viewstate_circle.unlink_withdrawn_cover() from public,anon,authenticated;
create trigger unlink_withdrawn_cover after update of state,source_deleted on viewstate_circle.properties
for each row execute function viewstate_circle.unlink_withdrawn_cover();
delete from viewstate_circle.property_covers c using viewstate_circle.properties p
where c.circle_id=p.circle_id and c.publisher_id=p.publisher_id and c.source_key=p.source_key
and (p.state<>'published' or p.source_deleted);

create or replace function public.vs_circle_set_cover(p_circle uuid,p_source text,p_object text,p_approved boolean)
returns void language plpgsql security definer set search_path='' as $$
declare who uuid:=viewstate_circle.actor();
begin
 perform pg_advisory_xact_lock(hashtextextended(who::text,0));
 perform viewstate_circle.require_member(p_circle);
 if not exists(select 1 from viewstate_circle.properties p where p.circle_id=p_circle and p.publisher_id=who and p.source_key=p_source and p.state='published' and not p.source_deleted) then
  raise exception 'CIRCLE_PUBLICATION_REQUIRED' using errcode='42501';
 end if;
 if p_object is null then
  delete from viewstate_circle.property_covers where circle_id=p_circle and publisher_id=who and source_key=p_source;
  return;
 end if;
 if p_approved is distinct from true or p_object !~ ('^'||p_circle::text||'/'||who::text||'/[0-9a-f]{64}\.jpg$') then
  raise exception 'CIRCLE_COVER_APPROVAL_REQUIRED' using errcode='42501';
 end if;
 perform pg_advisory_xact_lock(hashtextextended('cover:'||p_object,0));
 if exists(select 1 from viewstate_circle.cover_cleanup where object_name=p_object and claim_id is not null) then
  raise exception 'CIRCLE_COVER_CLEANUP_RETRY' using errcode='40001';
 end if;
 if not exists(select 1 from storage.objects where bucket_id='circle-property-covers' and name=p_object) then
  raise exception 'CIRCLE_COVER_APPROVAL_REQUIRED' using errcode='42501';
 end if;
 delete from viewstate_circle.cover_cleanup where object_name=p_object;
 insert into viewstate_circle.property_covers(circle_id,publisher_id,source_key,object_name)
 values(p_circle,who,p_source,p_object)
 on conflict(circle_id,publisher_id,source_key) do update set object_name=excluded.object_name;
end $$;

create function public.vs_circle_claim_cover_cleanup()
returns table(object_name text,claim_id uuid)
language plpgsql security definer set search_path='' as $$
declare candidate record; claim uuid;
begin
 -- A failed/staged upload is eligible only after a full day and without ANY reference.
 insert into viewstate_circle.cover_cleanup(object_name,not_before)
 select s.name,now() from storage.objects s
 where s.bucket_id='circle-property-covers' and s.created_at<now()-interval '24 hours'
 and s.name ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}/[0-9a-f]{64}\.jpg$'
 and not exists(select 1 from viewstate_circle.property_covers c where c.object_name=s.name)
 limit 100 on conflict do nothing;
 for candidate in select c.object_name from viewstate_circle.cover_cleanup c
 where c.not_before<=now() and (c.lease_until is null or c.lease_until<now())
 order by c.not_before limit 10 loop
  perform pg_advisory_xact_lock(hashtextextended('cover:'||candidate.object_name,0));
  if exists(select 1 from viewstate_circle.property_covers c where c.object_name=candidate.object_name) then
   delete from viewstate_circle.cover_cleanup c where c.object_name=candidate.object_name;
   continue;
  end if;
  claim:=gen_random_uuid();
  update viewstate_circle.cover_cleanup c set claim_id=claim,lease_until=now()+interval '10 minutes',attempts=attempts+1
  where c.object_name=candidate.object_name and (c.lease_until is null or c.lease_until<now());
  if found then object_name:=candidate.object_name; claim_id:=claim; return next; end if;
 end loop;
end $$;
create function public.vs_circle_finish_cover_cleanup(p_object text,p_claim uuid,p_success boolean)
returns void language plpgsql security definer set search_path='' as $$
begin
 perform pg_advisory_xact_lock(hashtextextended('cover:'||p_object,0));
 if p_success then
  delete from viewstate_circle.cover_cleanup c where c.object_name=p_object and c.claim_id=p_claim;
 else
  update viewstate_circle.cover_cleanup c set claim_id=null,lease_until=null,not_before=now()+interval '1 hour'
  where c.object_name=p_object and c.claim_id=p_claim;
 end if;
end $$;
revoke all on function public.vs_circle_claim_cover_cleanup() from public,anon,authenticated;
revoke all on function public.vs_circle_finish_cover_cleanup(text,uuid,boolean) from public,anon,authenticated;
grant execute on function public.vs_circle_claim_cover_cleanup() to service_role;
grant execute on function public.vs_circle_finish_cover_cleanup(text,uuid,boolean) to service_role;
