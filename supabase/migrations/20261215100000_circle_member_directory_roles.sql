-- Circle-scoped membership roles; no changes to local People or request records.
alter table viewstate_circle.members add column is_manager boolean not null default false;
alter table viewstate_circle.members add column starred boolean not null default false;

create function viewstate_circle.can_manage_as(p_circle uuid,p_user uuid) returns boolean
language sql stable security definer set search_path='' as $$
 select exists(select 1 from viewstate_circle.members m join viewstate_circle.circles c on c.id=m.circle_id
 where m.circle_id=p_circle and m.user_id=p_user and m.state='active' and (c.owner_id=p_user or m.is_manager))
$$;
revoke all on function viewstate_circle.can_manage_as(uuid,uuid) from public,anon,authenticated;

create function public.vs_circle_directory(p_circle uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare who uuid:=viewstate_circle.require_member(p_circle); circle_owner uuid;
begin
 select owner_id into circle_owner from viewstate_circle.circles where id=p_circle;
 return jsonb_build_object('can_manage',viewstate_circle.can_manage_as(p_circle,who),'members',coalesce((
 select jsonb_agg(jsonb_build_object('user_id',m.user_id,'display_name',coalesce(p.display_name,''),
 'phone',case when m.state='active' then coalesce(p.phone,'') else '' end,'state',m.state,
 'is_owner',m.user_id=circle_owner,'is_manager',m.is_manager and m.state='active','starred',m.starred)
 order by (m.user_id=circle_owner) desc,m.starred desc,p.display_name nulls last,m.user_id)
 from viewstate_circle.members m left join public.user_profiles p on p.user_id=m.user_id
 where m.circle_id=p_circle and (m.state='active' or (viewstate_circle.can_manage_as(p_circle,who) and m.state='invited' and not m.private_phone_invite))
 ),'[]'::jsonb));
end $$;
revoke all on function public.vs_circle_directory(uuid) from public,anon;
grant execute on function public.vs_circle_directory(uuid) to authenticated;

create function public.vs_circle_member_settings(p_circle uuid,p_user uuid,p_action text) returns void
language plpgsql security definer set search_path='' as $$
declare who uuid:=viewstate_circle.actor(); circle_owner uuid;
begin
 select owner_id into circle_owner from viewstate_circle.circles where id=p_circle for update;
 if circle_owner is distinct from who or not viewstate_circle.is_member(p_circle) then raise exception 'CIRCLE_OWNER_REQUIRED' using errcode='42501'; end if;
 if p_action not in ('star','unstar','promote','demote') or p_action is null then raise exception 'CIRCLE_ACTION_INVALID' using errcode='22023'; end if;
 if p_action in ('promote','demote') and p_user=circle_owner then raise exception 'CIRCLE_OWNER_MEMBERSHIP_FIXED' using errcode='22023'; end if;
 update viewstate_circle.members set
 starred=case when p_action='star' then true when p_action='unstar' then false else starred end,
 is_manager=case when p_action='promote' then true when p_action='demote' then false else is_manager end
 where circle_id=p_circle and user_id=p_user and state='active';
 if not found then raise exception 'CIRCLE_MEMBER_STALE' using errcode='22023'; end if;
end $$;
revoke all on function public.vs_circle_member_settings(uuid,uuid,text) from public,anon;
grant execute on function public.vs_circle_member_settings(uuid,uuid,text) to authenticated;

create or replace function public.vs_circle_invite_link(p_circle uuid,p_token text) returns void
language plpgsql security definer set search_path='' as $$
declare who uuid:=viewstate_circle.require_member(p_circle); existing viewstate_circle.invite_links;
begin
 perform 1 from viewstate_circle.circles where id=p_circle and viewstate_circle.can_manage_as(p_circle,who) for update;
 if not found then raise exception 'CIRCLE_OWNER_REQUIRED' using errcode='42501'; end if;
 if p_token is null or p_token !~ '^[a-f0-9]{64}$' then raise exception 'CIRCLE_INVITE_INVALID' using errcode='22023'; end if;
 select * into existing from viewstate_circle.invite_links where token_hash=encode(sha256(convert_to(p_token,'UTF8')),'hex');
 if found then
   if existing.inviter=who and existing.circle_id=p_circle and existing.expires_at>now() and existing.used_at is null then return; end if;
   raise exception 'CIRCLE_INVITE_INVALID' using errcode='22023';
 end if;
 if (select count(*) from viewstate_circle.invite_links where circle_id=p_circle and created_at>now()-interval '1 day')>=100 then
   raise exception 'CIRCLE_INVITE_LIMIT' using errcode='22023';
 end if;
 insert into viewstate_circle.invite_links(token_hash,circle_id,inviter)
 values(encode(sha256(convert_to(p_token,'UTF8')),'hex'),p_circle,who);
end $$;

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
   values(p_circle,recipient,'invited',true,needs_review) on conflict(circle_id,user_id) do nothing;
 end if;
 return jsonb_build_object('status','accepted');
end $$;

create or replace function public.vs_circle_invite_batch(p_circle uuid,p_operation uuid,p_phones text[]) returns jsonb
language plpgsql security definer set search_path='' as $$
declare who uuid:=viewstate_circle.require_member(p_circle); canonical text[]; saved viewstate_circle.invite_batches;
 item text; outcome jsonb; results jsonb:='[]'::jsonb;
begin
 perform pg_advisory_xact_lock(hashtextextended(who::text,42));
 perform 1 from viewstate_circle.circles where id=p_circle and viewstate_circle.can_manage_as(p_circle,who) for update;
 if not found then raise exception 'CIRCLE_OWNER_REQUIRED' using errcode='42501'; end if;
 if p_operation is null or p_phones is null or cardinality(p_phones) not between 1 and 50
   or array_ndims(p_phones)<>1
   or exists(select 1 from unnest(p_phones) p where p is null or p !~ '^\+[1-9][0-9]{6,14}$') then
  raise exception 'CIRCLE_INVITE_BATCH_INVALID' using errcode='22023';
 end if;
 select array_agg(distinct p order by p) into canonical from unnest(p_phones) p;
 select * into saved from viewstate_circle.invite_batches where user_id=who and operation_id=p_operation;
 if found then
  if saved.circle_id is distinct from p_circle or saved.phones is distinct from canonical then
   raise exception 'CIRCLE_INVITE_BATCH_CHANGED' using errcode='22023';
  end if;
  return saved.result;
 end if;
 if (select count(*) from viewstate_circle.invite_batches where user_id=who and created_at>now()-interval '1 day')>=200 then
  raise exception 'CIRCLE_INVITE_BATCH_LIMIT' using errcode='22023';
 end if;
 foreach item in array canonical loop
  outcome:=public.vs_circle_invite_phone(p_circle,item);
  results:=results||jsonb_build_array(jsonb_build_object('phone',item,'status',outcome->>'status'));
 end loop;
 outcome:=jsonb_build_object('results',results);
 insert into viewstate_circle.invite_batches(user_id,operation_id,circle_id,phones,result)
 values(who,p_operation,p_circle,canonical,outcome);
 return outcome;
end $$;

create or replace function public.vs_circle_join_reviews(p_circle uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare who uuid:=viewstate_circle.actor();
begin
 if not exists(select 1 from viewstate_circle.circles where id=p_circle and viewstate_circle.can_manage_as(p_circle,who))
  or not viewstate_circle.is_member(p_circle) then raise exception 'CIRCLE_OWNER_REQUIRED' using errcode='42501'; end if;
 return coalesce((select jsonb_agg(jsonb_build_object('id',r.id,'user_id',r.user_id,'display_name',r.display_name,
  'google_email',r.google_email,'requested_at',r.requested_at) order by r.requested_at,r.id)
 from viewstate_circle.join_reviews r join viewstate_circle.members m on m.circle_id=r.circle_id and m.user_id=r.user_id
 where r.circle_id=p_circle and r.state='pending' and m.state='invited' and m.generation=r.generation),'[]'::jsonb);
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
 if p_approve then perform viewstate_circle.bump(p_circle); end if;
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
   and (l.used_at is null or l.used_by=who) and viewstate_circle.publisher_active(c.id,l.inviter);
 return result;
end $$;

create or replace function public.vs_circle_invite_accept(p_token text) returns uuid
language plpgsql security definer set search_path='' as $$
declare who uuid:=viewstate_circle.actor(); link viewstate_circle.invite_links; member_state text;
begin
 if p_token is null or p_token !~ '^[a-f0-9]{64}$' then raise exception 'CIRCLE_INVITE_UNAVAILABLE' using errcode='22023'; end if;
 select * into link from viewstate_circle.invite_links where token_hash=encode(sha256(convert_to(p_token,'UTF8')),'hex');
 if not found then raise exception 'CIRCLE_INVITE_UNAVAILABLE' using errcode='22023'; end if;
 perform 1 from viewstate_circle.circles where id=link.circle_id and viewstate_circle.can_manage_as(link.circle_id,link.inviter) for update;
 if not found or not viewstate_circle.publisher_active(link.circle_id,link.inviter) then raise exception 'CIRCLE_INVITE_UNAVAILABLE' using errcode='42501'; end if;
 select * into link from viewstate_circle.invite_links where token_hash=link.token_hash for update;
 if link.used_by=who then
  if viewstate_circle.is_member(link.circle_id) then return link.circle_id; end if;
  perform public.vs_circle_request_join(link.circle_id);
  return link.circle_id;
 end if;
 if link.expires_at<=now() or link.used_at is not null or link.inviter=who then raise exception 'CIRCLE_INVITE_UNAVAILABLE' using errcode='22023'; end if;
 select state into member_state from viewstate_circle.members where circle_id=link.circle_id and user_id=who;
 if member_state='revoked' then raise exception 'CIRCLE_INVITE_UNAVAILABLE' using errcode='42501'; end if;
 if member_state is distinct from 'active' then
  insert into viewstate_circle.members(circle_id,user_id,state,join_review_required)
   values(link.circle_id,who,'invited',true) on conflict(circle_id,user_id)
   do update set join_review_required=true;
  perform public.vs_circle_request_join(link.circle_id);
 end if;
 update viewstate_circle.invite_links set used_by=who,used_at=now() where token_hash=link.token_hash;
 return link.circle_id;
end $$;

create or replace function public.vs_circle_member(p_circle uuid,p_user uuid,p_action text) returns void language plpgsql security definer set search_path='' as $$
declare who uuid:=viewstate_circle.actor(); circle_owner uuid;
begin
 select owner_id into circle_owner from viewstate_circle.circles where id=p_circle for update;
 if circle_owner is distinct from who or not viewstate_circle.is_member(p_circle) then raise exception 'CIRCLE_OWNER_REQUIRED' using errcode='42501'; end if;
 if p_user=who then raise exception 'CIRCLE_OWNER_MEMBERSHIP_FIXED' using errcode='22023'; end if;
 if p_action='invite' then
  insert into viewstate_circle.members(circle_id,user_id,state) values(p_circle,p_user,'invited')
  on conflict(circle_id,user_id) do update set state='invited',generation=viewstate_circle.members.generation+1 where viewstate_circle.members.state='revoked';
 elsif p_action='revoke' then
  update viewstate_circle.members set state='revoked',generation=generation+1,is_manager=false,starred=false where circle_id=p_circle and user_id=p_user and state<>'revoked';
  if found then
   update viewstate_circle.properties set state='withdrawn',revision=revision+1,updated_at=now() where circle_id=p_circle and publisher_id=p_user and state='published';
   perform viewstate_circle.bump(p_circle);
  end if;
 else raise exception 'CIRCLE_ACTION_INVALID' using errcode='22023'; end if;
end $$;
