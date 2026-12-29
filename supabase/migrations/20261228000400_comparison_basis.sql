-- Preserve market_book permissions. Only the seller sees original Agent 03 quote inputs.
create or replace function public.market_book() returns jsonb language sql stable security definer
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
      'approved_pickup',case when p.seller_id=auth.uid() then (select d.pickup from alusathi_private.dialogs d where d.purchase=p.id) end,
      'dialog_id',case when p.seller_id=auth.uid() then (select d.id from alusathi_private.dialogs d where d.purchase=p.id) end,
      'estimate',case when p.seller_id=auth.uid() and exists(
        select from alusathi_private.dialogs d where d.purchase=p.id) then
        (select jsonb_object_agg(key,value) from jsonb_each(p.terms#>'{offer,terms}')
         where key in ('fee','loading','other','quantity','price','net','gross','quality','date','timing','method','district','transport')) end,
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
