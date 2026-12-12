\set ON_ERROR_STOP on
begin;
insert into auth.users(id) values ('00000000-0000-0000-0000-000000000011'),('00000000-0000-0000-0000-000000000012'),('00000000-0000-0000-0000-000000000013');
insert into public.agent03_operators(user_id) values ('00000000-0000-0000-0000-000000000013');
insert into public.market_lots(id,seller_id,variety,quantity_kg,district,ready_date,published) values ('10000000-0000-0000-0000-000000000011','00000000-0000-0000-0000-000000000011','Potato',100,'Rangpur',current_date,true);
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000012',true);
do $$ begin
 begin perform public.agent02_record_lead('10000000-0000-0000-0000-000000000011','https://example.test','Buyer','email','a@example.test','Potato',now()); raise exception 'non-operator imported lead'; exception when raise_exception then if sqlerrm <> 'not allowed' then raise; end if; end;
end $$;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000013',true);
select (public.agent02_record_lead('10000000-0000-0000-0000-000000000011','https://example.test','Buyer','email','a@example.test','Potato',now())).id as lead_id \gset
select (public.agent03_create_conversation('10000000-0000-0000-0000-000000000011',:'lead_id')).id as conv_id \gset
select (public.agent03_save_draft(:'conv_id','প্রথম খসড়া')).id as draft_id \gset
select (public.agent03_save_draft(:'conv_id','নতুন খসড়া')).id as newer_id \gset
select set_config('test.old_draft', :'draft_id',true);
do $$ begin
 begin perform public.agent03_approve_draft(current_setting('test.old_draft')::uuid,'permission evidence',true); raise exception 'old version approved'; exception when raise_exception then if sqlerrm <> 'draft changed' then raise; end if; end;
end $$;
select (public.agent03_approve_draft(:'newer_id','permission evidence',true)).id;
reset role;
insert into public.agent03_send_attempts(draft_id,status,provider,provider_id)
values (:'newer_id','sending','fixture','out-1');
do $$ begin if exists(select 1 from public.agent03_messages) then raise exception 'unaccepted draft visible'; end if; end $$;
update public.agent03_send_attempts set status='accepted' where provider_id='out-1';
update public.agent03_send_attempts set status='delivered' where provider_id='out-1';
insert into public.agent03_messages(id,conversation_id,direction,provider,provider_id,body,received_at) values ('20000000-0000-0000-0000-000000000011',:'conv_id','inbound','fixture','fake-reply','500 kg',now());
set local role authenticated;
do $$ begin
 if public.agent03_reply_context('20000000-0000-0000-0000-000000000011')->'messages'->0->>'body' is distinct from '500 kg' then
   raise exception 'operator context unavailable';
 end if;
end $$;
select (public.agent03_review_offer('20000000-0000-0000-0000-000000000011','{"interest":"interested","optOut":false,"quantityKg":50}')).id as offer_id \gset
select set_config('test.offer_id', :'offer_id',true);
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000012',true);
do $$ begin
 if public.agent03_reply_context('20000000-0000-0000-0000-000000000011') is not null then raise exception 'context disclosed'; end if;
 if exists(select 1 from public.agent03_farmer_messages()) then raise exception 'unrelated farmer saw thread'; end if;
 if exists(select 1 from public.agent03_offers) then raise exception 'unrelated farmer saw offer'; end if;
 begin perform public.agent03_farmer_decide(current_setting('test.offer_id')::uuid,'discuss'); raise exception 'unrelated farmer decided'; exception when raise_exception then if sqlerrm <> 'not allowed' then raise; end if; end;
end $$;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000011',true);
do $$ begin
 if (select count(*) from public.agent03_farmer_messages())<>2 then raise exception 'missing or duplicated messages'; end if;
 if (select direction from public.agent03_farmer_messages(null,1))<>'inbound' then raise exception 'incorrect order'; end if;
end $$;
do $$ begin if (select count(*) from public.agent03_farmer_offers())<>1 then raise exception 'owner cannot see offer'; end if; end $$;
select (public.agent03_farmer_decide(:'offer_id','discuss')).decision;
rollback;
