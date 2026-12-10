begin;
create function app_private.in_scope(wanted uuid) returns boolean language sql stable security definer set search_path='' as $$
 select case when coalesce((auth.jwt()->>'is_anonymous')::boolean,false)
  then wanted is not null and wanted=(select app_private.workspace()) else wanted is null end
$$;
revoke execute on function app_private.in_scope(uuid) from public,anon,authenticated;
grant execute on function app_private.in_scope(uuid) to anon,authenticated;
create or replace function app_private.profile_visible(pid uuid) returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.profiles p left join app_private.preferences s on s.profile_id=p.id where p.id=pid and
 ((select app_private.is_admin()) or (app_private.in_scope(p.workspace_id) and
 (p.id=(select app_private.actor()) or coalesce(s.public_profile,true) or
 exists(select 1 from public.listings l where l.seller_id=p.id and l.status in ('available','reserved')) or
 exists(select 1 from public.conversations c where (p.id=c.buyer_id and c.seller_id=(select app_private.actor())) or (p.id=c.seller_id and c.buyer_id=(select app_private.actor())))))))
$$;
alter policy listings_read on public.listings using(
 (select app_private.is_admin()) or (app_private.in_scope(workspace_id) and
 (seller_id=(select app_private.actor()) or status in ('available','reserved') or
 exists(select 1 from public.conversations c where c.listing_id=listings.id and (select app_private.actor()) in(c.buyer_id,c.seller_id))))
);
create or replace function app_private.can_read_media(bucket text, object_name text) returns boolean language sql stable security definer set search_path='' as $$
 select case bucket
 when 'rescrap-avatars' then exists(select 1 from public.profiles p where p.avatar=object_name and app_private.profile_visible(p.id))
 when 'rescrap-listings' then exists(select 1 from public.listings l where object_name=any(l.images) and
 ((select app_private.is_admin()) or (app_private.in_scope(l.workspace_id) and
 (l.seller_id=(select app_private.actor()) or l.status in ('available','reserved') or
 exists(select 1 from public.conversations c where c.listing_id=l.id and (select app_private.actor()) in(c.buyer_id,c.seller_id))))))
 when 'rescrap-chat' then exists(select 1 from public.messages m where m.attachment=object_name and app_private.member(m.conversation_id))
 else false end
$$;
commit;
