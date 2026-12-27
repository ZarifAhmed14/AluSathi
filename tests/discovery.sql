begin;
insert into alusathi_private.agent_config values(true,encode(sha256(convert_to('test','UTF8')),'hex')) on conflict(singleton) do update set key_hash=excluded.key_hash;
do $$
declare
  buyer uuid:=gen_random_uuid();
  candidates jsonb;
  farmer uuid:=gen_random_uuid();
  lot uuid:=gen_random_uuid();
  run uuid;
  offer uuid:=gen_random_uuid();
  args jsonb:=jsonb_build_object('account',farmer,'id',lot,'owner','test-owner','lot','{"quantityKg":1000}'::jsonb,'client','test','photos','[]'::jsonb,'terms','{}'::jsonb);
  job jsonb;
  change jsonb;
begin
  assert public.alusathi_agent_store('test','put',args)='200'::jsonb;
  run:=(public.alusathi_agent_store('test','progress',args)->>'id')::uuid;
  assert run is not null;
  assert public.alusathi_agent_store('test','progress',args-'account') is null;
  assert public.alusathi_agent_store('test','progress',args-'owner') is null;
  assert public.alusathi_agent_store('test','progress',args||jsonb_build_object('account',gen_random_uuid())) is null;
  job:=public.alusathi_agent_store('test','claim',jsonb_build_object('id',run));
  assert job?'lot';
  assert public.alusathi_agent_store('test','claim',jsonb_build_object('id',run))='409'::jsonb;
  update alusathi_private.agent_lots set updated=now()-interval '3 minutes' where run_id=run;
  job:=public.alusathi_agent_store('test','claim',jsonb_build_object('id',run));
  assert job#>>'{state,attempts}'='2';
  change:=jsonb_build_object('id',run,'expected','running','attempt',1,'events','[]'::jsonb,'state',jsonb_build_object('status','needs_approval','stage','followup','offerId',offer,'offer',jsonb_build_object('offerId',offer,'gross',12600)));
  assert public.alusathi_agent_store('test','update',change)='409'::jsonb;
  assert public.alusathi_agent_store('test','update',change||'{"attempt":2}')='200'::jsonb;
  assert public.alusathi_agent_store('test','offers',args)#>>'{0,offer_id}'=offer::text;
  change:=args||jsonb_build_object('decision','discuss','id',offer);
  assert public.alusathi_agent_store('test','decision',change||jsonb_build_object('account',gen_random_uuid()))='404'::jsonb;
  assert public.alusathi_agent_store('test','decision',change||jsonb_build_object('id',run))='404'::jsonb;
  assert public.alusathi_agent_store('test','decision',change)='200'::jsonb;
  assert public.alusathi_agent_store('test','put',jsonb_set(args,'{lot,quantityKg}','900'))='200'::jsonb;
  assert public.alusathi_agent_store('test','decision',change)='404'::jsonb;
  run:=(public.alusathi_agent_store('test','progress',args)->>'id')::uuid;
  insert into alusathi_private.buyer_requests(id,owner_hash,due,payload) values
    (buyer,'fixture',current_date+10,jsonb_build_object('id',buyer,'contact','{"phone":"00000000000","name":"Fixture"}'::jsonb));
  candidates:=public.alusathi_agent_store('test','sources',jsonb_build_object('ready',current_date));
  assert candidates#>>'{0,contact,name}'='Fixture' and candidates#>>'{0,contact,phone}' is null;
  update alusathi_private.agent_lots set state=jsonb_build_object('status','needs_approval','stage','outreach',
    'leads',jsonb_build_array(jsonb_build_object('requestId',buyer,'updated',candidates#>>'{0,updated}'))) where run_id=run;
  change:=jsonb_build_object('id',run,'expected','needs_approval','revision',0,'events','[]'::jsonb,'state','{"status":"sending"}'::jsonb);
  update alusathi_private.buyer_requests set updated=now()+interval '1 second' where id=buyer;
  assert public.alusathi_agent_store('test','update',change)='409'::jsonb;
  delete from alusathi_private.buyer_requests where id=buyer;
  assert public.alusathi_agent_store('test','update',change)='409'::jsonb;
  assert public.alusathi_agent_store('test','delete',args)='200'::jsonb;
  assert public.alusathi_agent_store('test','progress',args) is null;
end $$;
rollback;
