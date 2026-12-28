create table viewstate_circle.property_photos (
 circle_id uuid not null,
 publisher_id uuid not null,
 source_key text not null,
 position smallint not null check(position between 1 and 5),
 object_name text not null,
 thumbnail_name text not null,
 primary key(circle_id,publisher_id,source_key,position),
 foreign key(circle_id,publisher_id,source_key) references viewstate_circle.properties(circle_id,publisher_id,source_key)
);
create index property_photos_object on viewstate_circle.property_photos(object_name);
create index property_photos_thumbnail on viewstate_circle.property_photos(thumbnail_name);
alter table viewstate_circle.property_photos enable row level security;
revoke all on viewstate_circle.property_photos from public,anon,authenticated;

create function viewstate_circle.queue_old_photo() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 insert into viewstate_circle.cover_cleanup(object_name) values(old.object_name),(old.thumbnail_name) on conflict do nothing;
 return null;
end $$;
revoke all on function viewstate_circle.queue_old_photo() from public,anon,authenticated;
create trigger queue_old_photo after delete or update on viewstate_circle.property_photos
for each row execute function viewstate_circle.queue_old_photo();

create or replace function viewstate_circle.unlink_withdrawn_cover() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if new.state<>'published' or new.source_deleted then
  delete from viewstate_circle.property_covers where circle_id=new.circle_id and publisher_id=new.publisher_id and source_key=new.source_key;
  delete from viewstate_circle.property_photos where circle_id=new.circle_id and publisher_id=new.publisher_id and source_key=new.source_key;
 end if;
 return null;
end $$;

create or replace function viewstate_circle.can_read_cover(p_name text) returns boolean
language sql stable security definer set search_path='' as $$
 select exists(
  select 1 from viewstate_circle.properties p
  where p.state='published' and not p.source_deleted
  and viewstate_circle.is_member(p.circle_id) and viewstate_circle.publisher_active(p.circle_id,p.publisher_id)
  and (exists(select 1 from viewstate_circle.property_covers c where c.circle_id=p.circle_id and c.publisher_id=p.publisher_id and c.source_key=p.source_key and c.object_name=p_name)
   or exists(select 1 from viewstate_circle.property_photos c where c.circle_id=p.circle_id and c.publisher_id=p.publisher_id and c.source_key=p.source_key and p_name in(c.object_name,c.thumbnail_name)))
 )
$$;

create or replace function public.vs_circle_publish_reviewed(
 p_circle uuid,p_source text,p_expected bigint,p_operation uuid,p_facts jsonb,p_object text,p_approved boolean
) returns jsonb language plpgsql security definer set search_path='' as $$
declare who uuid:=viewstate_circle.actor(); result jsonb; previous_operation uuid; previous_object text;
begin
 perform pg_advisory_xact_lock(hashtextextended(who::text,0));
 perform viewstate_circle.require_member(p_circle);
 select p.last_operation into previous_operation from viewstate_circle.properties p where p.circle_id=p_circle and p.publisher_id=who and p.source_key=p_source;
 select c.object_name into previous_object from viewstate_circle.property_covers c where c.circle_id=p_circle and c.publisher_id=who and c.source_key=p_source;
 if p_approved is distinct from (p_object is not null) then raise exception 'CIRCLE_COVER_APPROVAL_REQUIRED' using errcode='42501'; end if;
 if previous_operation=p_operation and previous_object is distinct from p_object then raise exception 'CIRCLE_OPERATION_REUSED' using errcode='22023'; end if;
 result:=public.vs_circle_publish(p_circle,p_source,p_expected,p_operation,p_facts,false);
 if previous_operation is distinct from p_operation then
  delete from viewstate_circle.property_photos where circle_id=p_circle and publisher_id=who and source_key=p_source;
  perform public.vs_circle_set_cover(p_circle,p_source,p_object,p_approved);
 end if;
 return result;
end $$;

create function public.vs_circle_publish_photos(
 p_circle uuid,p_source text,p_expected bigint,p_operation uuid,p_facts jsonb,p_photos jsonb,p_approved boolean
) returns jsonb language plpgsql security definer set search_path='' as $$
declare who uuid:=viewstate_circle.actor(); result jsonb; previous_operation uuid; previous_photos jsonb; photo jsonb; path text; slot smallint:=0;
begin
 perform pg_advisory_xact_lock(hashtextextended(who::text,0));
 perform viewstate_circle.require_member(p_circle);
 if p_photos is null or jsonb_typeof(p_photos)<>'array' then raise exception 'CIRCLE_PHOTO_INVALID' using errcode='22023'; end if;
 if jsonb_array_length(p_photos)>5 or p_approved is distinct from (jsonb_array_length(p_photos)>0) then raise exception 'CIRCLE_PHOTO_APPROVAL_REQUIRED' using errcode='42501'; end if;
 select p.last_operation into previous_operation from viewstate_circle.properties p where p.circle_id=p_circle and p.publisher_id=who and p.source_key=p_source;
 select coalesce(jsonb_agg(jsonb_build_object('image',c.object_name,'thumbnail',c.thumbnail_name) order by c.position),'[]'::jsonb) into previous_photos
 from viewstate_circle.property_photos c where c.circle_id=p_circle and c.publisher_id=who and c.source_key=p_source;
 if previous_operation=p_operation and previous_photos is distinct from p_photos then raise exception 'CIRCLE_OPERATION_REUSED' using errcode='22023'; end if;
 for photo in select value from jsonb_array_elements(p_photos) loop
  if jsonb_typeof(photo)<>'object' or not(photo ? 'image' and photo ? 'thumbnail') or (photo-'image'-'thumbnail')<>'{}'::jsonb then raise exception 'CIRCLE_PHOTO_INVALID' using errcode='22023'; end if;
  for path in select photo->>'image' union select photo->>'thumbnail' loop
   if path is null or path !~ ('^'||p_circle::text||'/'||who::text||'/[0-9a-f]{64}\.jpg$') then raise exception 'CIRCLE_PHOTO_INVALID' using errcode='42501'; end if;
   perform pg_advisory_xact_lock(hashtextextended('cover:'||path,0));
   if exists(select 1 from viewstate_circle.cover_cleanup c where c.object_name=path and c.claim_id is not null) then raise exception 'CIRCLE_COVER_CLEANUP_RETRY' using errcode='40001'; end if;
   if not exists(select 1 from storage.objects s where s.bucket_id='circle-property-covers' and s.name=path) then raise exception 'CIRCLE_PHOTO_UPLOAD_REQUIRED' using errcode='42501'; end if;
   delete from viewstate_circle.cover_cleanup c where c.object_name=path;
  end loop;
 end loop;
 result:=public.vs_circle_publish_reviewed(p_circle,p_source,p_expected,p_operation,p_facts,p_photos->0->>'image',p_approved);
 if previous_operation is distinct from p_operation then
  for photo in select value from jsonb_array_elements(p_photos) loop
   slot:=slot+1;
   insert into viewstate_circle.property_photos values(p_circle,who,p_source,slot,photo->>'image',photo->>'thumbnail');
  end loop;
 end if;
 return result;
end $$;
revoke all on function public.vs_circle_publish_photos(uuid,text,bigint,uuid,jsonb,jsonb,boolean) from public,anon;
grant execute on function public.vs_circle_publish_photos(uuid,text,bigint,uuid,jsonb,jsonb,boolean) to authenticated;

create function public.vs_circle_get_photos(p_circle uuid,p_property uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare result jsonb;
begin
 perform viewstate_circle.require_member(p_circle);
 select jsonb_agg(jsonb_build_object('image',c.object_name,'thumbnail',c.thumbnail_name) order by c.position) into result
 from viewstate_circle.property_photos c join viewstate_circle.properties p using(circle_id,publisher_id,source_key)
 where p.id=p_property and p.circle_id=p_circle and p.state='published' and not p.source_deleted
 and viewstate_circle.publisher_active(p.circle_id,p.publisher_id);
 if result is null then
  select jsonb_build_array(jsonb_build_object('image',c.object_name,'thumbnail',c.object_name)) into result
  from viewstate_circle.property_covers c join viewstate_circle.properties p using(circle_id,publisher_id,source_key)
  where p.id=p_property and p.circle_id=p_circle and p.state='published' and not p.source_deleted
  and viewstate_circle.publisher_active(p.circle_id,p.publisher_id);
 end if;
 return coalesce(result,'[]'::jsonb);
end $$;
revoke all on function public.vs_circle_get_photos(uuid,uuid) from public,anon;
grant execute on function public.vs_circle_get_photos(uuid,uuid) to authenticated;

create or replace function public.vs_circle_claim_cover_cleanup()
returns table(object_name text,claim_id uuid)
language plpgsql security definer set search_path='' as $$
declare candidate record; claim uuid;
begin
 insert into viewstate_circle.cover_cleanup(object_name,not_before)
 select s.name,now() from storage.objects s
 where s.bucket_id='circle-property-covers' and s.created_at<now()-interval '24 hours'
 and s.name ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}/[0-9a-f]{64}\.jpg$'
 and not exists(select 1 from viewstate_circle.property_covers c where c.object_name=s.name)
 and not exists(select 1 from viewstate_circle.property_photos c where s.name in(c.object_name,c.thumbnail_name))
 limit 100 on conflict do nothing;
 for candidate in select c.object_name from viewstate_circle.cover_cleanup c
 where c.not_before<=now() and (c.lease_until is null or c.lease_until<now()) order by c.not_before limit 10 loop
  perform pg_advisory_xact_lock(hashtextextended('cover:'||candidate.object_name,0));
  if exists(select 1 from viewstate_circle.property_covers c where c.object_name=candidate.object_name)
   or exists(select 1 from viewstate_circle.property_photos c where candidate.object_name in(c.object_name,c.thumbnail_name)) then
   delete from viewstate_circle.cover_cleanup c where c.object_name=candidate.object_name;
   continue;
  end if;
  claim:=gen_random_uuid();
  update viewstate_circle.cover_cleanup c set claim_id=claim,lease_until=now()+interval '10 minutes',attempts=attempts+1
  where c.object_name=candidate.object_name and (c.lease_until is null or c.lease_until<now());
  if found then object_name:=candidate.object_name; claim_id:=claim; return next; end if;
 end loop;
end $$;
