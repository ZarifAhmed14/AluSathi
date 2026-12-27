-- Extend the existing store. All other operations retain the current role and owner checks.
alter function public.alusathi_agent_store(text,text,jsonb) rename to alusathi_agent_store_v4;
alter function public.alusathi_agent_store_v4(text,text,jsonb) set schema alusathi_private;
revoke all on function alusathi_private.alusathi_agent_store_v4(text,text,jsonb) from public,anon,authenticated;

create function public.alusathi_agent_store(secret text,op text,args jsonb)
returns jsonb language plpgsql security definer set search_path=pg_catalog,alusathi_private as $$
declare
  target uuid := (args->>'id')::uuid;
  item agent_lots;
  result jsonb;
begin
  if not exists(select 1 from agent_config where key_hash=encode(sha256(convert_to(secret,'UTF8')),'hex')) then
    raise insufficient_privilege;
  end if;
  if op='progress' then
    return (select jsonb_build_object('id',run_id,'state',state,'lot',lot) from agent_lots
      where id=target and owner_hash=args->>'owner' and (farmer_id is null or farmer_id=(args->>'account')::uuid));
  elsif op='sources' then
    return coalesce((select jsonb_agg(r) from (
      select (payload-'contact')||jsonb_build_object('contact',jsonb_build_object('name',payload#>>'{contact,name}'),'updated',updated) r
      from buyer_requests where due>=(now() at time zone 'Asia/Dhaka')::date and due>=(args->>'ready')::date
      order by updated desc,id limit 2000) b),'[]');
  elsif op='update' then
    perform pg_advisory_xact_lock(82492154);
    select * into item from agent_lots where run_id=target for update;
    if not found or (args->>'expected'='running' and item.state->>'attempts' is distinct from args->>'attempt')
      or (args ? 'revision' and coalesce(item.state->>'revision','0')<>args->>'revision') then return '409'; end if;
    if args#>>'{state,status}' in ('sending','waiting_reply') and args->>'expected'='needs_approval' and (
      (item.lot->>'collectBy')::date<(now() at time zone 'Asia/Dhaka')::date or exists(
      select 1 from jsonb_array_elements(item.state->'leads') lead where lead ? 'requestId'
      and not exists(select 1 from buyer_requests where id=(lead->>'requestId')::uuid
        and due>=(now() at time zone 'Asia/Dhaka')::date and updated=(lead->>'updated')::timestamptz)
    )) then return '409'; end if;
  elsif op in ('put','delete') then
    perform pg_advisory_xact_lock(82492154);
    if exists(select 1 from agent_lots where id=target and state->>'status'='sending' and updated>now()-interval '1 minute')
      then return '409'; end if;
  elsif op='pending' then
    update agent_lots set state=state||'{"status":"stopped","reason":"Delivery unknown. Check provider records before further contact."}'
      where state->>'status'='sending' and updated<now()-interval '1 minute';
  elsif op='decision' then
    perform pg_advisory_xact_lock(82492154);
    if exists(select 1 from agent_lots where run_id=target and state ? 'offerId') then return '404'; end if;
    select * into item from agent_lots where state->>'offerId'=target::text and farmer_id=(args->>'account')::uuid for update;
    if found then args:=jsonb_set(args,'{id}',to_jsonb(item.run_id)); end if;
  end if;
  result:=alusathi_private.alusathi_agent_store_v4(secret,op,args);
  if op='offers' then
    return coalesce((select jsonb_agg(case when row_data#>>'{offer,offerId}' is null then row_data
      else jsonb_set(row_data,'{offer_id}',row_data#>'{offer,offerId}') end) from jsonb_array_elements(result) row_data),'[]');
  end if;
  return result;
end $$;
revoke all on function public.alusathi_agent_store(text,text,jsonb) from public,anon,authenticated;
grant execute on function public.alusathi_agent_store(text,text,jsonb) to anon;
