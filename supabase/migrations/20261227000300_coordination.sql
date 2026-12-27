-- Internal marketplace consent is independent of public contact sharing.
alter table alusathi_private.buyer_requests add column participant uuid references auth.users on delete cascade;
create index buyer_participant on alusathi_private.buyer_requests(participant);
create table alusathi_private.mandates (
  run uuid primary key, lot uuid not null references public.market_lots on delete cascade,
  seller uuid not null references auth.users, rules jsonb not null, until_day date not null,
  granted timestamptz not null default now(), revoked timestamptz, checked timestamptz
);
create unique index current_mandate on alusathi_private.mandates(lot) where revoked is null;
create table alusathi_private.dialogs (
  id uuid primary key default gen_random_uuid(), run uuid not null references alusathi_private.mandates on delete cascade,
  request uuid not null, buyer uuid not null references auth.users on delete cascade, name text not null,
  revision int not null default 1, state text not null default 'invite', rounds int not null default 0,
  terms jsonb not null, expires timestamptz not null, updated timestamptz not null default now(),
  purchase uuid unique references public.market_purchases, pickup timestamp, proposed timestamp, dispatched boolean default false,
  unique(run,buyer)
);
create index dialog_buyer on alusathi_private.dialogs(buyer);
create table alusathi_private.coordination_log (
  seq bigint generated always as identity primary key, run uuid, dialog uuid references alusathi_private.dialogs on delete cascade,
  actor uuid, token uuid, fingerprint bytea, kind text not null, detail jsonb, created timestamptz not null default now(),
  unique(actor,token)
);
create index dialog_log on alusathi_private.coordination_log(dialog);
alter table alusathi_private.mandates enable row level security;
alter table alusathi_private.dialogs enable row level security;
alter table alusathi_private.coordination_log enable row level security;
revoke all on alusathi_private.mandates,alusathi_private.dialogs,alusathi_private.coordination_log from public,anon,authenticated;

-- The original listing is the sole public copy. Protect its accounting row from direct edits.
alter table public.market_lots add column coordinated boolean not null default false;
create policy controlled_lot on public.market_lots as restrictive for update to authenticated
  using (not coordinated) with check (not coordinated);

create function alusathi_private.invite(job uuid, matches jsonb) returns void
language plpgsql set search_path=pg_catalog,alusathi_private,pg_temp as $$
declare
  m mandates; l public.market_lots; candidate jsonb; r buyer_requests; conversation uuid;
  today date:=(now() at time zone 'Asia/Dhaka')::date;
begin
  select * into m from mandates where run=job and revoked is null and until_day>=today for update;
  if not found then return; end if;
  select * into l from public.market_lots where id=m.lot and quantity_kg>reserved_kg;
  if not found then return; end if;
  for candidate in select value from jsonb_array_elements(matches) where value->>'category'='request' limit 3 loop
    select * into r from buyer_requests where id=(candidate->>'requestId')::uuid and participant<>m.seller
      and updated=(candidate->>'updated')::timestamptz and due>=greatest(today,l.ready_date) for share;
    if not found or (r.payload->>'quantity')::numeric<coalesce((m.rules->>'minKg')::numeric,0)
      or (m.rules->>'partial'='false' and (r.payload->>'quantity')::numeric<l.quantity_kg-l.reserved_kg)
      or exists(select from dialogs d join mandates old on old.run=d.run where old.lot=m.lot and d.buyer=r.participant
        and (d.state='decline' or old.granted>now()-interval '1 day' and d.run<>job))
      or (select count(*) from dialogs where buyer=r.participant and updated>now()-interval '1 day')>=10 then continue; end if;
    insert into dialogs(run,request,buyer,name,terms,expires) values(job,r.id,r.participant,r.payload#>>'{contact,name}',
      jsonb_build_object('quantity',least(l.quantity_kg-l.reserved_kg,(r.payload->>'quantity')::numeric)),
      least(now()+interval '72 hours',(least(r.due,m.until_day)+1)::timestamp at time zone 'Asia/Dhaka'))
      on conflict do nothing returning id into conversation;
    if found then
      insert into coordination_log(run,dialog,kind,detail) values(job,conversation,'invite',
        jsonb_build_object('price',l.asking_price,'quantity',least(l.quantity_kg-l.reserved_kg,(r.payload->>'quantity')::numeric)));
    end if;
  end loop;
  update mandates set checked=now() where run=job;
end $$;

-- Reuse the authenticated worker, its claim leases and existing retry budget.
alter function public.alusathi_agent_store(text,text,jsonb) rename to alusathi_agent_store_v5;
alter function public.alusathi_agent_store_v5(text,text,jsonb) set schema alusathi_private;
revoke all on function alusathi_private.alusathi_agent_store_v5(text,text,jsonb) from public,anon,authenticated;
create function public.alusathi_agent_store(secret text,op text,args jsonb)
returns jsonb language plpgsql security definer set search_path=pg_catalog,alusathi_private,pg_temp as $$
declare
  result jsonb; a agent_lots; target uuid:=(args->>'id')::uuid; pref jsonb; l public.market_lots;
  today date:=(now() at time zone 'Asia/Dhaka')::date;
begin
  if not exists(select from agent_config where key_hash=encode(sha256(convert_to(secret,'UTF8')),'hex')) then raise insufficient_privilege; end if;
  if op='sources' and args ? 'run' then
    -- Rank only eligible, not-yet-contacted participants before taking the top three.
    select * into a from agent_lots where run_id=(args->>'run')::uuid;
    if not found or a.terms->'coordination' is null then return '[]'; end if;
    select * into l from public.market_lots where id=a.id;
    return coalesce((select jsonb_agg(b.payload||jsonb_build_object('updated',b.updated)) from buyer_requests b
      where b.participant<>a.farmer_id and b.due>=greatest(today,l.ready_date)
        and (b.payload->>'quantity')::numeric>=coalesce((a.terms#>>'{coordination,minKg}')::numeric,0)
        and (a.terms#>>'{coordination,partial}'='true' or (b.payload->>'quantity')::numeric>=l.quantity_kg-l.reserved_kg)
        and not exists(select from dialogs where run=a.run_id and buyer=b.participant)),'[]');
  end if;
  if op in ('list','get') then
    select jsonb_agg(case when stock.id is null then src.lot else src.lot||jsonb_build_object('quantityKg',stock.quantity_kg-stock.reserved_kg) end order by src.updated desc)
    into result from agent_lots src left join public.market_lots stock on stock.id=src.id and stock.coordinated
      where (op='list' or src.id=target) and (stock.id is null or stock.quantity_kg>stock.reserved_kg);
    if op='get' then return coalesce(result->0,'null'); end if;
    return coalesce(result,'[]');
  end if;
  if op in ('put','delete','update','invite','pending') then perform pg_advisory_xact_lock(82492154); end if;
  if op='language' then
    if not exists(select from dialogs d join mandates m on m.run=d.run join buyer_requests b on b.id=d.request
      where d.id=target and d.buyer=(args->>'account')::uuid and d.revision=(args->>'revision')::int
        and b.participant=d.buyer and d.state in ('invite','quantity','clarify','counter','better')
        and d.expires>now() and m.revoked is null and m.until_day>=today and b.due>=today
        and exists(select from public.market_lots where id=m.lot and quantity_kg>reserved_kg)) then return 'false'; end if;
    insert into coordination_log(dialog,token,actor,kind,run)
      select id,id,buyer,'language',run from dialogs where id=target on conflict do nothing;
    if not found then return 'false'; end if;
    return alusathi_agent_store_v5(secret,'budget',jsonb_build_object('id',(select run from dialogs where id=target)));
  elsif op='pending' then
    perform maintain_dialogs();
  elsif op='invite' then
    perform invite(target,args->'matches');
    return '200';
  elsif op='recheck' then
    return (select jsonb_build_object('id',m.run,'lot',src.lot||jsonb_build_object('quantityKg',stock.quantity_kg-stock.reserved_kg))
      from mandates m join agent_lots src on src.run_id=m.run join public.market_lots stock on stock.id=m.lot
      where m.revoked is null and m.until_day>=today and stock.quantity_kg>stock.reserved_kg and coalesce(m.checked,m.granted)<now()-interval '30 minutes'
        and exists(select from buyer_requests b where b.participant<>m.seller and b.due>=greatest(today,stock.ready_date)
          and b.updated>coalesce(m.checked,m.granted))
      order by m.checked limit 1);
  elsif op='update' and args#>>'{state,status}' in ('sending','waiting_reply') and args->>'expected'='needs_approval'
      and exists(select from mandates m join public.market_lots stock on stock.id=m.lot where m.run=target and
        (m.revoked is not null or m.until_day<today or stock.reserved_kg>0 or exists(select from dialogs where run=target))) then
    return '409';
  end if;
  result:=alusathi_agent_store_v5(secret,op,args);
  if op='snapshot' then
    return jsonb_set(result,'{runs}',coalesce((select jsonb_agg(case
      when s->>'status'='needs_approval' and s->>'stage'='outreach' and m.run is not null and
        (m.revoked is not null or m.until_day<today or exists(select from dialogs where run=m.run)) then
        s||jsonb_build_object('status',case when m.revoked is not null or m.until_day<today then 'stopped' else 'internal' end,'stage','conversation')
      else s end order by n) from jsonb_array_elements(result->'runs') with ordinality as x(s,n)
      left join mandates m on m.run=(s->>'id')::uuid),'[]'));
  elsif op='pending' and result='null'::jsonb then
    return public.alusathi_agent_store(secret,'recheck','{}');
  elsif op='progress' and result ? 'state' and exists(select from mandates where run=(result->>'id')::uuid and (revoked is not null or until_day<today)) then
    return jsonb_set(result,'{state}',jsonb_build_object('status','stopped','stage','outreach','leads','[]'::jsonb));
  elsif op='progress' and result ? 'state' and exists(select from dialogs where run=(result->>'id')::uuid) then
    return jsonb_set(result,'{state,internal}','true');
  elsif result='200'::jsonb and op in ('put','delete') then
    select * into a from agent_lots where id=target;
    pref:=a.terms->'coordination';
    if exists(select from mandates where run=a.run_id) then return result; end if;
    update mandates set revoked=now() where lot=target and revoked is null;
    if found then
      insert into coordination_log(run,kind,actor) select run,'revoke',seller from mandates where lot=target and revoked=now();
      update dialogs set state='revoked',revision=revision+1 where run in (select run from mandates where lot=target)
        and purchase is null and state in ('invite','quantity','counter','clarify','ready','better');
    end if;
    select * into l from public.market_lots where id=target for update;
    if l.coordinated and op='put' and (l.reserved_kg>0 or exists(select from public.market_purchases where lot_id=target)) then raise exception 'reserved'; end if;
    if pref is not null then
      if a.farmer_id is null or a.farmer_id is distinct from (args->>'account')::uuid
        or (l.id is not null and (not l.coordinated or l.seller_id<>a.farmer_id)) then raise exception 'denied'; end if;
      insert into public.market_lots(id,seller_id,variety,quantity_kg,district,upazila,ready_date,asking_price,coordinated)
        values(target,a.farmer_id,a.lot->>'variety',(a.lot->>'quantityKg')::numeric,a.lot->>'district',a.lot->>'upazila',
          (a.lot->>'readyDate')::date,(a.lot->>'askingPriceKg')::numeric,true)
        on conflict(id) do update set quantity_kg=excluded.quantity_kg,variety=excluded.variety,district=excluded.district,
          upazila=excluded.upazila,ready_date=excluded.ready_date,asking_price=excluded.asking_price,version=public.market_lots.version+1;
      insert into mandates(run,lot,seller,rules,until_day) values(a.run_id,target,a.farmer_id,pref,
        coalesce((a.lot->>'collectBy')::date,greatest(today,(a.lot->>'readyDate')::date)+14));
      insert into coordination_log(run,actor,kind,detail) values(a.run_id,a.farmer_id,'publish',pref);
    elsif l.coordinated and op='put' then
      delete from public.market_lots where id=target and not exists(select from public.market_purchases where lot_id=target);
    end if;
  elsif op='update' and result='200'::jsonb and args->>'expected'='running' and args#>>'{state,stage}'='outreach' then
    perform invite(target,args#>'{state,leads}');
  end if;
  return result;
end $$;
revoke all on function public.alusathi_agent_store(text,text,jsonb) from public,anon,authenticated;
grant execute on function public.alusathi_agent_store(text,text,jsonb) to anon;

-- Persist actual inbox events. No notification implies an email or a physical pickup.
create function alusathi_private.maintain_dialogs() returns void language plpgsql
set search_path=pg_catalog,alusathi_private,pg_temp as $$
declare local_time timestamp:=now() at time zone 'Asia/Dhaka';
begin
  with changed as (
    update dialogs set state='expired',revision=revision+1 where expires<=now() and purchase is null
      and state in ('invite','quantity','clarify','counter','better','ready') returning run,id
  ) insert into coordination_log(run,dialog,kind) select run,id,'expired' from changed;
  with due as (
    select d.run,d.id,case when d.purchase is null and d.updated<now()-interval '24 hours'
      and d.state in ('invite','quantity','counter','clarify','better') and m.revoked is null and exists(select from public.market_lots where id=m.lot and quantity_kg>reserved_kg)
      and exists(select from buyer_requests where id=d.request and participant=d.buyer) then 'follow_up'
      when p.stage='agreed' and d.pickup<local_time then 'missed'
      when p.stage='agreed' and d.pickup<=local_time+interval '24 hours' then 'reminder'
      when p.stage='collected' and p.due_on<=local_time::date and (public.market_balance(p)->>'balance')::numeric>0
        and (public.market_balance(p)->>'pending')::numeric=0 then 'payment_due' end kind,d.pickup
    from dialogs d join mandates m on m.run=d.run left join public.market_purchases p on p.id=d.purchase
    where not exists(select from public.market_disagreements where purchase_id=d.purchase and resolved_at is null)
  )
  insert into coordination_log(run,dialog,kind,detail)
    select run,id,kind,jsonb_build_object('pickup',pickup) from due where kind is not null and not exists(
      select from coordination_log e where e.dialog=due.id and e.kind=due.kind and
        (due.kind='follow_up' or e.detail->>'pickup'=to_jsonb(due.pickup)#>>'{}'));
  delete from dialogs where purchase is null and expires<now()-interval '30 days';
end $$;

create function public.market_coordinate(p_key uuid,p_action text,p_data jsonb) returns uuid
language plpgsql security definer set search_path=pg_catalog,alusathi_private,pg_temp as $$
declare
  actor_id uuid:=auth.uid(); local_time timestamp:=now() at time zone 'Asia/Dhaka';
  target uuid:=(p_data->>'id')::uuid; prior coordination_log;
  digest bytea:=sha256(convert_to(jsonb_build_array(p_action,p_data)::text,'UTF8'));
  d dialogs; m mandates; l public.market_lots; p public.market_purchases; r buyer_requests;
  q numeric; price numeric; costs numeric; available numeric; pickup timestamp;
  v jsonb; event text:=p_action; detail jsonb; oid uuid; seller boolean;
begin
  if actor_id is null or p_key is null or p_action is null or jsonb_typeof(p_data) is distinct from 'object'
    or octet_length(p_data::text)>3000 then raise exception 'invalid'; end if;
  perform pg_advisory_xact_lock(82492154);
  select * into prior from coordination_log where actor=actor_id and token=p_key;
  if found then
    if prior.fingerprint is distinct from digest then raise exception 'reused key'; end if;
    return p_key;
  end if;
  if p_action='request' then
    delete from buyer_requests where participant is not null and due<local_time::date;
    if not coalesce(p_data->'consent'='true' and length(trim(p_data->>'name')) between 1 and 60
       and length(trim(p_data->>'district')) between 1 and 60 and length(trim(p_data->>'variety')) between 1 and 60
       and p_data->>'quantity' ~ '^[1-9][0-9]{0,5}$' and (p_data->>'date')::date between local_time::date and local_time::date+365,false)
       or (select count(*) from buyer_requests where participant=actor_id and due>=local_time::date)>=10
       or (select count(*) from buyer_requests)>=2000
       or (select count(*) from coordination_log where actor=actor_id and kind='request' and created>now()-interval '1 day')>=20
      then raise exception 'invalid'; end if;
    insert into buyer_requests(id,owner_hash,participant,due,payload)
      values(p_key,gen_random_uuid()::text,actor_id,(p_data->>'date')::date,
        jsonb_build_object('id',p_key,'internal',true,'quantity',(p_data->>'quantity')::numeric,'district',trim(p_data->>'district'),
          'variety',trim(p_data->>'variety'),'readyDate',p_data->>'date','contact',jsonb_build_object('name',trim(p_data->>'name'))));
    detail:=jsonb_build_object('consent',1);
  elsif p_action='optout' then
    delete from buyer_requests where id=target and participant=actor_id;
    if not found then raise exception 'denied'; end if;
    insert into coordination_log(run,dialog,kind,actor) select run,id,'decline',actor_id from dialogs where request=target and purchase is null;
    update dialogs set state='decline',revision=revision+1 where request=target and purchase is null;
    detail:=jsonb_build_object('request',target);
  elsif p_action='revoke' then
    update mandates set revoked=now() where run=target and mandates.seller=actor_id and revoked is null returning * into m;
    if not found then raise exception 'stale'; end if;
    update dialogs set state='revoked',revision=revision+1 where run=target and purchase is null and state<>'decline';
  else
    select * into d from dialogs where id=target for update;
    if not found or (p_data->>'revision')::int is distinct from d.revision then raise exception 'stale'; end if;
    select * into m from mandates where run=d.run;
    seller:=actor_id=m.seller;
    if not seller and actor_id<>d.buyer then raise exception 'denied'; end if;
    if d.purchase is not null then
      select * into p from public.market_purchases where id=d.purchase for update;
      if p.stage<>'agreed' or exists(select from public.market_collection_reports where purchase_id=p.id and status='reported')
        or exists(select from public.market_disagreements where purchase_id=p.id and resolved_at is null)
        then raise exception 'stale'; end if;
    end if;
    select * into l from public.market_lots where id=m.lot and coordinated for update;
    if not found then raise exception 'stale'; end if;
    available:=l.quantity_kg-l.reserved_kg;
    if d.purchase is not null then
      if p_action='cancel' and not seller and not d.dispatched and not exists(select from public.market_collection_reports where purchase_id=p.id) then
        update public.market_lots set reserved_kg=reserved_kg-p.agreed_quantity_kg,version=version+1 where id=l.id;
        p.stage:='cancelled';
        d.state:='cancelled';
      elsif p_action='dispatch' and not seller and not d.dispatched and d.proposed is null then
        d.dispatched:=true;
      elsif p_action='propose_time' and not seller and not d.dispatched and d.proposed is null then
        d.proposed:=(p_data->>'date')::date+(p_data->>'time')::time;
        if d.proposed is null or d.proposed<=local_time or d.proposed::date not between l.ready_date and local_time::date+90 then raise exception 'invalid'; end if;
      elsif p_action in ('agree_time','deny_time') and seller and d.proposed is not null then
        if p_action='agree_time' then
          if d.proposed<=local_time then raise exception 'stale'; end if;
          d.pickup:=d.proposed;
          p.due_on:=d.pickup::date+case when d.terms->>'timing'='7days' then 7 else 0 end;
        end if;
        d.proposed:=null;
      else raise exception 'denied'; end if;
      update public.market_purchases set stage=p.stage,due_on=p.due_on,version=version+1,updated_at=now() where id=p.id;
      detail:=jsonb_build_object('pickup',d.pickup,'proposed',d.proposed);
      insert into public.market_history(purchase_id,actor_id,event_type,payload)
        values(p.id,actor_id,p_action,detail||jsonb_build_object('version',p.version+1));
    else
      select * into r from buyer_requests where id=d.request and participant=d.buyer and due>=local_time::date for share;
      if not found or m.revoked is not null or d.expires<=now() or m.until_day<local_time::date or available<=0
        or d.state not in ('invite','quantity','counter','better','clarify','ready')
        or not exists(select from agent_lots where run_id=d.run and farmer_id=m.seller) then raise exception 'stale'; end if;
      if p_action='decline' and not seller then d.state:='decline';
      elsif p_action='reject' and seller and d.state='ready' then d.state:='reject';
      elsif p_action='better' and seller and d.state='ready' and d.rounds<3 then
        d.state:='better'; d.rounds:=d.rounds+1;
        d.terms:=d.terms||jsonb_build_object('above',d.terms->'price');
      elsif p_action='reply' and not seller then
        if (select count(*) from coordination_log where dialog=d.id and actor=actor_id)>=12 then raise exception 'limit'; end if;
        -- Only whitelisted, buyer-reviewed fields enter the commercial record.
        v:=d.terms||coalesce((select jsonb_object_agg(key,value) from jsonb_each(p_data->'terms')
          where key in ('quantity','price','transport','fee','loading','other','method','timing','quality','date','time')
            and jsonb_typeof(value)='string'),'{}');
        v:=jsonb_strip_nulls(v-'net'-'gross');
        d.pickup:=null;
        select coalesce(jsonb_object_agg(key,value),'{}') into v from jsonb_each_text(v) where value<>'';
        if exists(select from jsonb_each_text(v) where key in ('quantity','price','fee','loading','other')
          and (value !~ '^[0-9]{1,8}(\.[0-9]{1,2})?$' or value::numeric<0)) or length(v->>'quality')>100
          or v->>'transport' not in ('buyer','farmer','shared') or v->>'method' not in ('cash','bKash','Nagad','Rocket','bank')
          or v->>'timing' not in ('pickup','7days') or v->>'time' !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
          or v->>'date' !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then raise exception 'invalid'; end if;
        q:=(v->>'quantity')::numeric; price:=(v->>'price')::numeric;
        if price>100000 or price<=0 or q<=0 then raise exception 'invalid'; end if;
        costs:=(v->>'fee')::numeric+(v->>'loading')::numeric+(v->>'other')::numeric;
        pickup:=(v->>'date')::date+(v->>'time')::time;
        d.state:='clarify';
        if q>least(available,(r.payload->>'quantity')::numeric) or q<(m.rules->>'minKg')::numeric or (m.rules->>'partial'='false' and q<>available) then
          d.state:='quantity';
        elsif price<l.asking_price or price<=(v->>'above')::numeric then
          if d.rounds>=3 then d.state:='limit'; else d.rounds:=d.rounds+1; d.state:='counter'; end if;
        elsif q is not null and price is not null and costs is not null and pickup>local_time
          and pickup::date between l.ready_date and least(m.until_day,r.due)
          and v ? 'transport' and (m.rules->>'transport'='any' or v->>'transport'=m.rules->>'transport') and (v->>'transport'<>'buyer' or (v->>'fee')::numeric=0)
          and v->>'timing'=m.rules->>'timing' and v ? 'method' and length(trim(v->>'quality'))>0
          and costs<=(m.rules->>'maxCosts')::numeric and price*q>costs
          and (m.rules->>'minimum' is null or round(price*q,2)-costs>=q*(m.rules->>'minimum')::numeric)
          and p_data->'confirm'='true' and round(price*q,2)>costs then
          d.state:='ready'; d.pickup:=pickup;
          v:=v||jsonb_build_object('gross',round(price*q,2),'net',round(price*q,2)-costs);
        end if;
        d.terms:=v;
        detail:=jsonb_build_object('terms',v,'text',left(p_data->>'text',300),'result',d.state);
      elsif p_action='approve' and seller and d.state='ready' and d.pickup>local_time then
        q:=(d.terms->>'quantity')::numeric;
        if q>available or (m.rules->>'partial'='false' and q<>available) then raise exception 'stale'; end if;
        -- A buyer-confirmed immutable quote. Never expose a pending offer to a legacy RPC.
        insert into public.market_offers(lot_id,buyer_id,seller_id,quantity_kg,price_kg,pickup_date,pickup_responsibility,
          payment_timing,payment_method,expires_at,terms,idempotency_key)
          values(l.id,d.buyer,m.seller,q,(d.terms->>'price')::numeric,d.pickup::date,d.terms->>'transport',
            d.terms->>'timing',d.terms->>'method',d.expires,d.terms||jsonb_build_object('channel','agent03','district',l.district,'upazila',l.upazila),d.id::text)
          returning id into oid;
        -- Lock held. Only this transaction sees the projection as open for acceptance.
        update public.market_lots set published=true where id=l.id;
        perform public.market_respond_offer(oid,'accept',1,'{}');
        update public.market_lots set published=false where id=l.id;
        select id into strict d.purchase from public.market_purchases where offer_id=oid;
        d.state:='agreed'; detail:=d.terms;
        update dialogs set state='quantity',revision=revision+1 where run=d.run and id<>d.id and purchase is null
          and state='ready' and (terms->>'quantity')::numeric>available-q;
      else raise exception 'denied'; end if;
    end if;
    update dialogs set state=d.state,terms=d.terms,rounds=d.rounds,revision=revision+1,purchase=d.purchase,
      pickup=d.pickup,proposed=d.proposed,dispatched=d.dispatched,updated=now() where id=d.id;
  end if;
  if d.id is not null then detail:=coalesce(detail,'{}')||jsonb_build_object('round',d.rounds); end if;
  insert into coordination_log(run,dialog,actor,token,fingerprint,kind,detail) values(m.run,d.id,actor_id,p_key,digest,event,detail);
  return p_key;
end $$;
revoke all on function public.market_coordinate(uuid,text,jsonb) from public,anon;
grant execute on function public.market_coordinate(uuid,text,jsonb) to authenticated;

-- Run only on a new, committed-to-the-ledger decision. Replay returns the original history key.
create function alusathi_private.settle_dialog() returns trigger language plpgsql
set search_path=pg_catalog,public,pg_temp as $$
declare d alusathi_private.dialogs; p market_purchases; b jsonb; missing numeric;
begin
  select * into d from alusathi_private.dialogs where purchase=new.purchase_id;
  if not found then return new; end if;
  select * into p from market_purchases where id=new.purchase_id;
  if new.event_type='receive' then
    select p.agreed_quantity_kg-received_kg into missing from market_collection_reports
      where id=(new.payload->>'target')::uuid and status='confirmed';
    if missing>0 then
      update market_lots set reserved_kg=reserved_kg-missing,version=version+1 where id=p.lot_id;
    end if;
  end if;
  insert into alusathi_private.coordination_log(run,dialog,kind,actor,detail)
    values(d.run,d.id,new.event_type,new.actor_id,jsonb_build_object('stage',p.stage,'version',p.version));
  if new.event_type='confirm' and p.stage='collected' then
    b:=market_balance(p);
    if b->>'kg' is not null and b->>'disputed'='false' and (b->>'net')::numeric=(b->>'payable')::numeric
        and (b->>'pending')::numeric+(b->>'returning_amount')::numeric=0 then
      perform market_action(p.id,p.version,gen_random_uuid(),'complete','{}');
    end if;
  end if;
  return new;
end $$;
create trigger settle_dialog after insert on public.market_history for each row
  when (new.event_type not in ('accept','cancel','dispatch','agree_time','deny_time','propose_time'))
  execute function alusathi_private.settle_dialog();

create function public.market_coordination() returns jsonb language sql stable security definer
set search_path=pg_catalog,alusathi_private,pg_temp as $$
  with viewer as (select auth.uid() who,(now() at time zone 'Asia/Dhaka')::date today,
    coalesce(auth.jwt()#>>'{app_metadata,role}'='admin',false) admin)
  select jsonb_build_object(
    'requests',array(select payload from buyer_requests where participant=who and due>=today),
    'sales',array(select jsonb_build_object('id',m.run,'lot',m.lot,'variety',l.variety,'available',l.quantity_kg-l.reserved_kg,
      'rules',m.rules,'until',m.until_day,'status',a.state->>'status','checked',m.checked)
      from mandates m join public.market_lots l on l.id=m.lot join agent_lots a on a.run_id=m.run
      where m.seller=who and m.revoked is null and m.until_day>=today order by m.granted desc),
    'dialogs',array(select jsonb_build_object('id',d.id,'run',d.run,'seller',m.seller=who,'revision',d.revision,
      'name',d.name,'state',case when d.purchase is null and (d.expires<=now() or m.revoked is not null or
        not exists(select from buyer_requests where id=d.request and participant=d.buyer)) then 'expired'
        when d.purchase is null and l.reserved_kg=l.quantity_kg then 'expired'
        when d.state='ready' and d.pickup<=now() at time zone 'Asia/Dhaka' then 'clarify' else d.state end,
      'terms',d.terms,'rounds',d.rounds,'pickup',d.pickup,'proposed',d.proposed,'dispatched',d.dispatched,
      'purchase',d.purchase,'receipt',(select public.market_balance(p)||jsonb_build_object(
        'id',p.id,'version',p.version,'stage',p.stage,'delivery',(select to_jsonb(c)-'slip_path' from public.market_collection_reports c where c.purchase_id=p.id order by created_at desc limit 1),
        'reports',array(select jsonb_build_object('id',id,'amount',amount,'refund',refund,'status',status) from public.market_payment_reports where purchase_id=p.id and status='reported'))
        from public.market_purchases p where p.id=d.purchase),'expires',least(d.expires,d.pickup at time zone 'Asia/Dhaka'),'variety',l.variety,'location',concat_ws(' · ',l.district,nullif(l.upazila,'')),
      'available',l.quantity_kg-l.reserved_kg,'limit',least(l.quantity_kg-l.reserved_kg,(select (payload->>'quantity')::numeric from buyer_requests where id=d.request)),'price',l.asking_price,'transport',m.rules->>'transport','timing',m.rules->>'timing',
      'start',greatest(l.ready_date,today),'end',least(m.until_day,(select due from buyer_requests where id=d.request)),
      'trust',public.market_trust(d.buyer),
      'history',array(select jsonb_build_object('kind',kind,'at',created,'detail',detail) from coordination_log where dialog=d.id order by seq))
      from dialogs d join mandates m on m.run=d.run join public.market_lots l on l.id=m.lot
      where who in (m.seller,d.buyer) and (d.purchase is not null or m.revoked is null)
      order by case when d.state='ready' then (d.terms->>'net')::numeric/nullif((d.terms->>'quantity')::numeric,0) end desc nulls last,
        (d.terms->>'timing'='pickup') desc,d.pickup,(public.market_trust(d.buyer)->>'completed')::int desc,d.id),
    'audit',array(select jsonb_build_object('at',e.created,'kind',e.kind,'result',e.detail->>'result','stage',e.detail->>'stage',
        'variety',l.variety,'version',l.version,'run',m.run,'rounds',e.detail->'round',
        'confirmed',case when e.kind='approve' then e.detail-'quality' end)
      from coordination_log e join mandates m on m.run=e.run join public.market_lots l on l.id=m.lot
      where admin order by e.seq desc limit 200)
  ) from viewer where who is not null
$$;
revoke all on function public.market_coordination() from public,anon;
grant execute on function public.market_coordination() to authenticated;
