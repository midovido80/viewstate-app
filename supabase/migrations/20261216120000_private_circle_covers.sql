-- Covers are explicit publications, never private-workspace media links.
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('circle-property-covers','circle-property-covers',false,2097152,array['image/jpeg']);
create table viewstate_circle.property_covers (
 circle_id uuid not null,
 publisher_id uuid not null,
 source_key text not null,
 object_name text not null,
 primary key(circle_id,publisher_id,source_key),
 foreign key(circle_id,publisher_id,source_key) references viewstate_circle.properties(circle_id,publisher_id,source_key)
);
alter table viewstate_circle.property_covers enable row level security;
revoke all on viewstate_circle.property_covers from public,anon,authenticated;

create function viewstate_circle.can_read_cover(p_name text) returns boolean
language sql stable security definer set search_path='' as $$
 select exists(select 1 from viewstate_circle.property_covers c
 join viewstate_circle.properties p using(circle_id,publisher_id,source_key)
 where c.object_name=p_name and p.state='published' and not p.source_deleted
 and viewstate_circle.is_member(p.circle_id) and viewstate_circle.publisher_active(p.circle_id,p.publisher_id))
$$;
revoke all on function viewstate_circle.can_read_cover(text) from public,anon;
grant execute on function viewstate_circle.can_read_cover(text) to authenticated;
create policy circle_cover_read on storage.objects for select to authenticated
using(bucket_id='circle-property-covers' and viewstate_circle.can_read_cover(name));
create policy circle_cover_insert on storage.objects for insert to authenticated
with check(bucket_id='circle-property-covers'
 and name ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}/[0-9a-f]{64}\.jpg$'
 and (storage.foldername(name))[2]=(select auth.uid())::text
 and viewstate_circle.is_member(((storage.foldername(name))[1])::uuid));
-- No update/public-read policy: a guessed object path grants no access.
create function public.vs_circle_set_cover(p_circle uuid,p_source text,p_object text,p_approved boolean)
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
 if p_approved is distinct from true or p_object !~ ('^'||p_circle::text||'/'||who::text||'/[0-9a-f]{64}\.jpg$')
 or not exists(select 1 from storage.objects where bucket_id='circle-property-covers' and name=p_object) then
   raise exception 'CIRCLE_COVER_APPROVAL_REQUIRED' using errcode='42501';
 end if;
 insert into viewstate_circle.property_covers(circle_id,publisher_id,source_key,object_name)
 values(p_circle,who,p_source,p_object)
 on conflict(circle_id,publisher_id,source_key) do update set object_name=excluded.object_name;
end $$;
create function public.vs_circle_get_cover(p_circle uuid,p_property uuid) returns text
language plpgsql stable security definer set search_path='' as $$
declare result text;
begin
 perform viewstate_circle.require_member(p_circle);
 select c.object_name into result from viewstate_circle.property_covers c
 join viewstate_circle.properties p using(circle_id,publisher_id,source_key)
 where p.id=p_property and p.circle_id=p_circle and p.state='published' and not p.source_deleted
 and viewstate_circle.publisher_active(p.circle_id,p.publisher_id) and viewstate_circle.can_read_cover(c.object_name);
 return result;
end $$;
revoke all on function public.vs_circle_set_cover(uuid,text,text,boolean) from public,anon;
revoke all on function public.vs_circle_get_cover(uuid,uuid) from public,anon;
grant execute on function public.vs_circle_set_cover(uuid,text,text,boolean) to authenticated;
grant execute on function public.vs_circle_get_cover(uuid,uuid) to authenticated;
