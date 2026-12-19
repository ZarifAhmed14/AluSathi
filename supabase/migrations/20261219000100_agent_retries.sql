-- Limit automatic discovery and recovery to three attempts per stage.
-- Keep the existing ownership, history and offer operations intact.
alter function public.alusathi_agent_store(text,text,jsonb) rename to alusathi_agent_store_v3;
alter function public.alusathi_agent_store_v3(text,text,jsonb) set schema alusathi_private;
revoke all on function alusathi_private.alusathi_agent_store_v3(text,text,jsonb) from public,anon,authenticated;

create function public.alusathi_agent_store(secret text, op text, args jsonb)
returns jsonb language plpgsql security definer set search_path=pg_catalog,alusathi_private as $$
declare
  target uuid := (args->>'id')::uuid;
  job jsonb;
  current_state jsonb;
  attempts int;
begin
  if not exists(select 1 from agent_config where key_hash=encode(sha256(convert_to(secret,'UTF8')),'hex')) then
    raise insufficient_privilege;
  end if;
  if op='pending' then
    update agent_lots set state=state||'{"status":"failed","reason":"Retry limit reached. Review the listing before starting a revised search."}'
      where state->>'status'='running' and updated<now()-interval '2 minutes' and coalesce((state->>'attempts')::int,0)>=3;
    return coalesce((select to_jsonb(run_id) from agent_lots
      where coalesce((state->>'attempts')::int,0)<3 and (state->>'status'='queued' or
        ((state->>'status'='running' and updated<now()-interval '2 minutes')
         or (state->>'status' in ('blocked','failed') and updated<now()-interval '30 minutes')))
      order by updated limit 1),'null'::jsonb);
  end if;
  if op='claim' then
    perform pg_advisory_xact_lock(82492154);
    select state into current_state from agent_lots where run_id=target;
    if not found then return '404'; end if;
    attempts:=coalesce((current_state->>'attempts')::int,0);
    if attempts>=3 then return '409'; end if;
    update agent_lots set state=state||'{"status":"queued"}'
      where run_id=target and state->>'status' in ('blocked','failed') and updated<now()-interval '30 minutes';
    job:=alusathi_private.alusathi_agent_store_v3(secret,op,args);
    if job ? 'lot' then
      update agent_lots set state=state||jsonb_build_object('attempts',attempts+1) where run_id=target;
      job:=jsonb_set(job,'{state,attempts}',to_jsonb(attempts+1));
    end if;
    return job;
  end if;
  if op='get' then
    return coalesce((select lot from agent_lots where id=target),'null'::jsonb);
  end if;
  if op='sources' then
    return coalesce((select jsonb_agg(r) from (
      select payload-'contact'-'note' as r from buyer_requests
      where due>=(now() at time zone 'Asia/Dhaka')::date and due>=(args->>'ready')::date
      and (coalesce(payload->>'variety','')='' or lower(payload->>'variety')=lower(args->>'variety'))
      order by (payload->>'district'=args->>'district') desc,updated desc limit 5) s),'[]');
  end if;
  return alusathi_private.alusathi_agent_store_v3(secret,op,args);
end $$;
revoke all on function public.alusathi_agent_store(text,text,jsonb) from public,anon,authenticated;
grant execute on function public.alusathi_agent_store(text,text,jsonb) to anon;
