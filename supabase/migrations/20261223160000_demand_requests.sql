-- ViewState Demand: customers send a property request without an account, and
-- approved ViewState operators receive it, match it and reply.
-- Customers reach only the four vs_demand_* functions granted to anon below.
-- Every read is bound to the random secret created on the customer's device.
create schema viewstate_demand;
revoke all on schema viewstate_demand from public,anon,authenticated;

create table viewstate_demand.operators (
  user_id uuid primary key references auth.users(id) on delete cascade,
  added_at timestamptz not null default now()
);

create table viewstate_demand.requests (
  id uuid primary key,
  secret_hash text not null check (secret_hash ~ '^[a-f0-9]{64}$'),
  customer_name text not null check (char_length(customer_name) between 2 and 80),
  phone text not null check (phone ~ '^\+[1-9][0-9]{7,14}$'),
  facts jsonb not null check (jsonb_typeof(facts)='object'),
  note text not null default '' check (char_length(note)<=500),
  state text not null default 'new'
    check (state in ('new','reviewing','offered','interested','closed','cancelled')),
  claimed_by uuid references auth.users(id) on delete set null,
  claimed_at timestamptz,
  source_hash text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index demand_requests_inbox on viewstate_demand.requests(created_at desc);
create index demand_requests_phone on viewstate_demand.requests(phone,created_at);
create index demand_requests_source on viewstate_demand.requests(source_hash,created_at);

create table viewstate_demand.replies (
  id uuid primary key,
  request_id uuid not null references viewstate_demand.requests(id) on delete cascade,
  author uuid references auth.users(id) on delete set null,
  message text not null check (char_length(message) between 1 and 1000),
  offer jsonb,
  response text check (response in ('interested','declined')),
  responded_at timestamptz,
  created_at timestamptz not null default now()
);
create index demand_replies_request on viewstate_demand.replies(request_id,created_at);

alter table viewstate_demand.operators enable row level security;
alter table viewstate_demand.requests enable row level security;
alter table viewstate_demand.replies enable row level security;
revoke all on all tables in schema viewstate_demand from public,anon,authenticated;

create function viewstate_demand.hash(value text) returns text
language sql immutable set search_path='' as $$
  select encode(sha256(convert_to(value,'UTF8')),'hex')
$$;

create function viewstate_demand.require_operator() returns uuid
language plpgsql stable security definer set search_path='' as $$
declare who uuid:=auth.uid();
begin
  if who is null or coalesce((auth.jwt()->>'is_anonymous')::boolean,false)
    or not exists(select 1 from viewstate_demand.operators where user_id=who) then
    raise exception 'DEMAND_OPERATOR_REQUIRED' using errcode='42501';
  end if;
  return who;
end $$;

-- An unknown id and a wrong secret are deliberately indistinguishable.
create function viewstate_demand.require_customer(p_id uuid,p_secret text)
returns viewstate_demand.requests
language plpgsql volatile security definer set search_path='' as $$
declare r viewstate_demand.requests;
begin
  select * into r from viewstate_demand.requests
  where id=p_id and secret_hash=viewstate_demand.hash(coalesce(p_secret,'')) for update;
  if r.id is null then raise exception 'DEMAND_NOT_FOUND' using errcode='P0002'; end if;
  return r;
end $$;

-- Only public property facts may leave ViewState. Owner, exact address,
-- private notes and source contacts have no key here and are rejected.
create function viewstate_demand.valid_offer(o jsonb) returns boolean
language plpgsql immutable set search_path='' as $$
declare k text; v jsonb;
begin
  if jsonb_typeof(o) is distinct from 'object' or pg_column_size(o)>4096
    or not o ?& array['propertyType','transaction','areaId','priceAmount'] then return false; end if;
  for k,v in select * from jsonb_each(o) loop
    if k in ('priceAmount','bedrooms','bathrooms','areaSquareMeters','floorNumber') then
      if jsonb_typeof(v)<>'number' or (v#>>'{}')::numeric < (case when k='floorNumber' then -1 else 0 end) then return false; end if;
    elsif k in ('propertyType','areaId') then
      if jsonb_typeof(v)<>'string' or (v#>>'{}') !~ '^[a-z0-9_-]{1,80}$' then return false; end if;
    elsif k='transaction' then
      if jsonb_typeof(v)<>'string' or (v#>>'{}') not in ('rent','sale') then return false; end if;
    elsif k='rentalPeriodId' then
      if jsonb_typeof(v)<>'string' or (v#>>'{}') not in ('daily','monthly','yearly') then return false; end if;
    elsif k='furnishing' then
      if jsonb_typeof(v)<>'string' or (v#>>'{}') not in ('unfurnished','semi_furnished','furnished') then return false; end if;
    else return false;
    end if;
  end loop;
  return true;
exception when others then return false;
end $$;

create function viewstate_demand.customer_view(r viewstate_demand.requests) returns jsonb
language sql stable security definer set search_path='' as $$
  select jsonb_build_object('id',r.id,'state',r.state,'created_at',r.created_at,'updated_at',r.updated_at,
    'replies',coalesce((select jsonb_agg(jsonb_build_object('id',p.id,'message',p.message,'offer',p.offer,
      'response',p.response,'created_at',p.created_at) order by p.created_at desc,p.id)
      from viewstate_demand.replies p where p.request_id=r.id),'[]'::jsonb))
$$;

-- Customer API -------------------------------------------------------------

create function public.vs_demand_submit(p_id uuid,p_secret text,p_name text,p_phone text,p_facts jsonb,p_note text default '')
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  r viewstate_demand.requests;
  headers jsonb:=coalesce(nullif(current_setting('request.headers',true),'')::jsonb,'{}'::jsonb);
  origin text:=coalesce(headers->>'cf-connecting-ip',split_part(headers->>'x-forwarded-for',',',1));
  origin_hash text:=case when coalesce(origin,'')<>'' then viewstate_demand.hash('demand:'||origin) end;
begin
  if p_id is null or p_id::text !~ '^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
    or coalesce(p_secret,'') !~ '^[a-f0-9]{64}$'
    or char_length(btrim(coalesce(p_name,''))) not between 2 and 80
    or coalesce(p_phone,'') !~ '^\+[1-9][0-9]{7,14}$'
    or char_length(coalesce(p_note,''))>500
    or p_facts is null or p_facts ?| array['id','seekerId']
    or not coalesce(viewstate_circle.valid_request_facts(p_facts),false) then
    raise exception 'DEMAND_INVALID' using errcode='22023';
  end if;
  -- A lost connection may hide a successful send. The same id is one request;
  -- a corrected resend updates it until the team starts working on it.
  perform pg_advisory_xact_lock(hashtextextended('demand:'||p_phone,0));
  select * into r from viewstate_demand.requests where id=p_id for update;
  if r.id is not null then
    if r.secret_hash<>viewstate_demand.hash(p_secret) then raise exception 'DEMAND_INVALID' using errcode='22023'; end if;
    if r.state='new' and (r.facts,r.note,r.customer_name,r.phone) is distinct from (p_facts,btrim(coalesce(p_note,'')),btrim(p_name),p_phone) then
      update viewstate_demand.requests set facts=p_facts,note=btrim(coalesce(p_note,'')),customer_name=btrim(p_name),phone=p_phone,updated_at=now()
      where id=p_id returning * into r;
    end if;
    return viewstate_demand.customer_view(r);
  end if;
  if (select count(*) from viewstate_demand.requests where phone=p_phone and created_at>now()-interval '1 day')>=5
    or (origin_hash is not null and (select count(*) from viewstate_demand.requests where source_hash=origin_hash and created_at>now()-interval '1 hour')>=10)
    or (select count(*) from viewstate_demand.requests where created_at>now()-interval '1 day')>=2000 then
    raise exception 'DEMAND_LIMIT' using errcode='54000';
  end if;
  insert into viewstate_demand.requests(id,secret_hash,customer_name,phone,facts,note,source_hash)
  values(p_id,viewstate_demand.hash(p_secret),btrim(p_name),p_phone,p_facts,btrim(coalesce(p_note,'')),origin_hash)
  returning * into r;
  return viewstate_demand.customer_view(r);
end $$;

create function public.vs_demand_status(p_id uuid,p_secret text) returns jsonb
language sql volatile security definer set search_path='' as $$
  select viewstate_demand.customer_view(viewstate_demand.require_customer(p_id,p_secret))
$$;

create function public.vs_demand_respond(p_id uuid,p_secret text,p_reply uuid,p_response text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare r viewstate_demand.requests:=viewstate_demand.require_customer(p_id,p_secret);
begin
  if coalesce(p_response,'') not in ('interested','declined') then raise exception 'DEMAND_INVALID' using errcode='22023'; end if;
  if r.state in ('closed','cancelled') then raise exception 'DEMAND_FINISHED' using errcode='55000'; end if;
  update viewstate_demand.replies set response=p_response,responded_at=now()
  where id=p_reply and request_id=p_id and offer is not null;
  if not found then raise exception 'DEMAND_NOT_FOUND' using errcode='P0002'; end if;
  update viewstate_demand.requests set updated_at=now(),state=case
    when exists(select 1 from viewstate_demand.replies where request_id=p_id and response='interested') then 'interested'
    when exists(select 1 from viewstate_demand.replies where request_id=p_id and offer is not null and response is null) then 'offered'
    else 'reviewing' end
  where id=p_id returning * into r;
  return viewstate_demand.customer_view(r);
end $$;

create function public.vs_demand_cancel(p_id uuid,p_secret text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare r viewstate_demand.requests:=viewstate_demand.require_customer(p_id,p_secret);
begin
  if r.state<>'closed' then
    update viewstate_demand.requests set state='cancelled',updated_at=now() where id=p_id returning * into r;
  end if;
  return viewstate_demand.customer_view(r);
end $$;

-- Operator API -------------------------------------------------------------

create function public.vs_demand_access() returns jsonb
language sql stable security definer set search_path='' as $$
  select case when exists(select 1 from viewstate_demand.operators where user_id=auth.uid())
    then jsonb_build_object('operator',true,
      'waiting',(select count(*) from viewstate_demand.requests where state in ('new','interested')))
    else jsonb_build_object('operator',false,'waiting',0) end
$$;

create function viewstate_demand.operator_view(r viewstate_demand.requests,who uuid) returns jsonb
language sql stable security definer set search_path='' as $$
  select viewstate_demand.customer_view(r)||jsonb_build_object('customer_name',r.customer_name,'phone',r.phone,
    'facts',r.facts,'note',r.note,'claimed',r.claimed_by is not null,'mine',coalesce(r.claimed_by=who,false))
$$;

create function public.vs_demand_inbox() returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare who uuid:=viewstate_demand.require_operator();
begin
  return coalesce((select jsonb_agg(viewstate_demand.operator_view(r,who) order by r.created_at desc)
    from (select * from viewstate_demand.requests order by created_at desc limit 200) r),'[]'::jsonb);
end $$;

create function public.vs_demand_claim(p_id uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare who uuid:=viewstate_demand.require_operator(); r viewstate_demand.requests;
begin
  select * into r from viewstate_demand.requests where id=p_id for update;
  if r.id is null then raise exception 'DEMAND_NOT_FOUND' using errcode='P0002'; end if;
  if r.state in ('closed','cancelled') then raise exception 'DEMAND_FINISHED' using errcode='55000'; end if;
  if r.claimed_by is not null and r.claimed_by<>who then raise exception 'DEMAND_ALREADY_CLAIMED' using errcode='55000'; end if;
  if r.claimed_by is null then
    update viewstate_demand.requests set claimed_by=who,claimed_at=now(),updated_at=now(),
      state=case when state='new' then 'reviewing' else state end where id=p_id returning * into r;
  end if;
  return viewstate_demand.operator_view(r,who);
end $$;

create function public.vs_demand_reply(p_id uuid,p_reply uuid,p_message text,p_offer jsonb default null) returns jsonb
language plpgsql security definer set search_path='' as $$
declare who uuid:=viewstate_demand.require_operator(); r viewstate_demand.requests;
begin
  select * into r from viewstate_demand.requests where id=p_id for update;
  if r.id is null then raise exception 'DEMAND_NOT_FOUND' using errcode='P0002'; end if;
  if p_reply is null or char_length(btrim(coalesce(p_message,''))) not between 1 and 1000
    or (p_offer is not null and not viewstate_demand.valid_offer(p_offer)) then
    raise exception 'DEMAND_INVALID' using errcode='22023';
  end if;
  if exists(select 1 from viewstate_demand.replies where id=p_reply and request_id=p_id) then
    return viewstate_demand.operator_view(r,who);
  end if;
  if r.state in ('closed','cancelled') then raise exception 'DEMAND_FINISHED' using errcode='55000'; end if;
  if r.claimed_by is distinct from who then raise exception 'DEMAND_CLAIM_REQUIRED' using errcode='55000'; end if;
  insert into viewstate_demand.replies(id,request_id,author,message,offer)
  values(p_reply,p_id,who,btrim(p_message),p_offer);
  update viewstate_demand.requests set updated_at=now(),
    state=case when p_offer is not null and state<>'interested' then 'offered' else state end
  where id=p_id returning * into r;
  return viewstate_demand.operator_view(r,who);
end $$;

create function public.vs_demand_close(p_id uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare who uuid:=viewstate_demand.require_operator(); r viewstate_demand.requests;
begin
  select * into r from viewstate_demand.requests where id=p_id for update;
  if r.id is null then raise exception 'DEMAND_NOT_FOUND' using errcode='P0002'; end if;
  if r.claimed_by is not null and r.claimed_by<>who then raise exception 'DEMAND_ALREADY_CLAIMED' using errcode='55000'; end if;
  if r.state<>'cancelled' then
    update viewstate_demand.requests set state='closed',updated_at=now() where id=p_id returning * into r;
  end if;
  return viewstate_demand.operator_view(r,who);
end $$;

revoke all on all functions in schema viewstate_demand from public,anon,authenticated;
revoke all on function public.vs_demand_submit(uuid,text,text,text,jsonb,text),public.vs_demand_status(uuid,text),
  public.vs_demand_respond(uuid,text,uuid,text),public.vs_demand_cancel(uuid,text),public.vs_demand_access(),
  public.vs_demand_inbox(),public.vs_demand_claim(uuid),public.vs_demand_reply(uuid,uuid,text,jsonb),
  public.vs_demand_close(uuid) from public,anon,authenticated;
grant execute on function public.vs_demand_submit(uuid,text,text,text,jsonb,text),public.vs_demand_status(uuid,text),
  public.vs_demand_respond(uuid,text,uuid,text),public.vs_demand_cancel(uuid,text) to anon,authenticated;
grant execute on function public.vs_demand_access(),public.vs_demand_inbox(),public.vs_demand_claim(uuid),
  public.vs_demand_reply(uuid,uuid,text,jsonb),public.vs_demand_close(uuid) to authenticated;
