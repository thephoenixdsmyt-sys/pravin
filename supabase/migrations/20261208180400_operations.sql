begin;
create function app_private.insights(op text,p jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare me uuid:=app_private.actor(); ws uuid:=app_private.workspace(); target uuid:=(p->>'id')::uuid; result jsonb; t public.transactions; c public.conversations;
begin
 if me is null then raise exception 'Sign in with an active profile'; end if;
 if op='dashboard' then
  return jsonb_build_object(
   'listings',(select count(*) from public.listings where seller_id=me and status='available'),
   'received',(select count(*) from public.offers o join public.conversations r on r.id=o.conversation_id where me in(r.buyer_id,r.seller_id) and o.proposer_id<>me and o.status='pending'),
   'sent',(select count(*) from public.offers o where o.proposer_id=me and o.status='pending'),
   'unread',(select count(*) from public.messages m join public.conversations r on r.id=m.conversation_id
    where me in(r.buyer_id,r.seller_id) and m.sender_id<>me and not app_private.blocked(r.buyer_id,r.seller_id)
    and m.created_at>coalesce(case when me=r.buyer_id then r.buyer_read_at else r.seller_read_at end,'-infinity')),
   'pickups',(select count(*) from public.pickup_proposals q join public.transactions x on x.id=q.transaction_id join public.conversations r on r.id=x.conversation_id
    where me in(r.buyer_id,r.seller_id) and q.status='accepted' and q.scheduled_at>now()),
   'exchanges',(select count(*) from public.transactions x join public.conversations r on r.id=x.conversation_id where me in(r.buyer_id,r.seller_id) and x.status='completed'),
   'saved',(select count(*) from public.favourites where profile_id=me)
  );
 elsif op='impact' then
  with complete as (
   select x.price,x.quantity,x.unit,x.completed_at,l.category from public.transactions x join public.listings l on l.id=x.listing_id
   join public.conversations r on r.id=x.conversation_id where x.status='completed' and l.workspace_id is not distinct from ws
   and (coalesce((p->>'community')::bool,false) or me in(r.buyer_id,r.seller_id))
  )
  select jsonb_build_object('total',count(*),'free',count(*) filter(where price=0),
   'kg',coalesce(sum(case when unit='kg' then quantity when unit='g' then quantity/1000 end),0),
   'categories',coalesce((select jsonb_agg(to_jsonb(s)) from (select category name,count(*) value from complete group by category order by count(*) desc) s),'[]'),
   'months',coalesce((select jsonb_agg(to_jsonb(s) order by s.name) from (select to_char(completed_at at time zone 'UTC','YYYY-MM') name,count(*) value from complete group by 1 order by 1 desc limit 12) s),'[]'))
  into result from complete;
  return result;
 end if;
 if not app_private.is_admin() then raise exception 'Administrator permission required'; end if;
 case op
 when 'overview' then
  return jsonb_build_object('users',(select count(*) from public.profiles where workspace_id is null),
   'listings',(select count(*) from public.listings where workspace_id is null),
   'available',(select count(*) from public.listings where workspace_id is null and status='available'),
   'reserved',(select count(*) from public.listings where workspace_id is null and status='reserved'),
   'open_reports',(select count(*) from public.reports where status='open'),
   'free',(select count(*) from public.transactions x join public.listings l on l.id=x.listing_id where l.workspace_id is null and x.status='completed' and x.price=0),
   'paid',(select count(*) from public.transactions x join public.listings l on l.id=x.listing_id where l.workspace_id is null and x.status='completed' and x.price>0),
   'active_users',(select count(distinct id) from (select seller_id id from public.listings where workspace_id is null and updated_at>now()-interval '30 days'
    union select m.sender_id from public.messages m join public.profiles pr on pr.id=m.sender_id where pr.workspace_id is null and m.created_at>now()-interval '30 days') s),
   'materials',coalesce((select jsonb_agg(to_jsonb(s)) from (select category name,count(*) value from public.listings where workspace_id is null group by category order by count(*) desc) s),'[]'),
   'workspaces',coalesce((select jsonb_agg(to_jsonb(s)) from (select id,expires_at from app_private.workspaces order by expires_at desc limit 50) s),'[]'));
 when 'users' then
  return coalesce((select jsonb_agg(to_jsonb(s)) from (select pr.id,pr.display_name,pr.city,i.suspended,i.admin
   from public.profiles pr join app_private.identities i on i.profile_id=pr.id where pr.workspace_id is null
   order by pr.created_at desc,pr.id limit 50 offset greatest(0,least(10000,coalesce((p->>'offset')::int,0)))) s),'[]');
 when 'category' then
  insert into public.categories(name,active) values(btrim(p->>'name'),(p->>'active')::bool) on conflict(name) do update set active=excluded.active;
 when 'archive' then
  update public.listings set status='archived',updated_at=now() where id=target and status in ('draft','paused','available');
  if not found then raise exception 'This listing cannot be archived'; end if;
  update public.offers o set status='expired' from public.conversations r where r.id=o.conversation_id and r.listing_id=target and o.status='pending';
 when 'user' then
  update app_private.identities set suspended=(p->>'suspended')::bool where profile_id=target and not admin and target<>me;
  if not found then raise exception 'This profile cannot be moderated'; end if;
  if (p->>'suspended')::bool then update public.listings set status='paused',updated_at=now() where seller_id=target and status='available'; end if;
 when 'report' then
  if p->>'status' not in ('resolved','dismissed') or p->>'status' is null then raise exception 'Invalid report status'; end if;
  update public.reports set status=p->>'status' where id=target and status='open';
  if not found then raise exception 'This report has already been reviewed'; end if;
 when 'dispute' then
  select * into t from public.transactions where id=target and status='disputed' for update;
  if not found then raise exception 'Disputed exchange unavailable'; end if;
  update public.transactions set status='cancelled' where id=target;
  update public.pickup_proposals set status='cancelled' where transaction_id=target and status in ('pending','accepted');
  update public.listings set status='available',updated_at=now() where id=t.listing_id and status='reserved';
  update public.reports set status='resolved' where target_id=target and target_type='transaction' and status='open';
  select * into c from public.conversations where id=t.conversation_id;
  perform app_private.notify(c.buyer_id,'exchange','Dispute resolved and exchange released','/exchanges/'||target,'resolve:'||target);
  perform app_private.notify(c.seller_id,'exchange','Dispute resolved and exchange released','/exchanges/'||target,'resolve:'||target);
 when 'expire_demo' then
  update app_private.workspaces set expires_at=now() where id=target and expires_at>now();
  if not found then raise exception 'This workspace has already expired'; end if;
 else raise exception 'Unknown administration action';
 end case;
 insert into public.audit_logs(actor_id,action,target_id) values(me,op,coalesce(target::text,p->>'name'));
 return 'true'::jsonb;
end $$;
create function public.rescrap_insights(op text,p jsonb default '{}') returns jsonb language sql set search_path='' as $$ select app_private.insights(op,p) $$;
revoke execute on function app_private.insights(text,jsonb),public.rescrap_insights(text,jsonb) from public,anon,authenticated;
grant execute on function app_private.insights(text,jsonb),public.rescrap_insights(text,jsonb) to authenticated;

create function app_private.maintenance() returns void language plpgsql security definer set search_path='' as $$
begin
 insert into public.notifications(profile_id,kind,title,route,dedupe)
 select part.pid,'pickup','Pickup in the next 24 hours','/exchanges/'||x.id,'reminder:'||q.id
 from public.pickup_proposals q join public.transactions x on x.id=q.transaction_id join public.conversations c on c.id=x.conversation_id
 join public.listings l on l.id=x.listing_id left join app_private.workspaces w on w.id=l.workspace_id
 cross join lateral (values(c.buyer_id),(c.seller_id)) part(pid)
 left join app_private.preferences s on s.profile_id=part.pid
 where q.status='accepted' and x.status='pickup confirmed' and q.scheduled_at between now() and now()+interval '24 hours'
 and (l.workspace_id is null or w.expires_at>now()) and coalesce(s.notifications,true) on conflict(profile_id,dedupe) do nothing;
 update public.offers set status='expired' where status='pending' and created_at<now()-interval '7 days';
 delete from app_private.command_log where created_at<now()-interval '1 day';
end $$;
revoke execute on function app_private.maintenance() from public,anon,authenticated;

create function public.rescrap_prepare_delete(target_user uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare me uuid; data jsonb;
begin
 select profile_id into me from app_private.identities where user_id=target_user for update;
 if not found then raise exception 'Account is unavailable'; end if;
 if exists(select 1 from app_private.identities where user_id=target_user and admin) then raise exception 'Remove administrator access before deleting this account'; end if;
 if exists(select 1 from public.transactions t join public.conversations c on c.id=t.conversation_id where me in(c.buyer_id,c.seller_id) and t.status not in ('completed','cancelled')) then
  raise exception 'Resolve all active exchanges before deleting your account';
 end if;
 select coalesce(jsonb_agg(jsonb_build_object('bucket',bucket_id,'name',name)),'[]') into data from storage.objects
 where bucket_id in ('rescrap-avatars','rescrap-listings','rescrap-chat') and split_part(name,'/',1)=me::text;
 update app_private.identities set suspended=true where user_id=target_user;
 update public.profiles set display_name='Deleted member',city='',bio='',avatar=null where id=me;
 insert into app_private.preferences(profile_id,notifications,public_profile) values(me,false,false)
 on conflict(profile_id) do update set notifications=false,public_profile=false;
 update public.listings set status='archived',images='{}' where seller_id=me;
 update public.messages set attachment=null,body=case when length(btrim(body))=0 then 'Attachment removed' else body end where sender_id=me and attachment is not null;
 delete from public.favourites where profile_id=me;
 delete from public.notifications where profile_id=me;
 delete from app_private.blocks where owner_id=me;
 return data;
end $$;
revoke execute on function public.rescrap_prepare_delete(uuid) from public,anon,authenticated;
grant execute on function public.rescrap_prepare_delete(uuid) to service_role;
commit;

