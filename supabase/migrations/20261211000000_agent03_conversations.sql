-- Reviewable only: do not apply to a production database without a security review.
-- Agent 01 uses the existing market_lots rows. Agent 02 imports its discovered
-- leads through agent02_record_lead; discovery itself remains outside this migration.
create table public.agent03_operators (
  user_id uuid primary key references auth.users(id) on delete cascade
);
alter table public.agent03_operators enable row level security;
create policy agent03_operator_self on public.agent03_operators for select to authenticated using (user_id=auth.uid());
revoke all on public.agent03_operators from public, anon, authenticated;
grant select on public.agent03_operators to authenticated;

create function public.agent03_is_operator() returns boolean language sql stable security definer set search_path=public,pg_temp as $$
  select exists(select 1 from public.agent03_operators where user_id=auth.uid())
$$;
revoke all on function public.agent03_is_operator() from public, anon;
grant execute on function public.agent03_is_operator() to authenticated;

create table public.agent02_leads (
  id uuid primary key default gen_random_uuid(), lot_id uuid not null references public.market_lots(id),
  source_url text not null check (source_url ~ '^https?://' and length(source_url)<=2048),
  business_name text not null check(length(business_name) between 1 and 180),
  channel text not null check(channel in ('email','form','whatsapp')),
  contact text not null check(length(contact) between 1 and 254),
  evidence text not null check(length(evidence) between 1 and 2000), checked_at timestamptz not null,
  eligibility_evidence text, opted_out boolean not null default false,
  created_at timestamptz not null default now(), unique(lot_id,source_url,channel,contact)
);
create table public.agent03_optouts (
 channel text not null, contact_normalized text not null, created_at timestamptz not null default now(), primary key(channel,contact_normalized)
);
alter table public.agent03_optouts enable row level security;
revoke all on public.agent03_optouts from public,anon,authenticated;
create table public.agent03_conversations (
  id uuid primary key default gen_random_uuid(), lot_id uuid not null references public.market_lots(id),
  lead_id uuid not null references public.agent02_leads(id), created_at timestamptz not null default now(),
  unique(lot_id,lead_id)
);
create table public.agent03_drafts (
  id uuid primary key default gen_random_uuid(), conversation_id uuid not null references public.agent03_conversations(id),
  version integer not null check(version>0), lot_version integer not null, lot_snapshot jsonb not null,
  recipient text not null, channel text not null, body text not null check(length(body) between 1 and 4000),
  created_by uuid not null references auth.users(id), created_at timestamptz not null default now(),
  unique(conversation_id,version)
);
create table public.agent03_approvals (
  id uuid primary key default gen_random_uuid(), draft_id uuid not null unique references public.agent03_drafts(id),
  approved_by uuid not null references auth.users(id), eligibility_evidence text not null, farmer_permission boolean not null check(farmer_permission), approved_at timestamptz not null default now()
);
create table public.agent03_messages (
  id uuid primary key default gen_random_uuid(), conversation_id uuid not null references public.agent03_conversations(id),
  direction text not null check(direction in ('outbound','inbound')), provider text not null,
  provider_id text not null, body text not null, received_at timestamptz not null,
  unique(provider,provider_id)
);
create table public.agent03_offers (
  id uuid primary key default gen_random_uuid(), conversation_id uuid not null references public.agent03_conversations(id),
  message_id uuid not null references public.agent03_messages(id), terms jsonb not null,
  approved_by uuid not null references auth.users(id), created_at timestamptz not null default now(), unique(message_id,terms)
);
create table public.agent03_farmer_decisions (
  id uuid primary key default gen_random_uuid(), offer_id uuid not null references public.agent03_offers(id),
  farmer_id uuid not null references auth.users(id), decision text not null check(decision in ('discuss','not_now')),
  created_at timestamptz not null default now()
);

alter table public.agent02_leads enable row level security;
alter table public.agent03_conversations enable row level security;
alter table public.agent03_drafts enable row level security;
alter table public.agent03_approvals enable row level security;
alter table public.agent03_messages enable row level security;
alter table public.agent03_offers enable row level security;
alter table public.agent03_farmer_decisions enable row level security;
create policy agent02_read on public.agent02_leads for select to authenticated using (public.agent03_is_operator());
create policy agent03_conversations_read on public.agent03_conversations for select to authenticated using (public.agent03_is_operator());
create policy agent03_drafts_read on public.agent03_drafts for select to authenticated using (public.agent03_is_operator());
create policy agent03_approvals_read on public.agent03_approvals for select to authenticated using (public.agent03_is_operator());
create policy agent03_messages_read on public.agent03_messages for select to authenticated using (public.agent03_is_operator());
create function public.agent03_owns_conversation(p_conversation_id uuid) returns boolean language sql stable security definer set search_path=public,pg_temp as $$
  select exists(select 1 from public.agent03_conversations c join public.market_lots l on l.id=c.lot_id where c.id=p_conversation_id and l.seller_id=auth.uid())
$$;
revoke all on function public.agent03_owns_conversation(uuid) from public,anon;
grant execute on function public.agent03_owns_conversation(uuid) to authenticated;
create policy agent03_offers_read on public.agent03_offers for select to authenticated using (
  public.agent03_is_operator() or public.agent03_owns_conversation(conversation_id)
);
create policy agent03_decisions_read on public.agent03_farmer_decisions for select to authenticated using (farmer_id=auth.uid() or public.agent03_is_operator());
revoke all on public.agent02_leads,public.agent03_conversations,public.agent03_drafts,public.agent03_approvals,public.agent03_messages,public.agent03_offers,public.agent03_farmer_decisions from public,anon,authenticated;
grant select on public.agent02_leads,public.agent03_conversations,public.agent03_drafts,public.agent03_approvals,public.agent03_messages,public.agent03_offers,public.agent03_farmer_decisions to authenticated;

create function public.agent02_record_lead(p_lot_id uuid,p_source_url text,p_business_name text,p_channel text,p_contact text,p_evidence text,p_checked_at timestamptz)
returns public.agent02_leads language plpgsql security definer set search_path=public,pg_temp as $$
declare r public.agent02_leads;
begin
 if not public.agent03_is_operator() then raise exception 'not allowed'; end if;
 if not exists(select 1 from public.market_lots where id=p_lot_id and published) then raise exception 'lot unavailable'; end if;
 insert into public.agent02_leads(lot_id,source_url,business_name,channel,contact,evidence,checked_at)
 values(p_lot_id,trim(p_source_url),trim(p_business_name),p_channel,trim(p_contact),trim(p_evidence),p_checked_at)
 on conflict(lot_id,source_url,channel,contact) do update set business_name=excluded.business_name,evidence=excluded.evidence,checked_at=excluded.checked_at
 returning * into r; return r;
end $$;

create function public.agent03_create_conversation(p_lot_id uuid,p_lead_id uuid)
returns public.agent03_conversations language plpgsql security definer set search_path=public,pg_temp as $$
declare r public.agent03_conversations;
begin
 if not public.agent03_is_operator() then raise exception 'not allowed'; end if;
 if not exists(select 1 from public.agent02_leads b join public.market_lots l on l.id=b.lot_id where b.id=p_lead_id and b.lot_id=p_lot_id and l.published and not b.opted_out and not exists(select 1 from public.agent03_optouts x where x.channel=b.channel and x.contact_normalized=lower(b.contact))) then raise exception 'lead unavailable'; end if;
 insert into public.agent03_conversations(lot_id,lead_id) values(p_lot_id,p_lead_id) on conflict(lot_id,lead_id) do update set lead_id=excluded.lead_id returning * into r; return r;
end $$;

create function public.agent03_save_draft(p_conversation_id uuid,p_body text)
returns public.agent03_drafts language plpgsql security definer set search_path=public,pg_temp as $$
declare c public.agent03_conversations; l public.market_lots; b public.agent02_leads; r public.agent03_drafts; next_version integer;
begin
 if not public.agent03_is_operator() then raise exception 'not allowed'; end if;
 select * into c from public.agent03_conversations where id=p_conversation_id for update;
 select * into l from public.market_lots where id=c.lot_id and published;
 select * into b from public.agent02_leads where id=c.lead_id and lot_id=c.lot_id and not opted_out and not exists(select 1 from public.agent03_optouts x where x.channel=agent02_leads.channel and x.contact_normalized=lower(agent02_leads.contact));
 if c.id is null or l.id is null or b.id is null then raise exception 'record unavailable'; end if;
 select coalesce(max(version),0)+1 into next_version from public.agent03_drafts where conversation_id=c.id;
 insert into public.agent03_drafts(conversation_id,version,lot_version,lot_snapshot,recipient,channel,body,created_by)
 values(c.id,next_version,l.version,jsonb_build_object('quantity_kg',l.quantity_kg,'district',l.district,'upazila',l.upazila,'variety',l.variety,'ready_date',l.ready_date,'asking_price',l.asking_price,'published',l.published),b.contact,b.channel,trim(p_body),auth.uid()) returning * into r; return r;
end $$;

create function public.agent03_approve_draft(p_draft_id uuid,p_eligibility_evidence text,p_farmer_permission boolean)
returns public.agent03_approvals language plpgsql security definer set search_path=public,pg_temp as $$
declare d public.agent03_drafts; c public.agent03_conversations; l public.market_lots; b public.agent02_leads; r public.agent03_approvals;
begin
 if not public.agent03_is_operator() then raise exception 'not allowed'; end if;
 if p_farmer_permission is distinct from true or length(trim(coalesce(p_eligibility_evidence,''))) not between 5 and 1000 then raise exception 'eligibility required'; end if;
 select * into d from public.agent03_drafts where id=p_draft_id;
 select * into c from public.agent03_conversations where id=d.conversation_id for update;
 select * into l from public.market_lots where id=c.lot_id and published;
 select * into b from public.agent02_leads where id=c.lead_id and not opted_out and not exists(select 1 from public.agent03_optouts x where x.channel=agent02_leads.channel and x.contact_normalized=lower(agent02_leads.contact));
 if d.id is null or l.id is null or b.id is null or l.version<>d.lot_version or d.lot_snapshot<>jsonb_build_object('quantity_kg',l.quantity_kg,'district',l.district,'upazila',l.upazila,'variety',l.variety,'ready_date',l.ready_date,'asking_price',l.asking_price,'published',l.published) or b.contact<>d.recipient or b.channel<>d.channel or d.version<>(select max(version) from public.agent03_drafts where conversation_id=c.id) then raise exception 'draft changed'; end if;
 update public.agent02_leads set eligibility_evidence=trim(p_eligibility_evidence) where id=b.id;
 insert into public.agent03_approvals(draft_id,approved_by,eligibility_evidence,farmer_permission) values(d.id,auth.uid(),trim(p_eligibility_evidence),p_farmer_permission) on conflict(draft_id) do update set draft_id=excluded.draft_id returning * into r; return r;
end $$;

create function public.agent03_farmer_decide(p_offer_id uuid,p_decision text)
returns public.agent03_farmer_decisions language plpgsql security definer set search_path=public,pg_temp as $$
declare r public.agent03_farmer_decisions;
begin
 if p_decision not in ('discuss','not_now') or not exists(select 1 from public.agent03_offers o join public.agent03_conversations c on c.id=o.conversation_id join public.market_lots l on l.id=c.lot_id where o.id=p_offer_id and l.seller_id=auth.uid()) then raise exception 'not allowed'; end if;
 insert into public.agent03_farmer_decisions(offer_id,farmer_id,decision) values(p_offer_id,auth.uid(),p_decision) returning * into r; return r;
end $$;
revoke all on function public.agent02_record_lead(uuid,text,text,text,text,text,timestamptz),public.agent03_create_conversation(uuid,uuid),public.agent03_save_draft(uuid,text),public.agent03_approve_draft(uuid,text,boolean),public.agent03_farmer_decide(uuid,text) from public,anon;
grant execute on function public.agent02_record_lead(uuid,text,text,text,text,text,timestamptz),public.agent03_create_conversation(uuid,uuid),public.agent03_save_draft(uuid,text),public.agent03_approve_draft(uuid,text,boolean),public.agent03_farmer_decide(uuid,text) to authenticated;

create function public.agent03_farmer_offers() returns table(offer_id uuid,lot_id uuid,lot_variety text,lot_district text,terms jsonb,created_at timestamptz,decision text)
language sql stable security definer set search_path=public,pg_temp as $$
 select o.id,c.lot_id,l.variety,l.district,o.terms,o.created_at,
   (select d.decision from public.agent03_farmer_decisions d where d.offer_id=o.id and d.farmer_id=auth.uid() order by d.created_at desc limit 1)
 from public.agent03_offers o join public.agent03_conversations c on c.id=o.conversation_id
 join public.market_lots l on l.id=c.lot_id where l.seller_id=auth.uid() order by o.created_at desc
$$;
revoke all on function public.agent03_farmer_offers() from public,anon;
grant execute on function public.agent03_farmer_offers() to authenticated;

create function public.agent03_review_offer(p_message_id uuid,p_terms jsonb)
returns public.agent03_offers language plpgsql security definer set search_path=public,pg_temp as $$
declare m public.agent03_messages; result public.agent03_offers;
begin
 if not public.agent03_is_operator() then raise exception 'not allowed'; end if;
 select * into m from public.agent03_messages where id=p_message_id and direction='inbound';
 if m.id is null or jsonb_typeof(p_terms)<>'object' or length(p_terms::text)>12000 or coalesce(p_terms->>'interest','unclear') not in ('interested','unclear') or coalesce(p_terms->>'optOut','true')<>'false' then raise exception 'reply unavailable'; end if;
 insert into public.agent03_offers(conversation_id,message_id,terms,approved_by) values(m.conversation_id,m.id,p_terms,auth.uid()) on conflict(message_id,terms) do update set message_id=excluded.message_id returning * into result;
 return result;
end $$;
revoke all on function public.agent03_review_offer(uuid,jsonb) from public,anon;
grant execute on function public.agent03_review_offer(uuid,jsonb) to authenticated;

create table public.agent03_send_attempts (
 id uuid primary key default gen_random_uuid(),draft_id uuid not null references public.agent03_drafts(id),
 status text not null check(status in ('sending','accepted','delivered','failed','uncertain')),
 provider text,provider_id text,error_code text,created_at timestamptz not null default now()
);
alter table public.agent03_send_attempts enable row level security;
create policy agent03_attempts_read on public.agent03_send_attempts for select to authenticated using (public.agent03_is_operator());
revoke all on public.agent03_send_attempts from public,anon,authenticated;
grant select on public.agent03_send_attempts to authenticated;

-- Provider adapters must authenticate callbacks before invoking this service-only seam.
create function public.agent03_record_provider_reply(p_attempt_id uuid,p_provider text,p_provider_id text,p_body text,p_received_at timestamptz,p_opt_out boolean)
returns public.agent03_messages language plpgsql security definer set search_path=public,pg_temp as $$
declare a public.agent03_send_attempts; d public.agent03_drafts; c public.agent03_conversations; r public.agent03_messages;
begin
 if auth.role() is distinct from 'service_role' then raise exception 'not allowed'; end if;
 select * into a from public.agent03_send_attempts where id=p_attempt_id and status in ('accepted','delivered');
 select * into d from public.agent03_drafts where id=a.draft_id;
 select * into c from public.agent03_conversations where id=d.conversation_id;
 if c.id is null or a.provider<>p_provider or length(trim(coalesce(p_provider_id,''))) not between 1 and 300 or length(coalesce(p_body,'')) not between 1 and 20000 or p_received_at is null then raise exception 'invalid reply'; end if;
 insert into public.agent03_messages(conversation_id,direction,provider,provider_id,body,received_at)
 values(c.id,'inbound',p_provider,p_provider_id,p_body,p_received_at) on conflict(provider,provider_id) do nothing returning * into r;
 if r.id is null then
   select * into r from public.agent03_messages where provider=p_provider and provider_id=p_provider_id;
   if r.conversation_id<>c.id or r.direction<>'inbound' or r.body<>p_body then raise exception 'provider identifier conflict'; end if;
 end if;
 if p_opt_out is true then
   insert into public.agent03_optouts(channel,contact_normalized) select channel,lower(contact) from public.agent02_leads where id=c.lead_id on conflict do nothing;
   update public.agent02_leads set opted_out=true where (channel,lower(contact)) in (select channel,contact_normalized from public.agent03_optouts);
 end if;
 return r;
end $$;
revoke all on function public.agent03_record_provider_reply(uuid,text,text,text,timestamptz,boolean) from public,anon,authenticated;
grant execute on function public.agent03_record_provider_reply(uuid,text,text,text,timestamptz,boolean) to service_role;
