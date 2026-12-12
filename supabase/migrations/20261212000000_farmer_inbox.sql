-- An approval alone never appears in the farmer's conversation.
create function public.agent03_log_outbound() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  if new.status in ('accepted','delivered') and nullif(trim(new.provider),'') is not null
     and nullif(trim(new.provider_id),'') is not null then
    insert into public.agent03_messages(conversation_id,direction,provider,provider_id,body,received_at)
    select d.conversation_id,'outbound',new.provider,new.provider_id,d.body,now()
    from public.agent03_drafts d join public.agent03_approvals a on a.draft_id=d.id
    where d.id=new.draft_id
    on conflict(provider,provider_id) do nothing;
  end if;
  return new;
end $$;
revoke all on function public.agent03_log_outbound() from public;
create trigger agent03_log_outbound after insert or update on public.agent03_send_attempts
for each row execute function public.agent03_log_outbound();

-- Order by arrival even when provider timestamps are delayed.
alter table public.agent03_messages add column inbox_seq bigint generated always as identity;
create index agent03_inbox_thread on public.agent03_messages(conversation_id,inbox_seq desc);
create function public.agent03_farmer_messages(p_before bigint default null, p_limit int default 30)
returns table(seq bigint, thread uuid, business text, variety text, district text,
              direction text, body text, received_at timestamptz)
language sql stable security definer set search_path='' as $$
 select m.inbox_seq,c.id,b.business_name::text,l.variety::text,l.district::text,
        m.direction,m.body,m.received_at
 from public.market_lots l
 join public.agent03_conversations c on c.lot_id=l.id
 join public.agent02_leads b on b.id=c.lead_id and b.lot_id=l.id
 join public.agent03_messages m on m.conversation_id=c.id
 where l.seller_id=auth.uid() and (p_before is null or m.inbox_seq<p_before)
 order by m.inbox_seq desc limit greatest(1,least(p_limit,50))
$$;
revoke all on function public.agent03_farmer_messages(bigint,int) from public,anon;
grant execute on function public.agent03_farmer_messages(bigint,int) to authenticated;

-- Fetch the selected reply, recent context and current listing in one operator read.
-- Keep the selected message reviewable even when outside the recent window.
create function public.agent03_reply_context(p_message uuid)
returns jsonb language sql stable security invoker set search_path='' as $$
  select jsonb_build_object(
    'lot',case when l.published then jsonb_build_object(
      'quantity_kg',l.quantity_kg,'reserved_kg',l.reserved_kg,'asking_price',l.asking_price,
      'district',l.district,'variety',l.variety,'ready_date',l.ready_date) end,
    'messages',(select jsonb_agg(jsonb_build_object('id',r.id,'body',r.body,'direction',r.direction)
                                  order by r.inbox_seq desc)
                from (select m.id,m.body,m.direction,m.inbox_seq
                      from public.agent03_messages m where m.conversation_id=c.id
                      order by (m.id=p_message) desc,m.inbox_seq desc limit 8) r))
  from public.agent03_messages selected
  join public.agent03_conversations c on c.id=selected.conversation_id
  left join public.market_lots l on l.id=c.lot_id
  where selected.id=p_message and selected.direction='inbound' and public.agent03_is_operator()
$$;
revoke all on function public.agent03_reply_context(uuid) from public,anon;
grant execute on function public.agent03_reply_context(uuid) to authenticated;
