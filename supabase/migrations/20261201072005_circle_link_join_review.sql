create or replace function public.vs_circle_invite_accept(p_token text) returns uuid
language plpgsql security definer set search_path='' as $$
declare who uuid:=viewstate_circle.actor(); link viewstate_circle.invite_links; member_state text;
begin
 if p_token is null or p_token !~ '^[a-f0-9]{64}$' then raise exception 'CIRCLE_INVITE_UNAVAILABLE' using errcode='22023'; end if;
 select * into link from viewstate_circle.invite_links where token_hash=encode(sha256(convert_to(p_token,'UTF8')),'hex');
 if not found then raise exception 'CIRCLE_INVITE_UNAVAILABLE' using errcode='22023'; end if;
 perform 1 from viewstate_circle.circles where id=link.circle_id and owner_id=link.inviter for update;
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

