-- A signed-in owner can read current inventory without the publishing browser's edit cookie.
create index if not exists agent_lots_farmer on alusathi_private.agent_lots(farmer_id);
create function public.market_my_listings() returns jsonb language sql stable security definer
set search_path=pg_catalog,pg_temp as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id',a.id,'variety',a.lot->'variety','district',a.lot->'district','upazila',a.lot->'upazila',
    'readyDate',a.lot->'readyDate','askingPriceKg',a.lot->'askingPriceKg','updatedAt',a.lot->'updatedAt',
    'quantityKg',coalesce(l.quantity_kg-l.reserved_kg,(a.lot->>'quantityKg')::numeric),
    'locked',exists(select from public.market_purchases p where p.lot_id=l.id),
    'photos',case when jsonb_array_length(a.lot->'photos')>0 then
      jsonb_build_array(jsonb_build_object('src','/api/public-listings/'||a.id||'/photos/0')) else '[]'::jsonb end
  ) order by a.updated desc),'[]'::jsonb)
  from alusathi_private.agent_lots a left join public.market_lots l
    on l.id=a.id and l.seller_id=a.farmer_id and l.coordinated
  where a.farmer_id=(select auth.uid())
$$;
revoke all on function public.market_my_listings() from public,anon;
grant execute on function public.market_my_listings() to authenticated;

-- Settle rejected stock exactly once. No release on a buyer's report alone.
alter table public.market_purchases add column restocked_kg numeric(14,3) check (restocked_kg>=0);
create function public.market_restock(p_id uuid,p_version int,p_key uuid,p_data jsonb)
returns uuid language plpgsql security definer set search_path=pg_catalog,public,pg_temp as $$
declare
  p market_purchases; prior market_history; c market_collection_reports;
  qty numeric; rejected numeric; actor uuid:=auth.uid(); event uuid;
  fingerprint bytea:=sha256(convert_to(jsonb_build_array(p_id,'restock',p_data)::text,'UTF8'));
begin
  if actor is null or p_key is null or p_data->'inspected' is distinct from 'true'::jsonb
    or octet_length(p_data::text)>160 or not coalesce(p_data->>'quantity' ~ '^[0-9]{1,10}([.][0-9]{1,3})?$',false)
    then raise exception 'invalid'; end if;
  select * into p from market_purchases where id=p_id and seller_id=actor for update;
  if not found then raise exception 'denied'; end if;
  select * into prior from market_history where actor_id=actor and request_id=p_key;
  if found then
    if prior.event_type='restock' and prior.digest=fingerprint then return prior.id; end if;
    raise exception 'reused key';
  end if;
  if p.version is distinct from p_version or p.stage<>'completed' or p.restocked_kg is not null
    or exists(select from market_disagreements where purchase_id=p_id and resolved_at is null)
    then raise exception 'stale'; end if;
  select * into strict c from market_collection_reports where purchase_id=p_id and status='confirmed';
  rejected:=c.received_kg-coalesce(p.settled_kg,c.received_kg-c.rejected_kg);
  qty:=(p_data->>'quantity')::numeric;
  if rejected<=0 or qty>rejected then raise exception 'invalid'; end if;
  update market_lots set reserved_kg=reserved_kg-qty,version=version+1,updated_at=now()
    where id=p.lot_id and seller_id=actor and reserved_kg>=qty;
  if not found then raise exception 'stale'; end if;
  update market_purchases set restocked_kg=qty,version=version+1,updated_at=now() where id=p_id;
  insert into market_history(purchase_id,actor_id,event_type,request_id,digest,payload)
    values(p_id,actor,'restock',p_key,fingerprint,jsonb_build_object(
      'version',p.version+1,'quantity',qty,'withheld',rejected-qty,'target',c.id)) returning id into event;
  return event;
end $$;
revoke all on function public.market_restock(uuid,int,uuid,jsonb) from public,anon;
grant execute on function public.market_restock(uuid,int,uuid,jsonb) to authenticated;

-- A subsequent dispute cannot convert already released potatoes into a second sale.
create function alusathi_private.guard_restock() returns trigger language plpgsql
set search_path=pg_catalog,public,pg_temp as $$
begin
  if new.restocked_kg>0 and new.settled_kg+new.restocked_kg>(
    select received_kg from market_collection_reports where purchase_id=new.id and status='confirmed')
    then raise exception 'stock already released'; end if;
  return new;
end $$;
create trigger check_restock before update of settled_kg on public.market_purchases
  for each row execute function alusathi_private.guard_restock();

-- The cron role can maintain reminders locally even when the HTTP queue is idle.
create function alusathi_private.agent_tick_due() returns boolean language plpgsql
set search_path=pg_catalog,alusathi_private,pg_temp as $$
declare today date:=(now() at time zone 'Asia/Dhaka')::date;
begin
  perform pg_advisory_xact_lock(82492154);
  perform maintain_dialogs();
  return exists(select from agent_lots where
    (state->>'status'='sending' and updated<now()-interval '1 minute') or
    (state->>'status'='running' and updated<now()-interval '2 minutes') or
    (coalesce((state->>'attempts')::int,0)<3 and (state->>'status'='queued' or
      (state->>'status' in ('blocked','failed') and updated<now()-interval '30 minutes'))))
  or exists(select from mandates m join public.market_lots l on l.id=m.lot
    where m.revoked is null and m.until_day>=today and l.quantity_kg>l.reserved_kg
      and coalesce(m.checked,m.granted)<now()-interval '30 minutes'
      and exists(select from buyer_requests b where b.participant<>m.seller
        and b.due>=greatest(today,l.ready_date) and b.updated>coalesce(m.checked,m.granted)));
end $$;
revoke all on function alusathi_private.agent_tick_due() from public,anon,authenticated;
