begin;
insert into alusathi_private.agent_config values(true,encode(sha256(convert_to('test','UTF8')),'hex')) on conflict(singleton) do update set key_hash=excluded.key_hash;
do $$
declare
  lot_key uuid:=gen_random_uuid();
  farmer uuid:=gen_random_uuid();
  params jsonb:=jsonb_build_object('id',lot_key,'owner','browser','client','test','account',farmer,'terms','{}'::jsonb,'lot','{"quantityKg":100}'::jsonb,'photos','[]'::jsonb);
  run uuid;
  reply jsonb;
begin
  assert public.alusathi_agent_store('test','put',params)='200'::jsonb;
  run:=(select run_id from alusathi_private.agent_lots where id=lot_key);
  update alusathi_private.agent_lots set state='{"offer":{"quantityKg":40,"priceKg":21},"stage":"followup","status":"needs_approval"}',
    history=jsonb_build_array(jsonb_build_object('run_id',run,'body','saved reply')) where id=lot_key;
  assert jsonb_array_length(public.alusathi_agent_store('test','offers',params))=1;
  assert public.alusathi_agent_store('test','offers',params-'account')='[]'::jsonb;
  assert public.alusathi_agent_store('test','offers',params||jsonb_build_object('account',gen_random_uuid()))='[]'::jsonb;
  reply:=params||jsonb_build_object('id',run,'decision','discuss');
  assert public.alusathi_agent_store('test','decision',reply-'account')='404'::jsonb;
  assert public.alusathi_agent_store('test','decision',reply)='200'::jsonb;
  assert public.alusathi_agent_store('test','put',params)='200'::jsonb;
  assert (select run_id from alusathi_private.agent_lots where id=lot_key)=run;
  assert public.alusathi_agent_store('test','put',jsonb_set(params,'{lot,quantityKg}','200'))='200'::jsonb;
  assert public.alusathi_agent_store('test','offers',params)='[]'::jsonb;
  assert public.alusathi_agent_store('test','decision',reply)='404'::jsonb;
  assert (public.alusathi_agent_store('test','snapshot','{}')->'runs') @> jsonb_build_array(jsonb_build_object('id',run,'status','archived','decision','discuss'));
  assert (public.alusathi_agent_store('test','snapshot','{}')->'events') @> '[{"body":"saved reply"}]'::jsonb;
  assert public.alusathi_agent_store('test','delete',params)='200'::jsonb;
end $$;
rollback;
