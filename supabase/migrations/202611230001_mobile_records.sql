-- Account-owned records with optimistic concurrency. No browser service key.
create table if not exists public.mobile_records (
  user_id uuid not null references auth.users(id) on delete cascade,
  record_key text not null,
  value text,
  version bigint not null default 1 check (version > 0),
  updated_at timestamptz not null default now(),
  primary key (user_id, record_key),
  check (octet_length(value) <= 6291456)
);
alter table public.mobile_records enable row level security;
revoke all on public.mobile_records from anon, authenticated;
grant select on public.mobile_records to authenticated;
do $$ begin
  if not exists (select 1 from pg_catalog.pg_policies where schemaname = 'public' and tablename = 'mobile_records' and policyname = 'mobile_records_owner_read') then
    create policy mobile_records_owner_read on public.mobile_records for select to authenticated using (user_id = (select auth.uid()));
  end if;
end $$;

create or replace function public.mobile_record_put(p_key text, p_value text, p_expected bigint)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  owner_id uuid := auth.uid();
  existing public.mobile_records%rowtype;
  item_count bigint;
  total_bytes bigint;
begin
  if owner_id is null then raise exception 'sign_in_required'; end if;
  if p_key is null or p_key !~ '^alusathi-[a-zA-Z0-9_.:-]{1,150}$'
    or p_key ~* '(token|password|auth|session|weather|retail-potato-observations|market-demo|mobile-)'
    or p_key in ('alusathi-demo','alusathi-role','alusathi-lang','alusathi-marketplace-language','alusathi-home-theme')
    or p_expected is null or p_expected < 0 or octet_length(p_value) > 6291456 then
    raise exception 'invalid_record';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(owner_id::text, 0));
  select * into existing from public.mobile_records where user_id = owner_id and record_key = p_key;
  if found then
    -- A retry after a lost response is safe and idempotent.
    if existing.value is not distinct from p_value then
      return jsonb_build_object('record_key', p_key, 'value', existing.value, 'version', existing.version, 'conflict', false);
    end if;
    if existing.version <> p_expected then
      return jsonb_build_object('record_key', p_key, 'value', existing.value, 'version', existing.version, 'conflict', true);
    end if;
  elsif p_expected <> 0 then
    raise exception 'record_missing';
  end if;
  select count(*), coalesce(sum(octet_length(value)), 0) into item_count, total_bytes from public.mobile_records where user_id = owner_id;
  if (existing.record_key is null and item_count >= 128)
    or total_bytes - coalesce(octet_length(existing.value),0) + coalesce(octet_length(p_value),0) > 12582912 then
    raise exception 'account_storage_limit';
  end if;
  insert into public.mobile_records(user_id, record_key, value, version)
    values(owner_id, p_key, p_value, coalesce(existing.version,0) + 1)
    on conflict (user_id, record_key) do update set value = excluded.value, version = excluded.version, updated_at = now()
    returning * into existing;
  return jsonb_build_object('record_key', p_key, 'value', existing.value, 'version', existing.version, 'conflict', false);
end;
$$;
revoke all on function public.mobile_record_put(text,text,bigint) from public, anon;
grant execute on function public.mobile_record_put(text,text,bigint) to authenticated;
