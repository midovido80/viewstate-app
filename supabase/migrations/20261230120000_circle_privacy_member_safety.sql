-- Member controls are enforced at the database boundary, including older clients.
create table viewstate_circle.member_blocks (
 blocker uuid not null references auth.users(id) on delete cascade,
 blocked uuid not null references auth.users(id) on delete cascade,
 created_at timestamptz not null default now(),
 primary key(blocker,blocked), check(blocker<>blocked)
);
create index circle_blocks_reverse on viewstate_circle.member_blocks(blocked,blocker);
alter table viewstate_circle.member_blocks enable row level security;
revoke all on viewstate_circle.member_blocks from public,anon,authenticated;

create function viewstate_circle.safety_can_interact(a uuid,b uuid) returns boolean
language sql stable security definer set search_path='' as $$
 select a is not null and b is not null and not exists(
 select 1 from viewstate_circle.member_blocks where (blocker=a and blocked=b) or (blocker=b and blocked=a))
$$;
create function viewstate_circle.safety_can_see_member(p_user uuid) returns boolean
language sql stable security definer set search_path='' as $$
 select viewstate_circle.safety_can_interact(auth.uid(),p_user)
$$;
revoke all on function viewstate_circle.safety_can_interact(uuid,uuid),viewstate_circle.safety_can_see_member(uuid) from public,anon,authenticated;
grant execute on function viewstate_circle.safety_can_see_member(uuid) to authenticated;

drop policy circle_properties_read on viewstate_circle.properties;
create policy circle_properties_read on viewstate_circle.properties for select to authenticated using (
 state='published' and viewstate_circle.is_member(circle_id)
 and viewstate_circle.publisher_active(circle_id,publisher_id)
 and viewstate_circle.safety_can_see_member(publisher_id)
 and (publisher_id=viewstate_circle.actor() or (
 coalesce(facts->>'marketingStatus','active')='active' and coalesce(facts->>'rentalAvailability','available')='available'))
);
drop policy circle_members_read on viewstate_circle.members;
create policy circle_members_read on viewstate_circle.members for select to authenticated using (
 user_id=auth.uid() or (viewstate_circle.is_member(circle_id) and viewstate_circle.safety_can_see_member(user_id)
 and (not private_phone_invite or state='active'))
);

create or replace view viewstate_circle.current_matches as
select m.*,r.owner_id as requester,p.publisher_id as publisher
from viewstate_circle.matches m
join viewstate_circle.requests r on r.id=m.request_id and r.circle_id=m.circle_id
join viewstate_circle.properties p on p.id=m.property_id and p.circle_id=m.circle_id
where r.revision=m.request_revision and p.revision=m.property_revision
 and p.state='published' and not p.source_deleted
 and coalesce(p.facts->>'marketingStatus','active')='active'
 and coalesce(p.facts->>'rentalAvailability','available')='available'
 and viewstate_circle.publisher_active(m.circle_id,r.owner_id)
 and viewstate_circle.publisher_active(m.circle_id,p.publisher_id)
 and viewstate_circle.safety_can_interact(r.owner_id,p.publisher_id);

create or replace function public.vs_circle_matching_workspace(p_circle uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare who uuid:=viewstate_circle.require_member(p_circle);
begin
 return jsonb_build_object(
 'processing',exists(select 1 from viewstate_circle.change_queue where circle_id=p_circle),
 'requests',coalesce((select jsonb_agg(jsonb_build_object(
 'id',r.id,'local_id',case when r.owner_id=who then r.source_key end,
 'type',r.facts->>'propertyType','purpose',r.facts->>'purpose',
 'budget_visible',r.owner_id=who or exists(select 1 from viewstate_circle.current_matches m where m.request_id=r.id and m.publisher=who),
 'facts',(select jsonb_object_agg(e.key,e.value) from jsonb_each(r.facts) e where
 e.key=any(array['propertyType','purpose','preferredAreaIds','preferredAreaMode'])
 or (r.owner_id=who or exists(select 1 from viewstate_circle.current_matches m where m.request_id=r.id and m.publisher=who))
 and e.key=any(array['budget','unspecifiedFields','preferredNearbyServices','commercialActivity','commercialServices',
 'preferredAmenities','preferredAmenityExclusions','catalogPreferences','floorUse','propertyUse',
 'masterBedroomsMinimum','driverRoom','bedroomsMinimum','bathroomsMinimum','centralAC','kitchens',
 'rentalPeriodId','occupancy','swimmingPool','gym','seaView']))
 ) order by r.id) from viewstate_circle.requests r where r.circle_id=p_circle
 and viewstate_circle.publisher_active(p_circle,r.owner_id)
 and viewstate_circle.safety_can_interact(who,r.owner_id)
 and viewstate_circle.valid_request_facts(r.facts)),'[]'::jsonb),
 'matches',coalesce((select jsonb_agg(jsonb_build_object('id',m.id,'request_id',m.request_id,'property_id',m.property_id,'score',m.score) order by m.score desc,m.id)
 from viewstate_circle.current_matches m where m.circle_id=p_circle and who in(m.requester,m.publisher)),'[]'::jsonb));
end $$;

create function public.vs_circle_leave(p_circle uuid) returns void
language plpgsql security definer set search_path='' as $$
declare who uuid:=viewstate_circle.actor(); circle_owner uuid; current_state text;
begin
 perform pg_advisory_xact_lock(hashtextextended(who::text,0));
 select owner_id into circle_owner from viewstate_circle.circles where id=p_circle for update;
 if circle_owner=who then raise exception 'CIRCLE_OWNER_TRANSFER_REQUIRED' using errcode='22023'; end if;
 select state into current_state from viewstate_circle.members where circle_id=p_circle and user_id=who;
 if current_state is null then raise exception 'CIRCLE_MEMBERSHIP_REQUIRED' using errcode='42501'; end if;
 if current_state='revoked' then return; end if;
 update viewstate_circle.members set state='revoked',generation=generation+1,is_manager=false,starred=false where circle_id=p_circle and user_id=who;
 update viewstate_circle.properties set state='withdrawn',revision=revision+1,updated_at=now() where circle_id=p_circle and publisher_id=who and state='published';
 delete from viewstate_circle.requests where circle_id=p_circle and owner_id=who;
 update viewstate_circle.join_reviews set state='rejected' where circle_id=p_circle and user_id=who and state='pending';
 perform viewstate_circle.bump(p_circle);
end $$;

create function viewstate_circle.safety_membership_guard() returns trigger
language plpgsql security definer set search_path='' as $$
declare circle_owner uuid;
begin
 if new.state not in ('active','invited') then return new; end if;
 select owner_id into circle_owner from viewstate_circle.circles where id=new.circle_id;
 if not viewstate_circle.safety_can_interact(circle_owner,new.user_id)
 or (auth.uid() is not null and not viewstate_circle.safety_can_interact(auth.uid(),new.user_id)) then
  if new.state='invited' then return null; end if;
  raise exception 'CIRCLE_INTERACTION_BLOCKED' using errcode='42501';
 end if;
 return new;
end $$;
create trigger circle_safety_membership before insert or update of state on viewstate_circle.members
for each row execute function viewstate_circle.safety_membership_guard();

create function public.vs_circle_block(p_circle uuid,p_user uuid) returns void
language plpgsql security definer set search_path='' as $$
declare who uuid:=viewstate_circle.actor(); c uuid;
begin
 if p_user is null or p_user=who or not exists(select 1 from viewstate_circle.members where circle_id=p_circle and user_id=who)
 or not exists(select 1 from viewstate_circle.members where circle_id=p_circle and user_id=p_user) then
 raise exception 'CIRCLE_MEMBER_UNAVAILABLE' using errcode='42501'; end if;
 perform pg_advisory_xact_lock(hashtextextended(who::text,20));
 insert into viewstate_circle.member_blocks(blocker,blocked) values(who,p_user) on conflict do nothing;
 -- Revoke pending invitations from either side without changing active membership.
 for c in select distinct m.circle_id from viewstate_circle.members m join viewstate_circle.circles x on x.id=m.circle_id
 where (m.user_id=who and x.owner_id=p_user) or (m.user_id=p_user and x.owner_id=who) order by m.circle_id loop
  perform 1 from viewstate_circle.circles where id=c for update;
  update viewstate_circle.members set state='revoked',generation=generation+1,is_manager=false,starred=false
  where circle_id=c and state='invited' and user_id in(who,p_user);
 end loop;
 for c in select a.circle_id from viewstate_circle.members a join viewstate_circle.members b using(circle_id)
 where a.user_id=who and b.user_id=p_user and a.state='active' and b.state='active' order by a.circle_id loop
  perform 1 from viewstate_circle.circles where id=c for update;
  perform viewstate_circle.bump(c);
 end loop;
end $$;
create function public.vs_circle_unblock(p_user uuid) returns void
language plpgsql security definer set search_path='' as $$
declare who uuid:=viewstate_circle.actor(); c uuid;
begin
 delete from viewstate_circle.member_blocks where blocker=who and blocked=p_user;
 if not found then return; end if;
 for c in select a.circle_id from viewstate_circle.members a join viewstate_circle.members b using(circle_id)
 where a.user_id=who and b.user_id=p_user and a.state='active' and b.state='active' order by a.circle_id loop
  perform 1 from viewstate_circle.circles where id=c for update;
  perform viewstate_circle.bump(c);
 end loop;
end $$;
create function public.vs_circle_blocks() returns jsonb
language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_agg(jsonb_build_object('user_id',b.blocked,'display_name',coalesce(p.display_name,''),'created_at',b.created_at) order by b.created_at desc),'[]'::jsonb)
 from viewstate_circle.member_blocks b left join public.user_profiles p on p.user_id=b.blocked where b.blocker=viewstate_circle.actor()
$$;

-- Central operator inbox, deliberately independent of circle owners.
create table viewstate_circle.moderation_reports (
 id uuid primary key default gen_random_uuid(),
 reporter uuid references auth.users(id) on delete set null,
 circle_id uuid not null references viewstate_circle.circles(id),
 target_user uuid references auth.users(id) on delete set null,
 operation_id uuid not null,
 category text not null check(category in ('spam','harassment','fraud','privacy','other')),
 details text not null check(length(details)<=1000),
 status text not null default 'received' check(status in ('received','reviewing','resolved','dismissed')),
 created_at timestamptz not null default now(),
 unique(reporter,operation_id)
);
create index circle_reports_queue on viewstate_circle.moderation_reports(status,created_at);
alter table viewstate_circle.moderation_reports enable row level security;
revoke all on viewstate_circle.moderation_reports from public,anon,authenticated;
grant select on viewstate_circle.moderation_reports to service_role;
grant usage on schema viewstate_circle to service_role;
create policy circle_reports_operator_read on viewstate_circle.moderation_reports for select to service_role using(true);
comment on table viewstate_circle.moderation_reports is 'Private central moderation inbox. No client read of others reports. Assign reviewers separately; received does not imply reviewed.';

create function public.vs_circle_report(p_circle uuid,p_user uuid,p_category text,p_details text,p_operation uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare who uuid:=viewstate_circle.actor(); r viewstate_circle.moderation_reports;
begin
 if p_operation is null or p_category is null or p_category not in ('spam','harassment','fraud','privacy','other')
 or p_details is null or length(p_details)>1000 or p_user is null or p_user=who then
 raise exception 'CIRCLE_REPORT_INVALID' using errcode='22023'; end if;
 if not exists(select 1 from viewstate_circle.members where circle_id=p_circle and user_id=who)
 or not exists(select 1 from viewstate_circle.members where circle_id=p_circle and user_id=p_user) then
 raise exception 'CIRCLE_MEMBER_UNAVAILABLE' using errcode='42501'; end if;
 perform pg_advisory_xact_lock(hashtextextended(who::text,21));
 select * into r from viewstate_circle.moderation_reports where reporter=who and operation_id=p_operation;
 if found then
  if r.circle_id<>p_circle or r.target_user<>p_user or r.category<>p_category or r.details<>btrim(p_details) then
   raise exception 'CIRCLE_REPORT_OPERATION_CONFLICT' using errcode='22023'; end if;
 else
  if (select count(*) from viewstate_circle.moderation_reports where reporter=who and created_at>now()-interval '1 day')>=10 then
   raise exception 'CIRCLE_REPORT_LIMIT' using errcode='22023'; end if;
  insert into viewstate_circle.moderation_reports(reporter,circle_id,target_user,operation_id,category,details)
  values(who,p_circle,p_user,p_operation,p_category,btrim(p_details)) returning * into r;
 end if;
 return jsonb_build_object('id',r.id,'status',r.status,'created_at',r.created_at);
end $$;
create function public.vs_circle_my_reports() returns jsonb
language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_agg(jsonb_build_object('id',id,'circle_id',circle_id,'category',category,'status',status,'created_at',created_at) order by created_at desc),'[]'::jsonb)
 from (select * from viewstate_circle.moderation_reports where reporter=viewstate_circle.actor() order by created_at desc limit 100) r
$$;

-- Harden existing functions while preserving their validation and ACLs.
do $$
declare original text; patched text;
begin
 original:=pg_get_functiondef('public.vs_circle_directory(uuid)'::regprocedure);
 patched:=replace(original,'where m.circle_id=p_circle and (','where viewstate_circle.safety_can_interact(who,m.user_id) and m.circle_id=p_circle and (');
 if original=patched then raise exception 'SAFETY_DIRECTORY_PATCH_FAILED'; end if; execute patched;
 original:=pg_get_functiondef('public.vs_circle_members(uuid)'::regprocedure);
 patched:=replace(original,'where m.circle_id=p_circle and (','where viewstate_circle.safety_can_interact(who,m.user_id) and m.circle_id=p_circle and (');
 if original=patched then raise exception 'SAFETY_LEGACY_MEMBERS_PATCH_FAILED'; end if; execute patched;
 original:=pg_get_functiondef('public.vs_circle_attribution(uuid)'::regprocedure);
 patched:=replace(original,'where m.circle_id=p_circle and m.state=','where viewstate_circle.safety_can_interact(who,m.user_id) and m.circle_id=p_circle and m.state=');
 patched:=replace(patched,'where r.circle_id=p_circle and','where viewstate_circle.safety_can_interact(who,r.owner_id) and r.circle_id=p_circle and');
 if original=patched then raise exception 'SAFETY_ATTRIBUTION_PATCH_FAILED'; end if; execute patched;
 original:=pg_get_functiondef('viewstate_circle.can_read_cover(text)'::regprocedure);
 patched:=replace(original,'where p.state=','where viewstate_circle.safety_can_interact(auth.uid(),p.publisher_id) and p.state=');
 if original=patched then raise exception 'SAFETY_COVER_PATCH_FAILED'; end if; execute patched;
 original:=pg_get_functiondef('viewstate_circle.cooperation_available(viewstate_circle.cooperations)'::regprocedure);
 patched:=replace(original,'where p.id=c.property_id','where viewstate_circle.safety_can_interact(c.requester_id,c.publisher_id) and p.id=c.property_id');
 if original=patched then raise exception 'SAFETY_COOPERATION_PATCH_FAILED'; end if; execute patched;
 original:=pg_get_functiondef('public.vs_circle_worker_commit(uuid,bigint,jsonb)'::regprocedure);
 patched:=replace(original,'where r.owner_id<>p.publisher_id','where viewstate_circle.safety_can_interact(r.owner_id,p.publisher_id) and r.owner_id<>p.publisher_id');
 if original=patched then raise exception 'SAFETY_MATCH_PATCH_FAILED'; end if; execute patched;
 original:=pg_get_functiondef('public.vs_circle_worker_snapshot(uuid)'::regprocedure);
 patched:=replace(original,'''revision'',c.revision,','''revision'',c.revision,''blockedPairs'',coalesce((select jsonb_agg(jsonb_build_object(''a'',b.blocker,''b'',b.blocked)) from viewstate_circle.member_blocks b where exists(select 1 from viewstate_circle.members m where m.circle_id=c.id and m.user_id=b.blocker and m.state=''active'') and exists(select 1 from viewstate_circle.members m where m.circle_id=c.id and m.user_id=b.blocked and m.state=''active'')),''[]''::jsonb),');
 if original=patched then raise exception 'SAFETY_SNAPSHOT_PATCH_FAILED'; end if; execute patched;
 original:=pg_get_functiondef('public.vs_circle_invite_accept(text)'::regprocedure);
 patched:=replace(original,'if not found or not viewstate_circle.publisher_active(link.circle_id,link.inviter) then','if not found or not viewstate_circle.safety_can_interact(who,link.inviter) or not viewstate_circle.safety_can_interact(who,(select owner_id from viewstate_circle.circles where id=link.circle_id)) or not viewstate_circle.publisher_active(link.circle_id,link.inviter) then');
 if original=patched then raise exception 'SAFETY_LINK_ACCEPT_PATCH_FAILED'; end if; execute patched;
 original:=pg_get_functiondef('public.vs_circle_invite_preview(text)'::regprocedure);
 patched:=replace(original,'where l.token_hash=','where viewstate_circle.safety_can_interact(who,l.inviter) and viewstate_circle.safety_can_interact(who,c.owner_id) and l.token_hash=');
 if original=patched then raise exception 'SAFETY_LINK_PREVIEW_PATCH_FAILED'; end if; execute patched;
end $$;

revoke all on function viewstate_circle.safety_membership_guard() from public,anon,authenticated;

create function viewstate_circle.safety_notice_actor(n viewstate_circle.notification_inbox) returns uuid
language plpgsql stable security definer set search_path='' as $$
declare peer uuid;
begin
 if n.kind in ('invite','join_approved') then select owner_id into peer from viewstate_circle.circles where id=n.circle_id;
 elsif n.kind='listing' then select p.publisher_id into peer from viewstate_circle.activity_outbox a join viewstate_circle.properties p on p.id=a.listing_id where a.id=n.origin;
 elsif n.kind='match' then select case when m.requester=n.recipient then m.publisher else m.requester end into peer from viewstate_circle.current_matches m where m.id=n.origin;
 elsif n.kind='cooperation' then select case when c.requester_id=n.recipient then c.publisher_id else c.requester_id end into peer from viewstate_circle.cooperation_outbox o join viewstate_circle.cooperations c on c.id=o.cooperation_id where o.id=n.origin;
 elsif n.kind='join_request' then select user_id into peer from viewstate_circle.join_reviews where id=n.origin;
 end if;
 return peer;
end $$;
create function viewstate_circle.safety_notice_allowed(n viewstate_circle.notification_inbox) returns boolean
language plpgsql stable security definer set search_path='' as $$
declare peer uuid;
begin
 if n.kind in ('test','app_update') then return true; end if;
 peer:=viewstate_circle.safety_notice_actor(n);
 return viewstate_circle.safety_can_interact(n.recipient,peer)
 and exists(select 1 from viewstate_circle.members where circle_id=n.circle_id and user_id=n.recipient
 and (state='active' or state='invited' and n.kind='invite'));
end $$;
revoke all on function viewstate_circle.safety_notice_actor(viewstate_circle.notification_inbox),viewstate_circle.safety_notice_allowed(viewstate_circle.notification_inbox) from public,anon,authenticated;

do $$
declare name text; excluded text; definition text; patched text;
begin
 foreach name in array array['vs_circle_notification_inbox','vs_circle_notification_inbox_v2','vs_circle_notification_inbox_v3','vs_circle_notification_inbox_v4'] loop
  excluded:=case when name='vs_circle_notification_inbox' then '''app_update'',''join_request'',''join_approved'''
   when name='vs_circle_notification_inbox_v4' then '''app_update''' else '''app_update'',''join_approved''' end;
  execute format($fn$create or replace function public.%I() returns jsonb language plpgsql stable security definer set search_path='' as $body$
   declare who uuid:=viewstate_circle.actor();
   begin return jsonb_build_object(
    'unread',(select count(*) from viewstate_circle.notification_inbox n where n.recipient=who and n.kind not in (%s) and n.read_at is null and viewstate_circle.safety_notice_allowed(n)),
    'entries',coalesce((select jsonb_agg(to_jsonb(item) order by (item.read_at is not null),item.created_at desc,item.id) from
    (select n.id,n.kind,n.created_at,n.read_at,viewstate_circle.notice_member(n.id) as member_name from viewstate_circle.notification_inbox n
     where n.recipient=who and n.kind not in (%s) and viewstate_circle.safety_notice_allowed(n)
     order by (n.read_at is not null),n.created_at desc,n.id limit 100) item),'[]'::jsonb)); end $body$;$fn$,name,excluded,excluded);
 end loop;
 definition:=pg_get_functiondef('public.vs_circle_notification_claim()'::regprocedure);
 patched:=replace(definition,'where n.deliver and','where viewstate_circle.safety_notice_allowed(n) and n.deliver and');
 patched:=replace(patched,'where n.created_at>','where (d.status=''ticket'' or viewstate_circle.safety_notice_allowed(n)) and n.created_at>');
 if patched=definition then raise exception 'SAFETY_DELIVERY_PATCH_FAILED'; end if; execute patched;
 definition:=pg_get_functiondef('public.vs_circle_notification_open(uuid)'::regprocedure);
 patched:=replace(definition,'where id=p_id and recipient=who and kind<>''app_update''','where id=p_id and recipient=who and viewstate_circle.safety_notice_allowed(notification_inbox) and kind<>''app_update''');
 if patched=definition then raise exception 'SAFETY_NOTICE_OPEN_PATCH_FAILED'; end if; execute patched;
end $$;

revoke all on function public.vs_circle_leave(uuid),public.vs_circle_block(uuid,uuid),public.vs_circle_unblock(uuid),public.vs_circle_blocks(),public.vs_circle_report(uuid,uuid,text,text,uuid),public.vs_circle_my_reports() from public,anon;
grant execute on function public.vs_circle_leave(uuid),public.vs_circle_block(uuid,uuid),public.vs_circle_unblock(uuid),public.vs_circle_blocks(),public.vs_circle_report(uuid,uuid,text,text,uuid),public.vs_circle_my_reports() to authenticated;
