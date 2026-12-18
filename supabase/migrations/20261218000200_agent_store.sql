create table alusathi_private.agent_config(singleton boolean primary key check(singleton),key_hash text not null);
alter table alusathi_private.agent_config enable row level security;
create table alusathi_private.agent_lots (
 id uuid primary key, owner_hash text not null, lot jsonb not null, photos jsonb not null,
 terms jsonb not null, run_id uuid unique not null default gen_random_uuid(),
 state jsonb not null, history jsonb not null default '[]', updated timestamptz not null default now()
);
alter table alusathi_private.agent_lots enable row level security;
create table alusathi_private.agent_budget(day date primary key, calls int not null);
alter table alusathi_private.agent_budget enable row level security;

create function public.alusathi_agent_store(secret text, op text, args jsonb)
returns jsonb language plpgsql security definer set search_path = pg_catalog, alusathi_private as $$
declare
  item agent_lots;
  target uuid := (args->>'id')::uuid;
  owner_key text := args->>'owner';
  new_lot jsonb := args->'lot';
  terms_in jsonb := args->'terms';
  today date := (now() at time zone 'Asia/Dhaka')::date;
  hits_now int;
begin
  if not exists(select 1 from agent_config where key_hash=encode(sha256(convert_to(secret,'UTF8')),'hex')) then
    raise insufficient_privilege;
  end if;
  if op='pending' then
    return coalesce((select to_jsonb(run_id) from agent_lots where state->>'status'='queued' or
      (state->>'status'='running' and updated<now()-interval '2 minutes') order by updated limit 1),'null'::jsonb);
  end if;
  if op='list' then
    return coalesce((select jsonb_agg(lot order by updated desc) from agent_lots),'[]');
  elsif op='photo' then
    return coalesce((select photos->(args->>'index')::int->'src' from agent_lots where id=target),'null'::jsonb);
  elsif op='snapshot' then
    return jsonb_build_object(
      'runs',coalesce((select jsonb_agg(r) from (select state || jsonb_build_object('id',run_id,'lot_id',id,'mode','live','updated_at',updated) r from agent_lots order by updated desc limit 200) a),'[]'),
      'events',coalesce((select jsonb_agg(e) from (select e from agent_lots cross join lateral jsonb_array_elements(history) e order by e->>'created_at' desc limit 500) b),'[]'));
  elsif op='sources' then
    return coalesce((select jsonb_agg(r) from (select payload - 'contact' - 'note' as r from buyer_requests
      where due>=today and due >= (args->>'ready')::date and payload->>'district'=args->>'district'
      and (coalesce(payload->>'variety','')='' or lower(payload->>'variety')=lower(args->>'variety'))
      order by updated desc limit 5) s),'[]');
  end if;
  perform pg_advisory_xact_lock(82492154);
  if op in ('put','delete') then
    delete from request_limits where until_at<=now();
    insert into request_limits values('lot:'||(args->>'client'),now()+interval '1 minute',1)
      on conflict(client) do update set hits=request_limits.hits+1 returning hits into hits_now;
    if hits_now>30 then return '429'; end if;
    select * into item from agent_lots where id=target;
    if owner_key is null or (found and item.owner_hash<>owner_key) then return '404'; end if;
    if op='delete' then
      delete from agent_lots where id=target and owner_hash=owner_key;
      if not found then return '404'; end if;
      return '200';
    end if;
    if item.id is null and ((select count(*) from agent_lots)>=1000 or (select count(*) from agent_lots where owner_hash=owner_key)>=100) then return '429'; end if;
    new_lot := new_lot || jsonb_build_object('createdAt',coalesce(item.lot->>'createdAt',new_lot->>'updatedAt'));
    if item.id is not null and item.lot-'updatedAt'=new_lot-'updatedAt' and item.terms=terms_in then
      update agent_lots set photos=args->'photos' where id=target;
      return '200';
    end if;
    insert into agent_lots(id,owner_hash,lot,photos,terms,state) values(target,owner_key,new_lot,args->'photos',terms_in,'{"status":"queued","stage":"discovery","leads":[]}')
      on conflict(id) do update set lot=excluded.lot,photos=excluded.photos,terms=excluded.terms,run_id=excluded.run_id,state=excluded.state,history='[]',updated=now();
    return '200';
  end if;
  select * into item from agent_lots where run_id=target;
  if not found then return '404'; end if;
  if op='claim' then
    if item.state->>'status'<>'queued' and not (item.state->>'status'='running' and item.updated<now()-interval '2 minutes') then return '409'; end if;
    update agent_lots set state=state||'{"status":"running"}', updated=now() where id=item.id;
    return jsonb_build_object('lot',item.lot,'state',item.state,'terms',item.terms);
  end if;
  if op='read' then return jsonb_build_object('state',item.state,'lot',item.lot); end if;
  if op='budget' then
    insert into agent_budget values(today,1) on conflict(day) do update set calls=agent_budget.calls+1 returning calls into hits_now;
    return to_jsonb(hits_now<=10);
  end if;
  if op='update' then
    if item.state->>'status'<>args->>'expected' then return '409'; end if;
    update agent_lots set state=args->'state', history=history||(args->'events'),updated=now() where id=item.id;
    return '200';
  end if;
  return '400';
end $$;
revoke all on function public.alusathi_agent_store(text,text,jsonb) from public,anon,authenticated;
grant execute on function public.alusathi_agent_store(text,text,jsonb) to anon;
