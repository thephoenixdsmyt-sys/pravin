begin;

revoke execute on function public.rescrap_demo(text, jsonb),
  app_private.demo(text, jsonb) from public, anon, authenticated;

update app_private.workspaces
set expires_at = now()
where expires_at > now();

commit;
