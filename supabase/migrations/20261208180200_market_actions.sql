begin;
create function app_private.market(op text,p jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare me uuid:=app_private.actor(); ws uuid:=app_private.workspace(); target uuid:=(p->>'id')::uuid; l public.listings; c public.conversations;
 desired text:=p->>'status'; kind text:=p->>'type'; media text:=nullif(p->>'avatar',''); pics text[]; result uuid;
begin
 if op='context' then
  return jsonb_build_object('profile_id',me,'workspace_id',ws,'admin',app_private.is_admin(),
   'code',(select code from app_private.workspaces where id=ws),'host',exists(select 1 from app_private.workspaces where id=ws and creator=auth.uid()),
   'preferences',coalesce((select to_jsonb(x)-'profile_id' from app_private.preferences x where profile_id=me),'{}'),
   'blocks',coalesce((select jsonb_agg(blocked_id) from app_private.blocks where owner_id=me),'[]'));
 end if;
 if me is null then raise exception 'Sign in with an active profile'; end if;
 if op in ('listing_save','report','conversation','message') then
  perform pg_advisory_xact_lock(hashtextextended(auth.uid()::text||op,0));
  if (select count(*) from app_private.command_log where user_id=auth.uid() and command=op and created_at>now()-interval '1 minute')
   >= (case op when 'message' then 40 when 'report' then 5 else 20 end) then raise exception 'Too many requests. Try again in a minute'; end if;
  insert into app_private.command_log(user_id,command) values(auth.uid(),op);
 end if;
 case op
 when 'profile' then
  if p ? 'avatar' and media is not null and (split_part(media,'/',1)<>me::text or not exists(select 1 from storage.objects where bucket_id='rescrap-avatars' and name=media)) then raise exception 'Invalid profile image'; end if;
  update public.profiles set display_name=btrim(p->>'name'),city=btrim(p->>'city'),bio=btrim(p->>'bio'),
   category=case when p->>'category' in ('Individual','Student','Household','Business','Artist','Recycler') then p->>'category' else category end,
   avatar=case when p ? 'avatar' then media else avatar end where id=me;
 when 'preferences' then
  insert into app_private.preferences values(me,(p->>'notifications')::boolean,(p->>'public_profile')::boolean)
   on conflict(profile_id) do update set notifications=excluded.notifications,public_profile=excluded.public_profile;
 when 'block' then
  if target=me or not exists(select 1 from public.profiles where id=target and workspace_id is not distinct from ws) then raise exception 'Member unavailable'; end if;
  if (p->>'enabled')::boolean then insert into app_private.blocks values(me,target) on conflict do nothing;
  else delete from app_private.blocks where owner_id=me and blocked_id=target; end if;
 when 'listing_save' then
  target:=coalesce(target,gen_random_uuid());
  select * into l from public.listings where id=target for update;
  if found and (l.seller_id<>me or l.status not in ('available','paused','draft')) then raise exception 'Listing cannot be edited'; end if;
  if desired is null or desired not in ('available','paused','draft') or (l.id is null and desired='paused') or (l.status in ('available','paused') and desired='draft') then raise exception 'Invalid listing status'; end if;
  select coalesce(array_agg(x),'{}') into pics from jsonb_array_elements_text(coalesce(p->'images','[]')) x;
  if cardinality(pics)>6 or exists(select 1 from unnest(pics) x where split_part(x,'/',1)<>me::text or not exists(select 1 from storage.objects where bucket_id='rescrap-listings' and name=x)) then raise exception 'Invalid listing images'; end if;
  if desired='available' and cardinality(pics)=0 and l.sample_image is null then raise exception 'Add a photograph to publish'; end if;
  if not exists(select 1 from public.categories where name=p->>'category' and (active or name=l.category)) then raise exception 'Choose an active category'; end if;
  if l.id is not null and (l.price is distinct from (p->>'price')::int or l.pricing is distinct from p->>'pricing' or l.quantity is distinct from (p->>'quantity')::numeric or l.unit is distinct from p->>'unit') then
   update public.offers o set status='expired' from public.conversations r where r.id=o.conversation_id and r.listing_id=target and o.status='pending';
  end if;
  insert into public.listings(id,seller_id,workspace_id,title,description,category,condition,quantity,unit,pricing,price,city,availability,images,status)
  values(target,me,ws,btrim(p->>'title'),btrim(p->>'description'),p->>'category',p->>'condition',(p->>'quantity')::numeric,p->>'unit',p->>'pricing',(p->>'price')::int,btrim(p->>'city'),coalesce(btrim(p->>'availability'),''),pics,desired)
  on conflict(id) do update set title=excluded.title,description=excluded.description,category=excluded.category,condition=excluded.condition,
   quantity=excluded.quantity,unit=excluded.unit,pricing=excluded.pricing,price=excluded.price,city=excluded.city,availability=excluded.availability,images=excluded.images,status=excluded.status,updated_at=now();
  insert into app_private.listing_notes values(target,coalesce(btrim(p->>'instructions'),'')) on conflict(listing_id) do update set instructions=excluded.instructions;
  return to_jsonb(target);
 when 'listing_notes','listing_status' then
  select * into l from public.listings where id=target and seller_id=me for update;
  if not found then raise exception 'Listing unavailable'; end if;
  if op='listing_notes' then return to_jsonb(coalesce((select instructions from app_private.listing_notes where listing_id=target),'')); end if;
  if desired='delete' and l.status='draft' and not exists(select 1 from public.conversations where listing_id=target) then
   delete from public.listings where id=target;
  elsif (desired='paused' and l.status='available') or
   (desired='available' and l.status='paused' and exists(select 1 from public.categories where name=l.category and active) and (cardinality(l.images)>0 or l.sample_image is not null)) or
   (desired='archived' and l.status in ('available','paused','draft','completed')) then
   update public.listings set status=desired,updated_at=now() where id=target;
   if desired='archived' then update public.offers o set status='expired' from public.conversations r where r.id=o.conversation_id and r.listing_id=target and o.status='pending'; end if;
  else raise exception 'Invalid listing status change'; end if;
 when 'favourite' then
  if (p->>'saved')::boolean then
   if not exists(select 1 from public.listings where id=target and workspace_id is not distinct from ws and status in ('available','reserved')) then raise exception 'Listing unavailable'; end if;
   insert into public.favourites(profile_id,listing_id) values(me,target) on conflict do nothing;
  else delete from public.favourites where profile_id=me and listing_id=target; end if;
 when 'conversation' then
  select * into l from public.listings where id=target and workspace_id is not distinct from ws for update;
  if not found or l.seller_id=me or app_private.blocked(me,l.seller_id) then raise exception 'Conversation unavailable'; end if;
  select id into result from public.conversations where listing_id=target and buyer_id=me;
  if result is not null then return to_jsonb(result); end if;
  if l.status<>'available' then raise exception 'Listing unavailable'; end if;
  insert into public.conversations(listing_id,buyer_id,seller_id) values(target,me,l.seller_id) returning id into result;
  return to_jsonb(result);
 when 'message','read' then
  select * into c from public.conversations where id=(p->>'conversation')::uuid and app_private.member(id);
  if not found then raise exception 'Conversation unavailable'; end if;
  if op='read' then
   update public.conversations set buyer_read_at=greatest(buyer_read_at,least((p->>'through')::timestamptz,now())) where id=c.id and me=buyer_id and (buyer_read_at is null or buyer_read_at<(p->>'through')::timestamptz);
   update public.conversations set seller_read_at=greatest(seller_read_at,least((p->>'through')::timestamptz,now())) where id=c.id and me=seller_id and (seller_read_at is null or seller_read_at<(p->>'through')::timestamptz);
  else
   media:=nullif(p->>'attachment','');
   if media is not null and (split_part(media,'/',1)<>me::text or split_part(media,'/',2)<>c.id::text or not exists(select 1 from storage.objects where bucket_id='rescrap-chat' and name=media)) then raise exception 'Invalid attachment'; end if;
   insert into public.messages(id,conversation_id,sender_id,body,attachment) values(target,c.id,me,coalesce(btrim(p->>'body'),''),media) on conflict(id) do nothing returning id into result;
   if result is not null then perform app_private.notify(case when me=c.buyer_id then c.seller_id else c.buyer_id end,'message','New message','/messages/'||c.id,'message:'||result); end if;
   if not exists(select 1 from public.messages where id=target and conversation_id=c.id and sender_id=me) then raise exception 'Message identifier conflict'; end if;
  end if;
 when 'notification_read' then
  update public.notifications set read_at=now() where profile_id=me and read_at is null and (target is null or id=target);
 when 'report' then
  if not coalesce(case kind
   when 'listing' then exists(select 1 from public.listings where id=target and seller_id<>me and workspace_id is not distinct from ws and status in ('available','reserved'))
   when 'profile' then target<>me and app_private.profile_visible(target) and exists(select 1 from public.profiles where id=target and workspace_id is not distinct from ws)
   when 'conversation' then exists(select 1 from public.conversations where id=target and me in(buyer_id,seller_id))
   else false end,false) then raise exception 'This record is unavailable for reporting'; end if;
  insert into public.reports(reporter_id,target_type,target_id,reason) values(me,kind,target,btrim(p->>'reason'));
 else raise exception 'Unknown marketplace action';
 end case;
 return 'true'::jsonb;
end $$;
create function public.rescrap_market(op text,p jsonb default '{}') returns jsonb language sql set search_path='' as $$ select app_private.market(op,p) $$;
revoke execute on function app_private.market(text,jsonb),public.rescrap_market(text,jsonb) from public,anon,authenticated;
grant execute on function app_private.market(text,jsonb),public.rescrap_market(text,jsonb) to authenticated;
commit;
