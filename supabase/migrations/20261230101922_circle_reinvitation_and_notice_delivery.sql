-- Explicit re-invitations preserve fresh identity review; new notice kinds use inbox v4.
alter table viewstate_circle.notification_inbox drop constraint notification_inbox_kind_check;
alter table viewstate_circle.notification_inbox add constraint notification_inbox_kind_check
check(kind in ('invite','listing','match','cooperation','test','app_update','join_request','join_approved'));

create or replace function public.vs_circle_invite_phone(p_circle uuid,p_phone text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare who uuid:=viewstate_circle.require_member(p_circle); recipient uuid; tries integer;
 candidates uuid[]; needs_review boolean:=false;
begin
 perform 1 from viewstate_circle.circles where id=p_circle and viewstate_circle.can_manage_as(p_circle,who) for update;
 if not found then raise exception 'CIRCLE_OWNER_REQUIRED' using errcode='42501'; end if;
 insert into viewstate_circle.invite_phone_limits as lim(user_id,window_start,attempts) values(who,now(),1)
 on conflict(user_id) do update set window_start=case when lim.window_start<now()-interval '1 day' then now() else lim.window_start end,
 attempts=case when lim.window_start<now()-interval '1 day' then 1 else least(lim.attempts+1,11) end
 returning lim.attempts into tries;
 if tries>10 then return jsonb_build_object('status','rate_limited'); end if;
 if p_phone is null or p_phone !~ '^\+[1-9][0-9]{6,14}$' then return jsonb_build_object('status','accepted'); end if;
 -- ambiguous profile hints are dropped without disclosing account existence.
 select array_agg(p.user_id) into candidates from (
  select user_id from public.user_profiles
  where viewstate_circle.profile_phone_key(phone)=p_phone limit 2
 ) p;
 if cardinality(candidates)=1 then
  if candidates[1]<>who and exists(select 1 from viewstate_circle.google_identity(candidates[1])) then
   recipient:=candidates[1]; needs_review:=true;
  end if;
 elsif cardinality(candidates)>1 then
  return jsonb_build_object('status','accepted');
 end if;
 if recipient is null then
  select array_agg(u.id) into candidates from (
   select id from auth.users where phone_confirmed_at is not null
    and '+'||regexp_replace(phone,'[^0-9]','','g')=p_phone and is_anonymous is not true and id<>who limit 2
  ) u;
  if cardinality(candidates)=1 then
   recipient:=candidates[1];
   needs_review:=exists(select 1 from viewstate_circle.google_identity(recipient));
  end if;
 end if;
 if recipient is not null then
  insert into viewstate_circle.members(circle_id,user_id,state,private_phone_invite,join_review_required)
   values(p_circle,recipient,'invited',true,needs_review) on conflict(circle_id,user_id) do update set state='invited',
    private_phone_invite=true,join_review_required=excluded.join_review_required,
    generation=viewstate_circle.members.generation+1,is_manager=false,starred=false
    where viewstate_circle.members.state='revoked';
 end if;
 return jsonb_build_object('status','accepted');
end $$;


create or replace function public.vs_circle_invite_preview(p_token text) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare who uuid:=viewstate_circle.actor(); result jsonb;
begin
 if p_token is null or p_token !~ '^[a-f0-9]{64}$' then return null; end if;
 select jsonb_build_object('circleId',c.id,'circleName',c.name,'inviterName',coalesce(nullif(p.display_name,''),'زميل في ViewState'),'expiresAt',l.expires_at,'alreadyMember',viewstate_circle.is_member(c.id))
 into result from viewstate_circle.invite_links l
 join viewstate_circle.circles c on c.id=l.circle_id and viewstate_circle.can_manage_as(c.id,l.inviter)
 left join public.user_profiles p on p.user_id=l.inviter
 where l.token_hash=encode(sha256(convert_to(p_token,'UTF8')),'hex') and l.expires_at>now()
   and not exists(select 1 from viewstate_circle.members m where m.circle_id=c.id and m.user_id=who and m.state='revoked')
   and (l.used_at is null or l.used_by=who) and viewstate_circle.publisher_active(c.id,l.inviter);
 return result;
end $$;


create or replace function public.vs_circle_request_join(p_circle uuid) returns void
language plpgsql security definer set search_path='' as $$
declare who uuid:=viewstate_circle.actor(); m viewstate_circle.members; identity record;
 review viewstate_circle.join_reviews; circle_owner uuid;
begin
 select owner_id into circle_owner from viewstate_circle.circles where id=p_circle for update;
 select * into m from viewstate_circle.members where circle_id=p_circle and user_id=who;
 if m.state is distinct from 'invited' or not m.join_review_required
   or not viewstate_circle.publisher_active(p_circle,circle_owner) then
  raise exception 'CIRCLE_INVITATION_REQUIRED' using errcode='42501';
 end if;
 select * into identity from viewstate_circle.google_identity(who);
 if not found then raise exception 'CIRCLE_GOOGLE_IDENTITY_REQUIRED' using errcode='42501'; end if;
 select * into review from viewstate_circle.join_reviews where circle_id=p_circle and user_id=who and generation=m.generation;
 if found then
  if review.state='pending' and review.identity_id=identity.identity_id and review.google_email=identity.google_email then return; end if;
  raise exception 'CIRCLE_JOIN_REVIEW_STALE' using errcode='22023';
 end if;
 insert into viewstate_circle.join_reviews(circle_id,user_id,generation,identity_id,google_email,display_name)
 values(p_circle,who,m.generation,identity.identity_id,identity.google_email,identity.display_name) returning * into review;
 insert into viewstate_circle.notification_inbox(recipient,circle_id,origin,kind,deliver)
 values(circle_owner,p_circle,review.id,'join_request',true);
end $$;


create or replace function public.vs_circle_review_join(p_circle uuid,p_review uuid,p_approve boolean) returns void
language plpgsql security definer set search_path='' as $$
declare who uuid:=viewstate_circle.actor(); r viewstate_circle.join_reviews; m viewstate_circle.members; identity record;
begin
 perform 1 from viewstate_circle.circles where id=p_circle and viewstate_circle.can_manage_as(p_circle,who) for update;
 if not found or not viewstate_circle.is_member(p_circle) then raise exception 'CIRCLE_OWNER_REQUIRED' using errcode='42501'; end if;
 select * into r from viewstate_circle.join_reviews where id=p_review and circle_id=p_circle for update;
 if not found or p_approve is null then raise exception 'CIRCLE_JOIN_REVIEW_STALE' using errcode='22023'; end if;
 select * into m from viewstate_circle.members where circle_id=p_circle and user_id=r.user_id;
 select * into identity from viewstate_circle.google_identity(r.user_id);
 if p_approve and (not found or identity.identity_id is distinct from r.identity_id or identity.google_email is distinct from r.google_email) then
  raise exception 'CIRCLE_JOIN_REVIEW_STALE' using errcode='22023';
 end if;
 if r.state='approved' and p_approve and m.state='active' and m.generation=r.generation then return; end if;
 if r.state='declined' and not p_approve and m.state='revoked' and m.generation=r.generation+1 then return; end if;
 if r.state<>'pending' or m.state is distinct from 'invited' or m.generation is distinct from r.generation or not m.join_review_required then
  raise exception 'CIRCLE_JOIN_REVIEW_STALE' using errcode='22023';
 end if;
 update viewstate_circle.join_reviews set state=case when p_approve then 'approved' else 'declined' end where id=r.id;
 update viewstate_circle.members set state=case when p_approve then 'active' else 'revoked' end,
  generation=generation+case when p_approve then 0 else 1 end where circle_id=p_circle and user_id=r.user_id;
 update viewstate_circle.notification_inbox set read_at=coalesce(read_at,now()) where kind='join_request' and origin=r.id;
 if p_approve then
  insert into viewstate_circle.notification_inbox(recipient,circle_id,origin,kind,deliver)
  values(r.user_id,p_circle,r.id,'join_approved',true) on conflict(recipient,kind,origin) do nothing;
  perform viewstate_circle.bump(p_circle);
 end if;
end $$;


create or replace function public.vs_circle_register_push_device(p_token text,p_secret text) returns void
language plpgsql security definer set search_path='' as $$
declare who uuid := viewstate_circle.actor();
begin
  perform 1 from viewstate_circle.push_capabilities
    where token=p_token and revoke_hash=sha256(convert_to(p_secret,'UTF8')) and user_id=who and not revoked
    for update;
  if not found then raise exception 'CIRCLE_PUSH_CAPABILITY_REVOKED' using errcode='42501'; end if;
  insert into viewstate_circle.push_devices(token,user_id,revoke_hash)
    values(p_token,who,sha256(convert_to(p_secret,'UTF8')))
  on conflict(token) do update set user_id=excluded.user_id,revoke_hash=excluded.revoke_hash,updated_at=case when push_devices.user_id=excluded.user_id then push_devices.updated_at else now() end;
end $$;


create or replace function public.vs_circle_notification_claim()
returns table(id uuid,token text,attempt integer,kind text,ticket text)
language plpgsql security definer set search_path='' as $$
begin
  insert into viewstate_circle.notification_delivery(notice_id,token)
  select n.id,d.token from viewstate_circle.notification_inbox n
  join viewstate_circle.push_devices d on d.user_id=n.recipient
  where n.deliver and n.read_at is null and n.created_at>now()-interval '1 day'
    and d.updated_at<=n.created_at
  order by n.id,d.token
  on conflict do nothing;
  return query with picked as (
    select d.id,n.kind from viewstate_circle.notification_delivery d
    join viewstate_circle.notification_inbox n on n.id=d.notice_id
    join viewstate_circle.push_devices device on device.token=d.token and device.user_id=n.recipient
    where n.created_at>now()-interval '1 day' and d.due_at<=now()
      and (d.status='ticket' or (d.status='queued' and d.attempts<5 and (n.read_at is null or n.kind='app_update') and (
        n.kind='test'
        or n.kind='join_request' and exists (
          select 1 from viewstate_circle.join_reviews r
          join viewstate_circle.members m on m.circle_id=r.circle_id and m.user_id=r.user_id and m.generation=r.generation
          where r.id=n.origin and r.circle_id=n.circle_id and r.state='pending' and m.state='invited'
            and viewstate_circle.can_manage_as(n.circle_id,n.recipient))
        or n.kind='join_approved' and exists (
          select 1 from viewstate_circle.join_reviews r
          join viewstate_circle.members m on m.circle_id=r.circle_id and m.user_id=r.user_id and m.generation=r.generation
          where r.id=n.origin and r.circle_id=n.circle_id and r.user_id=n.recipient and r.state='approved' and m.state='active')
        or n.kind='app_update' and exists (
          select 1 from viewstate_circle.update_announcements a
          where a.id=n.origin and device.update_channel=a.channel and device.update_runtime=a.runtime
        )
        or n.kind='invite' and exists (
          select 1 from viewstate_circle.activity_outbox a
          join viewstate_circle.members m on m.circle_id=a.circle_id and m.user_id=a.user_id and m.generation=a.member_generation
          where a.id=n.origin and a.accepted_at is null and m.state='invited'
        )
        or n.kind='match' and exists (
          select 1 from viewstate_circle.current_matches m
          join viewstate_circle.push_outbox o on o.match_id=m.id and o.user_id=n.recipient
          where m.id=n.origin and n.recipient in (m.requester,m.publisher) and o.accepted_at is null
        )
        or n.kind='listing' and exists (
          select 1 from viewstate_circle.activity_outbox a
          join viewstate_circle.properties p on p.id=a.listing_id and p.circle_id=a.circle_id
          join viewstate_circle.members m on m.circle_id=a.circle_id and m.user_id=a.user_id and m.generation=a.member_generation
          where a.id=n.origin and a.accepted_at is null and m.state='active'
            and p.state='published' and not p.source_deleted
            and coalesce(p.facts->>'marketingStatus','active')='active'
            and coalesce(p.facts->>'rentalAvailability','available')='available'
            and viewstate_circle.publisher_active(p.circle_id,p.publisher_id)
        )
        or n.kind='cooperation' and exists (
          select 1 from viewstate_circle.cooperation_outbox o
          join viewstate_circle.cooperations c on c.id=o.cooperation_id
          where o.id=n.origin and o.accepted_at is null
            and viewstate_circle.publisher_active(c.circle_id,c.requester_id)
            and viewstate_circle.publisher_active(c.circle_id,c.publisher_id)
            and (o.event not in ('requested','confirmation_requested')
              or viewstate_circle.cooperation_available(c) and (
                o.event='requested' and c.status='pending'
                or o.event='confirmation_requested' and c.status='accepted'))
        )
      )))
    order by d.due_at,d.id limit 20 for update of d skip locked
  )
  update viewstate_circle.notification_delivery d
  set attempts=d.attempts+1,due_at=now()+interval '2 minutes'
  from picked p where d.id=p.id
  returning d.id,d.token,d.attempts,p.kind,d.ticket;
end $$;


create or replace function public.vs_circle_notification_open(p_id uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare who uuid := viewstate_circle.actor();
  n viewstate_circle.notification_inbox; target uuid; route_kind text;
begin
  update viewstate_circle.notification_inbox set read_at=coalesce(read_at,now())
  where id=p_id and recipient=who and kind<>'app_update'
  returning * into n;
  if not found then return null; end if;
  if n.kind='test' then return jsonb_build_object('kind','test'); end if;

  if n.kind='invite' and exists (
    select 1 from viewstate_circle.members m
    where m.circle_id=n.circle_id and m.user_id=who and m.state='invited'
  ) then
    return jsonb_build_object('kind','invite','circleId',n.circle_id);
  end if;
  if not viewstate_circle.is_member(n.circle_id) then return null; end if;

  if n.kind='join_request' then
    if viewstate_circle.can_manage_as(n.circle_id,who) then
      return jsonb_build_object('kind','circle','circleId',n.circle_id);
    end if;
    return null;
  end if;
  if n.kind in ('invite','join_approved') then
    return jsonb_build_object('kind','circle','circleId',n.circle_id);
  elsif n.kind='listing' then
    select p.id into target from viewstate_circle.activity_outbox a
    join viewstate_circle.properties p on p.id=a.listing_id and p.circle_id=n.circle_id
    where a.id=n.origin and a.user_id=who and p.state='published' and not p.source_deleted
      and viewstate_circle.publisher_active(n.circle_id,p.publisher_id);
    route_kind:='listing';
  elsif n.kind='match' then
    select case when m.publisher=who then m.id else m.property_id end,
      case when m.publisher=who then 'requirement' else 'listing' end
    into target,route_kind from viewstate_circle.current_matches m
    where m.id=n.origin and m.circle_id=n.circle_id and who in (m.publisher,m.requester);
  elsif n.kind='cooperation' then
    select c.id into target from viewstate_circle.cooperation_outbox o
    join viewstate_circle.cooperations c on c.id=o.cooperation_id and c.circle_id=n.circle_id
    where o.id=n.origin and o.user_id=who and who in (c.publisher_id,c.requester_id);
    route_kind:='cooperation';
  end if;
  if target is null then return null; end if;
  return jsonb_build_object('kind',route_kind,'circleId',n.circle_id,'targetId',target)
    || case when n.kind='match' then jsonb_build_object('matchId',n.origin) else '{}'::jsonb end;
end $$;


create or replace function public.vs_circle_notification_inbox() returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare who uuid := viewstate_circle.actor();
begin
  return jsonb_build_object(
    'unread',(select count(*) from viewstate_circle.notification_inbox where recipient=who and kind not in ('app_update','join_request','join_approved') and read_at is null),
    'entries',coalesce((
      select jsonb_agg(to_jsonb(item) order by (item.read_at is not null),item.created_at desc,item.id)
      from (
        select id,kind,created_at,read_at from viewstate_circle.notification_inbox
        where recipient=who and kind not in ('app_update','join_request','join_approved') order by (read_at is not null),created_at desc,id limit 100
      ) item
    ),'[]'::jsonb)
  );
end $$;


create or replace function public.vs_circle_notification_inbox_v2() returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare who uuid := viewstate_circle.actor();
begin
  return jsonb_build_object(
    'unread',(select count(*) from viewstate_circle.notification_inbox where recipient=who and kind not in ('app_update','join_approved') and read_at is null),
    'entries',coalesce((
      select jsonb_agg(to_jsonb(item) order by (item.read_at is not null),item.created_at desc,item.id)
      from (
        select id,kind,created_at,read_at from viewstate_circle.notification_inbox
        where recipient=who and kind not in ('app_update','join_approved') order by (read_at is not null),created_at desc,id limit 100
      ) item
    ),'[]'::jsonb)
  );
end $$;


create function public.vs_circle_notification_inbox_v4() returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare who uuid:=viewstate_circle.actor();
begin
 return jsonb_build_object(
 'unread',(select count(*) from viewstate_circle.notification_inbox where recipient=who and kind<>'app_update' and read_at is null),
 'entries',coalesce((select jsonb_agg(to_jsonb(item) order by (item.read_at is not null),item.created_at desc,item.id)
 from (select id,kind,created_at,read_at,viewstate_circle.notice_member(id) as member_name
 from viewstate_circle.notification_inbox where recipient=who and kind<>'app_update'
 order by (read_at is not null),created_at desc,id limit 100) item),'[]'::jsonb));
end $$;
revoke all on function public.vs_circle_notification_inbox_v4() from public,anon;
grant execute on function public.vs_circle_notification_inbox_v4() to authenticated;

create function public.vs_circle_invite_quota(p_circle uuid) returns integer
language plpgsql stable security definer set search_path='' as $$
declare who uuid:=viewstate_circle.require_member(p_circle); used integer;
begin
 if not viewstate_circle.can_manage_as(p_circle,who) then raise exception 'CIRCLE_OWNER_REQUIRED' using errcode='42501'; end if;
 select attempts into used from viewstate_circle.invite_phone_limits where user_id=who and window_start>=now()-interval '1 day';
 return greatest(0,10-coalesce(used,0));
end $$;
revoke all on function public.vs_circle_invite_quota(uuid) from public,anon;
grant execute on function public.vs_circle_invite_quota(uuid) to authenticated;
