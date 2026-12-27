-- Operator step after migrations and worker rollout. Require exactly one existing active job.
do $install$
declare job bigint;
begin
  select jobid into strict job from cron.job
    where active and command like '%https://alusathi-fieldwatch.vercel.app/api/agent-tick%';
  if not exists(select from vault.decrypted_secrets
      where name='alusathi_scheduler_secret' and length(decrypted_secret)>0)
    then raise exception 'Missing scheduler credential'; end if;
  perform cron.alter_job(job, schedule := '*/5 * * * *', command := $tick$
    select net.http_post(
      url := 'https://alusathi-fieldwatch.vercel.app/api/agent-tick',
      headers := jsonb_build_object('Content-Type','application/json','Authorization','Bearer '||
        (select decrypted_secret from vault.decrypted_secrets where name='alusathi_scheduler_secret')),
      body := '{}'::jsonb, timeout_milliseconds := 50000
    ) where alusathi_private.agent_tick_due();
  $tick$);
end $install$;
