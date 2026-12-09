-- Operator fallback after release:pilot --defer-announcement succeeds.
-- Set published_group from the verified EAS release receipt before running.
do $$
declare
  published_group uuid := null;
  credential text;
  request_id bigint;
begin
  if published_group is null then
    raise exception 'Set the verified published Android update group first';
  end if;
  select decrypted_secret into strict credential
  from vault.decrypted_secrets where name='circle_worker_secret';
  if coalesce(credential,'') = '' then
    raise exception 'The Pilot worker credential is not configured in Vault';
  end if;
  select net.http_post(
    url := 'https://taduvwcajtjpceavlxrc.supabase.co/functions/v1/circle-match-worker',
    headers := jsonb_build_object(
      'Content-Type','application/json',
      'Authorization','Bearer '||credential,
      'x-viewstate-operation','announce-update'
    ),
    body := jsonb_build_object(
      'group',published_group,
      'channel','viewstate-next-pilot',
      'runtime','viewstate-next-android-1'
    ),
    timeout_milliseconds := 15000
  ) into request_id;
  raise notice 'Announcement request ID: %',request_id;
end $$;
