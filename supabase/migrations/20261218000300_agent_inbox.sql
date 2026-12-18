-- Keep publication, history and owner checks in the same transaction.
alter table alusathi_private.agent_lots add column farmer_id uuid;
create table alusathi_private.agent_archive (
  run_id uuid primary key,
  lot_id uuid not null references alusathi_private.agent_lots(id) on delete cascade,
  state jsonb not null, history jsonb not null, updated timestamptz not null
);
alter table alusathi_private.agent_archive enable row level security;

alter function public.alusathi_agent_store(text,text,jsonb) set schema alusathi_private;
revoke all on function alusathi_private.alusathi_agent_store(text,text,jsonb) from public,anon,authenticated;

create function public.alusathi_agent_store(secret text, op text, args jsonb)
returns jsonb language plpgsql security definer set search_path=pg_catalog,alusathi_private as $$
declare
  account_id uuid := (args->>'account')::uuid;
  target uuid := (args->>'id')::uuid;
  previous agent_lots;
  result jsonb;
begin
  if not exists(select 1 from agent_config where key_hash=encode(sha256(convert_to(secret,'UTF8')),'hex')) then
    raise insufficient_privilege;
  end if;
  if op='snapshot' then
    return (with runs as (
      select run_id,id as lot_id,state,history,updated from agent_lots
      union all
      select run_id,lot_id,state||'{"status":"archived"}',history,updated from agent_archive
    )
    select jsonb_build_object(
      'runs',coalesce((select jsonb_agg(r) from (select state||jsonb_build_object('id',run_id,'lot_id',lot_id,'mode','live','updated_at',updated) r
        from runs order by state->>'status'='archived',updated desc limit 200) a),'[]'),
      'events',coalesce((select jsonb_agg(e) from (select e from runs cross join lateral jsonb_array_elements(history) e
        order by e->>'created_at' desc limit 500) b),'[]')));
  end if;
  if op='offers' then
    return coalesce((select jsonb_agg(jsonb_build_object(
      'offer_id',run_id,'lot_id',id,'lot_variety',lot->>'variety','lot_district',lot->>'district',
      'created_at',updated,'decision',state->>'decision','offer',state->'offer') order by updated desc)
      from agent_lots where farmer_id=account_id and state ? 'offer'),'[]');
  end if;
  if op='decision' then
    if coalesce(args->>'decision','') not in ('discuss','not_now') then return '400'; end if;
    update agent_lots set state=state||jsonb_build_object('decision',args->>'decision','status','completed')
      where run_id=target and farmer_id=account_id and state ? 'offer';
    if not found then return '404'; end if;
    return '200';
  end if;
  if op in ('put','delete') then
    perform pg_advisory_xact_lock(82492154);
    select * into previous from agent_lots where id=target for update;
    if found and previous.farmer_id is not null and previous.farmer_id is distinct from account_id then
      return '404';
    end if;
  end if;
  result:=alusathi_private.alusathi_agent_store(secret,op,args);
  if op='put' and result='200'::jsonb then
    if previous.id is null then
      update agent_lots set farmer_id=account_id where id=target;
    elsif previous.run_id<>(select run_id from agent_lots where id=target) then
      insert into agent_archive values(previous.run_id,target,previous.state,previous.history,previous.updated);
    end if;
  end if;
  return result;
end $$;
revoke all on function public.alusathi_agent_store(text,text,jsonb) from public,anon,authenticated;
grant execute on function public.alusathi_agent_store(text,text,jsonb) to anon;
