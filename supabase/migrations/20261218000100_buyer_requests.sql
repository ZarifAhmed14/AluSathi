create schema if not exists alusathi_private;
revoke all on schema alusathi_private from public, anon, authenticated;
create table alusathi_private.buyer_requests (
  id uuid primary key, owner_hash text not null, due date not null,
  payload jsonb not null, updated timestamptz not null default now()
);
create table alusathi_private.request_config (singleton boolean primary key check(singleton), key_hash text not null);
create table alusathi_private.request_limits (client text primary key, until_at timestamptz not null, hits int not null);
alter table alusathi_private.buyer_requests enable row level security;
alter table alusathi_private.request_config enable row level security;
alter table alusathi_private.request_limits enable row level security;

create function public.alusathi_buyer_requests(secret text, operation text, actor text, request_id uuid, record_data jsonb, client_hash text)
returns jsonb language plpgsql security definer set search_path = pg_catalog, alusathi_private as $$
declare
  today date := (now() at time zone 'Asia/Dhaka')::date;
  hits_now int;
  current_owner text;
begin
  if not exists(select 1 from request_config where key_hash = encode(sha256(convert_to(secret,'UTF8')),'hex')) then
    raise insufficient_privilege;
  end if;
  if operation = 'GET' then
    return (select coalesce(jsonb_agg(r.payload order by r.updated desc),'[]'::jsonb)
      from (select payload,updated from buyer_requests where due >= today and (actor is null or owner_hash = actor)
            order by updated desc limit 100) r);
  end if;
  if actor is null or request_id is null then return '403'; end if;
  perform pg_advisory_xact_lock(82492153);
  delete from request_limits where until_at <= now();
  insert into request_limits values(client_hash,now()+interval '1 minute',1)
    on conflict(client) do update set hits=request_limits.hits+1 returning hits into hits_now;
  if hits_now > 20 then return '429'; end if;
  if operation = 'DELETE' then
    delete from buyer_requests where id=request_id and owner_hash=actor;
    if not found then return '404'; end if;
    return '200';
  end if;
  if operation <> 'PUT' or (record_data->>'readyDate')::date < today then return '400'; end if;
  delete from buyer_requests where due < today;
  select owner_hash into current_owner from buyer_requests where id=request_id;
  if found then
    if current_owner <> actor then return '404'; end if;
  elsif (select count(*) from buyer_requests where owner_hash=actor)>=100 or (select count(*) from buyer_requests)>=2000 then
    return '429';
  end if;
  insert into buyer_requests values(request_id,actor,(record_data->>'readyDate')::date,record_data,now())
    on conflict(id) do update set due=excluded.due,payload=excluded.payload,updated=now();
  return '200';
end $$;
revoke all on function public.alusathi_buyer_requests(text,text,text,uuid,jsonb,text) from public, authenticated, anon;
grant execute on function public.alusathi_buyer_requests(text,text,text,uuid,jsonb,text) to anon;
