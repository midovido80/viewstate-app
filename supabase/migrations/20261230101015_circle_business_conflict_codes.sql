-- Domain conflicts are HTTP 409, never serialization failures to be replayed.
-- Preserve each current function body, signature, SECURITY DEFINER and ACL.
do $$
declare routine regprocedure; definition text;
begin
  foreach routine in array array[
    'viewstate_circle.vs_circle_publish(uuid,text,bigint,uuid,jsonb,boolean)'::regprocedure,
    'public.vs_circle_publish(uuid,text,bigint,uuid,jsonb,boolean)'::regprocedure,
    'public.vs_circle_set_cover(uuid,text,text,boolean)'::regprocedure,
    'public.vs_circle_publish_photos(uuid,text,bigint,uuid,jsonb,jsonb,boolean)'::regprocedure
  ] loop
    definition := pg_get_functiondef(routine);
    definition := replace(definition, 'errcode=''40001''', 'errcode=''PT409''');
    execute definition;
  end loop;
end $$;
