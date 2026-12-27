-- External receipts only. The locked purchase serializes every post-agreement change.
alter table public.market_purchases add column variety text, add column due_on date,
  add column settled_kg numeric(14,3), add column settled_price numeric(14,2), add column settlement_no int not null default 0;
alter table public.market_collection_reports add column collected_on date;
alter table public.market_payment_reports add column refund boolean not null default false, add column ref_hash bytea;
create unique index market_payment_once on public.market_payment_reports(reported_by,method,ref_hash)
  where ref_hash is not null and status in ('confirmed','reported');
alter table public.market_history add column request_id uuid, add column digest bytea,
  add unique(actor_id,request_id);
alter table public.market_disagreements
  add column category text not null default 'other',
  add column state text not null default 'awaiting',
  add column deadline timestamptz default (now()+interval '72 hours'),
  add column response text, add column proposed_kg numeric(14,3),
  add column proposed_price numeric(14,2), add column correction uuid references public.market_payment_reports,
  add column basis int, add column reason text, add column accepted_by uuid;
update public.market_disagreements set state='resolved' where resolved_at is not null;

create unique index market_single_correction on public.market_disagreements(correction)
  where state='resolved' and correction is not null;

create table public.market_reviews (
  id uuid primary key default gen_random_uuid(),
  purchase_id uuid not null references public.market_purchases,
  reviewer uuid not null references auth.users, subject uuid not null references auth.users,
  rating int not null check(rating between 1 and 5), feedback text,
  state text not null default 'visible', created_at timestamptz not null default now(),
  unique(purchase_id,reviewer), check(subject<>reviewer)
);
create table public.market_evidence (
  id uuid primary key default gen_random_uuid(),
  case_id uuid not null references public.market_disagreements,
  owner_id uuid not null references auth.users,
  pixels bytea not null check(octet_length(pixels)=230400),
  created_at timestamptz not null default now()
);
alter table public.market_reviews enable row level security;
alter table public.market_evidence enable row level security;
revoke all on public.market_reviews,public.market_evidence from public,anon,authenticated;
create index market_case_purchase on public.market_disagreements(purchase_id);
create index market_case_photos on public.market_evidence(case_id);
create index market_reports_purchase on public.market_payment_reports(purchase_id);
create index market_collection_purchase on public.market_collection_reports(purchase_id);
create index market_events_purchase on public.market_history(purchase_id);
create index market_buyer_book on public.market_purchases(buyer_id);
create index market_seller_book on public.market_purchases(seller_id);
create index market_rated on public.market_reviews(subject);

-- Freeze the listing at acceptance, including offers made through the older RPC.
create function public.market_agreement() returns trigger language plpgsql
set search_path=pg_catalog,public,pg_temp as $$
begin
  if new.terms#>>'{offer,terms,channel}'='settlement' and
    (new.price_kg<=0 or new.price_kg>100000 or new.agreed_quantity_kg<=0 or new.agreed_quantity_kg>1000000
     or not coalesce(new.terms#>>'{offer,payment_method}' in ('cash','bKash','Rocket','Nagad','bank')
       and new.terms#>>'{offer,payment_timing}' in ('pickup','7days')
       and new.terms#>>'{offer,pickup_responsibility}'='buyer' and new.terms#>>'{offer,pickup_date}' is not null,false))
  then raise exception 'invalid agreement'; end if;
  select variety into new.variety from public.market_lots where id=new.lot_id;
  new.due_on:=coalesce(new.terms#>>'{offer,pickup_date}',(now() at time zone 'Asia/Dhaka')::date::text)::date;
  if new.terms#>>'{offer,payment_timing}'='7days' then new.due_on:=new.due_on+7; end if;
  return new;
end $$;
create trigger market_terms before insert on public.market_purchases for each row execute function public.market_agreement();

create function public.market_balance(p public.market_purchases) returns jsonb language sql stable
set search_path=pg_catalog,public,pg_temp as $$
  with delivery as (
    select coalesce(p.settled_kg,(select received_kg-rejected_kg from market_collection_reports
      where purchase_id=p.id and status='confirmed' order by confirmed_at desc limit 1)) kg
  ), payments as (
    select coalesce(sum(amount) filter(where status='confirmed' and not refund),0) paid,
      coalesce(sum(amount) filter(where exists(select from market_disagreements d
        where d.correction=market_payment_reports.id and d.state='resolved')),0) corrected,
      coalesce(sum(amount) filter(where status='confirmed' and refund),0) refunded,
      coalesce(sum(amount) filter(where status='reported' and not refund),0) pending,
      coalesce(sum(amount) filter(where status='reported' and refund),0) returning_amount
    from market_payment_reports where purchase_id=p.id
  ), totals as (
    select *,round(kg*coalesce(p.settled_price,p.price_kg),2) payable,paid-refunded-corrected net,
      exists(select from market_disagreements where purchase_id=p.id and resolved_at is null) disputed
    from delivery,payments
  )
  select to_jsonb(t) || jsonb_build_object('agreed_value',round(p.agreed_quantity_kg*p.price_kg,2),'balance',case when kg is not null then greatest(0,payable-net) end,
    'credit',greatest(0,net-payable),'overdue',coalesce(payable>net and p.due_on<(now() at time zone 'Asia/Dhaka')::date,false))
  from totals t
$$;

create function public.market_log_agreement() returns trigger language plpgsql
set search_path=pg_catalog,public,pg_temp as $$
begin
  if auth.uid() in (new.buyer_id,new.seller_id) then
    insert into market_history(purchase_id,actor_id,event_type,payload)
      values(new.id,auth.uid(),'accept',jsonb_build_object('target',new.offer_id,'from','offer','to','agreed',
        'before','{}'::jsonb,'after',market_balance(new),'version',new.version));
  end if;
  return new;
end $$;
create trigger market_accepted after insert on public.market_purchases for each row execute function public.market_log_agreement();

create function public.market_trust(person uuid) returns jsonb language sql stable security definer
set search_path=pg_catalog,public,pg_temp as $$
  select jsonb_build_object('completed',count(*),'reviews',count(r.id),'average',round(avg(r.rating),1))
  from market_purchases p left join market_reviews r on r.purchase_id=p.id and r.subject=person and r.state in ('visible','restored')
  where person in (p.buyer_id,p.seller_id) and p.stage='completed' and coalesce(p.settled_kg,(market_balance(p)->>'kg')::numeric)>0
    and not exists(select from market_disagreements where purchase_id=p.id and resolved_at is null)
$$;

create function public.market_can_review(p public.market_purchases) returns boolean language sql stable
set search_path=pg_catalog,public,pg_temp as $$
  select coalesce(auth.jwt()#>>'{app_metadata,role}'='admin',false)
    and auth.uid() not in (p.buyer_id,p.seller_id)
    and (exists(select from market_disagreements where purchase_id=p.id)
      or exists(select from market_reviews where purchase_id=p.id and state='flagged'))
$$;

create function public.market_photo(p_photo uuid) returns text language sql stable security definer
set search_path=pg_catalog,public,pg_temp as $$
  select encode(e.pixels,'base64') from market_evidence e
  join market_disagreements d on d.id=e.case_id join market_purchases p on p.id=d.purchase_id
  where e.id=p_photo and (auth.uid() in (p.seller_id,p.buyer_id) or market_can_review(p))
$$;

create function public.market_book() returns jsonb language sql stable security definer
set search_path=pg_catalog,public,pg_temp as $$
  select jsonb_build_object(
    'today',(now() at time zone 'Asia/Dhaka')::date,
    'admin',coalesce(auth.jwt()#>>'{app_metadata,role}'='admin',false),
    'lots',coalesce((select jsonb_agg(jsonb_build_object('id',id,'seller',seller_id,'variety',variety,
      'district',district,'available',quantity_kg-reserved_kg,'trust',market_trust(seller_id)))
      from market_lots where published and quantity_kg>reserved_kg),'[]'),
    'offers',coalesce((select jsonb_agg(jsonb_build_object('id',o.id,'version',o.version,'buyer',o.buyer_id,
      'seller',o.seller_id,'trust',market_trust(o.buyer_id),'variety',l.variety,'quantity',o.quantity_kg,
      'price',o.price_kg,'date',o.pickup_date,'method',o.payment_method,'timing',o.payment_timing))
      from market_offers o join market_lots l on l.id=o.lot_id where auth.uid() in (o.buyer_id,o.seller_id)
      and o.status='pending' and o.terms='{"channel":"settlement"}'::jsonb and (o.expires_at is null or o.expires_at>now())),'[]'),
    'orders',coalesce((select jsonb_agg((to_jsonb(p)-'terms') || market_balance(p) || jsonb_build_object(
      'method',p.terms#>>'{offer,payment_method}','buyer',market_trust(p.buyer_id),'seller',market_trust(p.seller_id),
      'delivery',(select to_jsonb(c)-'slip_path' from market_collection_reports c where purchase_id=p.id order by created_at desc limit 1),
      'reports',array(select (to_jsonb(r)-'receipt_path'-'reference'-'ref_hash') || jsonb_build_object('suffix',
          case when length(reference)>4 then right(reference,4) end)
        from market_payment_reports r where purchase_id=p.id order by created_at),
      'events',array(select to_jsonb(h)-'digest'-'request_id' from market_history h where purchase_id=p.id order by (payload->>'version')::int nulls first,created_at),
      'reviews',array(select case when r.state='hidden' then to_jsonb(r)-'feedback' else to_jsonb(r) end from market_reviews r where purchase_id=p.id),
      'cases',array(select to_jsonb(d)||jsonb_build_object('stale',state='proposed' and basis<>p.settlement_no,'expired',state='awaiting' and deadline<=now(),
          'photos',array(select jsonb_build_object('id',e.id,'owner',owner_id) from market_evidence e where case_id=d.id))
        from market_disagreements d where purchase_id=p.id order by created_at desc)
    ) order by p.updated_at desc) from market_purchases p where auth.uid() in (p.buyer_id,p.seller_id) or market_can_review(p)),'[]'))
  where auth.uid() is not null
$$;

-- A listing or an agent conversation alone is never a purchase.
create function public.market_trade(p_key uuid,p_action text,p_data jsonb) returns uuid
language plpgsql security definer set search_path=pg_catalog,public,pg_temp as $$
declare
  actor uuid:=auth.uid(); o market_offers; q numeric; price numeric; pickup date;
  today date:=(now() at time zone 'Asia/Dhaka')::date;
begin
  if actor is null or p_key is null or p_data is null or octet_length(p_data::text)>2000 then raise exception 'invalid'; end if;
  if p_action in ('accept','reject','withdraw') then
    select * into o from market_offers where id=(p_data->>'id')::uuid and actor in (buyer_id,seller_id)
      and status='pending' and terms='{"channel":"settlement"}'::jsonb for update;
    if not found or (p_data->>'version')::int is distinct from o.version then raise exception 'stale'; end if;
    perform market_respond_offer(o.id,p_action,o.version,'{}');
    return o.id;
  end if;
  q:=(p_data->>'quantity')::numeric;
  if q is null or q<=0 or q>1000000 or round(q,3)<>q then raise exception 'invalid'; end if;
  if p_action='list' and length(trim(p_data->>'variety')) between 1 and 60 and length(trim(p_data->>'district')) between 1 and 60 then
    insert into market_lots(id,seller_id,variety,district,quantity_kg,ready_date,published)
      values(p_key,actor,p_data->>'variety',p_data->>'district',q,today,true);
    return p_key;
  end if;
  price:=(p_data->>'price')::numeric; pickup:=(p_data->>'date')::date;
  if p_action='offer' and price between 0.01 and 100000 and round(price,2)=price
    and pickup between today and today+365 and p_data->>'method' in ('cash','bKash','Nagad','Rocket','bank')
    and p_data->>'timing' in ('pickup','7days') then
    o:=market_send_offer((p_data->>'lot')::uuid,actor,q,price,pickup,'buyer',p_data->>'timing',
      p_data->>'method',now()+interval '72 hours','{"channel":"settlement"}','{}',p_key::text);
    return o.id;
  end if;
  raise exception 'invalid';
end $$;

create function public.market_action(p_id uuid,p_version int,p_key uuid,p_action text,p_data jsonb)
returns uuid language plpgsql security definer set search_path=pg_catalog,public,pg_temp as $$
declare
  p market_purchases; c market_collection_reports; r market_payment_reports; d market_disagreements; v market_reviews;
  actor uuid:=auth.uid(); buyer boolean; seller boolean; moderator boolean;
  target uuid:=(p_data->>'target')::uuid; before_state jsonb; after_state jsonb; prior market_history;
  fingerprint bytea:=sha256(convert_to(jsonb_build_array(p_id,p_action,p_data)::text,'UTF8'));
  today date:=(now() at time zone 'Asia/Dhaka')::date;
  q numeric:=nullif(p_data->>'quantity','')::numeric; amount numeric:=nullif(p_data->>'amount','')::numeric;
  explanation text:=nullif(trim(p_data->>'reason'),''); issue text:=p_data->>'category';
  price numeric:=nullif(p_data->>'price','')::numeric;
  method text:=p_data->>'method'; ref text:=nullif(trim(p_data->>'reference'),'');
  paid_on date:=(p_data->>'date')::date; previous text; resulting text; event_id uuid;
begin
  if actor is null or p_key is null or p_action is null or jsonb_typeof(p_data) is distinct from 'object'
    or octet_length(p_data::text)>310000 then raise exception 'invalid'; end if;
  select * into p from market_purchases where id=p_id for update;
  if not found then raise exception 'denied'; end if;
  buyer:=actor=p.buyer_id; seller:=actor=p.seller_id; moderator:=market_can_review(p);
  if not (buyer or seller or moderator) or p.buyer_id=p.seller_id then raise exception 'denied'; end if;
  select * into prior from market_history where actor_id=actor and request_id=p_key;
  if found then
    if prior.digest=fingerprint then return prior.id; end if;
    raise exception 'reused key';
  end if;
  if p.version is distinct from p_version then raise exception 'stale'; end if;
  if p.stage not in ('agreed','collection_reported','collected','completed','paid','payment_reported','disputed') or (moderator and p_action not in ('propose','moderate')) or
    (p.stage='completed' and p_action not in ('review','flag','moderate','open','erase')) then raise exception 'denied'; end if;
  if (price is not null and (price not between 0.01 and 100000 or round(price,2)<>price)) or length(explanation)>300 or (amount is not null and (amount<=0 or amount>999999999999.99 or amount<>round(amount,2)))
    or (q is not null and (q<0 or q>p.agreed_quantity_kg or q<>round(q,3))) then raise exception 'invalid'; end if;
  before_state:=market_balance(p);
  previous:=p.stage;
  if p_action='complete' then target:=p_id; end if;
  if p_action='collect' then
    if not buyer or p.stage<>'agreed' or q is null or q=0 or paid_on is null or paid_on>today
      or paid_on<(p.created_at at time zone 'Asia/Dhaka')::date
      or not coalesce((p_data->>'rejected')::numeric between 0 and q and
        round((p_data->>'rejected')::numeric,3)=(p_data->>'rejected')::numeric,false)
      or exists(select from market_collection_reports where purchase_id=p_id and status in ('reported','confirmed'))
      then raise exception 'invalid collection'; end if;
    insert into market_collection_reports(purchase_id,reported_by,received_kg,rejected_kg,collected_on)
      values(p_id,actor,q,(p_data->>'rejected')::numeric,paid_on) returning id into target;
    p.stage:='collection_reported';
  elsif p_action in ('receive','return_delivery') then
    select * into c from market_collection_reports where id=target and purchase_id=p_id and status='reported';
    if not found or not seller or c.reported_by<>p.buyer_id or p.stage<>'collection_reported'
      or (p_action='return_delivery' and explanation is null) then raise exception 'denied'; end if;
    update market_collection_reports set status=case when p_action='receive' then 'confirmed' else 'returned' end,
      confirmed_at=case when p_action='receive' then now() end where id=c.id;
    p.stage:=case when p_action='receive' then 'collected' else 'agreed' end;
  elsif p_action in ('pay','refund') then
    if amount is null or before_state->>'kg' is null or paid_on is null or paid_on>today
      or paid_on<(p.created_at at time zone 'Asia/Dhaka')::date
      or method is null or method not in ('cash','bKash','Nagad','Rocket','bank')
      or ref !~ '^[A-Za-z0-9_-]{5,64}$'
      or (before_state->>'pending')::numeric+(before_state->>'returning_amount')::numeric>0
      or (p_action='pay' and (not buyer or amount>(before_state->>'balance')::numeric))
      or (p_action='refund' and (not seller or amount>(before_state->>'credit')::numeric))
      then raise exception 'invalid payment'; end if;
    insert into market_payment_reports(purchase_id,reported_by,amount,payment_date,method,reference,refund,ref_hash)
      values(p_id,actor,amount,paid_on,method,case when ref is not null then '…'||right(ref,4) end,p_action='refund',sha256(convert_to(upper(ref),'UTF8'))) returning id into target;
    resulting:='reported';
  elsif p_action='partial_receipt' then
    select * into r from market_payment_reports where id=target and purchase_id=p_id and status='reported';
    if not found or not seller or r.refund or r.reported_by<>p.buyer_id or amount is null or amount>=r.amount
      or amount>(before_state->>'balance')::numeric then raise exception 'invalid receipt'; end if;
    update market_payment_reports set status='disputed' where id=r.id;
    insert into market_payment_reports(purchase_id,reported_by,amount,payment_date,method,status,confirmed_at,ref_hash)
      values(p_id,r.reported_by,amount,r.payment_date,r.method,'confirmed',now(),r.ref_hash);
    p.settlement_no:=p.settlement_no+1;
    issue:='confirmation'; explanation:='Partial receipt confirmed: '||amount; amount:=r.amount-amount;
    resulting:='disputed';
  elsif p_action in ('confirm','discrepancy') then
    select * into r from market_payment_reports where id=target and purchase_id=p_id and status='reported';
    if not found or r.reported_by=actor or r.refund<>buyer
      or (p_action='confirm' and r.amount>(case when r.refund then before_state->>'credit' else before_state->>'balance' end)::numeric) then raise exception 'denied'; end if;
    previous:=r.status;
    resulting:=case when p_action='confirm' then 'confirmed' else 'disputed' end;
    update market_payment_reports set status=resulting,confirmed_at=case when p_action='confirm' then now() end where id=target;
    if p_action='confirm' then p.settlement_no:=p.settlement_no+1; end if;
    if p_action='discrepancy' then issue:='confirmation'; amount:=r.amount; end if;
  elsif p_action in ('reply','propose','agree','decline','withdraw_case','attach','erase','escalate') then
    select * into d from market_disagreements where id=target and purchase_id=p_id;
    if not found or (d.resolved_at is not null and p_action<>'erase') then raise exception 'denied'; end if;
    previous:=d.state;
    if p_action='reply' and actor<>d.reported_by and d.state in ('awaiting','escalated') and d.response is null and explanation is not null then
      d.response:=explanation; d.state:='review';
    elsif p_action='escalate' and d.state='awaiting' and d.deadline<=now() and explanation is not null then
      d.state:='escalated';
    elsif p_action='withdraw_case' and actor=d.reported_by and d.state in ('awaiting','review','escalated') and explanation is not null then
      d.state:='withdrawn';
    elsif p_action='propose' and moderator and explanation is not null and
      (d.state in ('review','escalated') or (d.state='proposed' and d.basis<>p.settlement_no) or (d.state='awaiting' and d.deadline<=now())) then
      if q is not null and (before_state->>'kg' is null or q>(select received_kg from market_collection_reports
          where purchase_id=p_id and status='confirmed' limit 1)) then raise exception 'invalid weight'; end if;
      d.correction:=nullif(p_data->>'correction','')::uuid;
      if d.correction is not null then
        if d.category<>'confirmation' or not exists(select from market_payment_reports m where m.id=d.correction
          and m.purchase_id=p_id and m.status='confirmed' and not m.refund and m.amount<=(before_state->>'net')::numeric
          and not exists(select from market_disagreements a where a.correction=m.id and a.state='resolved'))
        then raise exception 'invalid correction'; end if;
      end if;
      if price is not null and d.category<>'price' then raise exception 'invalid price'; end if;
      d.proposed_price:=price;
      d.reason:=explanation; d.proposed_kg:=q; d.basis:=p.settlement_no; d.accepted_by:=null; d.state:='proposed';
    elsif p_action='decline' and d.state='proposed' and explanation is not null then
      d.state:='escalated'; d.accepted_by:=null;
    elsif p_action='agree' and d.state='proposed' and d.accepted_by is distinct from actor then
      if d.basis<>p.settlement_no or (before_state->>'pending')::numeric+(before_state->>'returning_amount')::numeric>0 then raise exception 'new proposal required'; end if;
      if d.accepted_by is null then d.accepted_by:=actor;
      else
        p.settled_kg:=coalesce(d.proposed_kg,p.settled_kg);
        p.settled_price:=coalesce(d.proposed_price,p.settled_price);
        p.settlement_no:=p.settlement_no+1;
        d.state:='resolved';
      end if;
    elsif p_action='attach' and (p_data->>'pixels') ~ '^[A-Za-z0-9+/]+$' and length(p_data->>'pixels')=307200 then
      if (select count(*) from market_evidence where case_id=d.id and owner_id=actor)>=3 then raise exception 'limit'; end if;
      insert into market_evidence(case_id,owner_id,pixels) values(d.id,actor,decode(p_data->>'pixels','base64')) returning id into target;
    elsif p_action='erase' and d.resolved_at is not null then
      delete from market_evidence where case_id=d.id and owner_id=actor and id=(p_data->>'photo')::uuid returning id into target;
      if not found then raise exception 'denied'; end if;
    else raise exception 'denied'; end if;
    resulting:=d.state;
    update market_disagreements set state=d.state,response=d.response,proposed_kg=d.proposed_kg,proposed_price=d.proposed_price,correction=d.correction,basis=d.basis,
      reason=d.reason,accepted_by=d.accepted_by,resolved_at=case when d.state in ('resolved','withdrawn') then now() else resolved_at end
      where id=d.id;
  elsif p_action='complete' then
    if p.stage not in ('collected','paid','payment_reported','disputed') or before_state->>'kg' is null or (before_state->>'disputed')::boolean
      or (before_state->>'net')::numeric<>(before_state->>'payable')::numeric
      or (before_state->>'pending')::numeric+(before_state->>'returning_amount')::numeric>0 then raise exception 'unfinished'; end if;
    p.stage:='completed';
  elsif p_action='review' and p.stage='completed' and (before_state->>'kg')::numeric>0 then
    insert into market_reviews(purchase_id,reviewer,subject,rating,feedback)
      values(p_id,actor,case when buyer then p.seller_id else p.buyer_id end,(p_data->>'rating')::int,explanation) returning id into target;
    resulting:='visible';
  elsif p_action in ('flag','moderate') and explanation is not null then
    select * into v from market_reviews where purchase_id=p_id and id=target;
    if not found then raise exception 'denied'; end if;
    previous:=v.state;
    if p_action='flag' and v.subject=actor and v.state='visible' then resulting:='flagged';
    elsif p_action='moderate' and moderator and v.state='flagged' and p_data->>'decision' in ('hidden','restored') then
      resulting:=p_data->>'decision';
    else raise exception 'denied'; end if;
    update market_reviews set state=resulting where id=target;
  elsif p_action<>'open' then raise exception 'denied';
  end if;
  if p_action in ('open','discrepancy','partial_receipt') then
    if explanation is null or issue is null or issue not in ('weight','damage','quality','price','missing','partial','late','confirmation','other')
      or exists(select from market_disagreements where purchase_id=p_id and resolved_at is null
        and market_disagreements.category=issue and p_action not in ('discrepancy','partial_receipt') and (issue<>'other' or lower(detail)=lower(explanation)))
      then raise exception 'invalid dispute'; end if;
    insert into market_disagreements(purchase_id,reported_by,detail,category,quantity_kg,amount)
      values(p_id,actor,explanation,issue,q,amount) returning * into d;
    if p.stage='completed' then p.stage:='collected'; end if;
    if p_action='open' then target:=d.id; resulting:='awaiting'; end if;
  end if;
  update market_purchases set stage=p.stage,settled_price=p.settled_price,settled_kg=p.settled_kg,settlement_no=p.settlement_no,
    updated_at=now(),version=version+1 where id=p.id returning * into p;
  after_state:=market_balance(p);
  insert into market_history(purchase_id,actor_id,event_type,request_id,digest,payload)
    values(p.id,actor,p_action,p_key,fingerprint,jsonb_strip_nulls(jsonb_build_object(
      'target',coalesce(target,p.id),'case',d.id,'reason',case when p_action in ('open','reply','decline','propose','escalate','withdraw_case','flag','moderate','discrepancy','return_delivery') then explanation end,
      'quantity',case when p_action in ('propose','collect','open') then q end,
      'price',d.proposed_price,'correction',d.correction,'approval',d.accepted_by,'before',before_state,'after',after_state,
      'from',previous,'to',coalesce(resulting,p.stage),'version',p.version))) returning id into event_id;
  return event_id;
end $$;
revoke all on function market_log_agreement(),market_agreement(),market_balance(market_purchases),market_can_review(market_purchases),
  market_action(uuid,int,uuid,text,jsonb),market_photo(uuid),market_book(),market_trust(uuid),market_trade(uuid,text,jsonb)
  from public,anon,authenticated;
grant execute on function market_action(uuid,int,uuid,text,jsonb),market_photo(uuid),market_book(),market_trust(uuid),market_trade(uuid,text,jsonb)
  to authenticated;
