begin;
create function app_private.exchange(op text,p jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare me uuid:=app_private.actor(); target uuid:=(p->>'id')::uuid; c public.conversations; l public.listings;
 o public.offers; t public.transactions; q public.pickup_proposals; other uuid; fresh uuid; amt int;
 choice text:=p->>'action'; scheduled timestamptz;
begin
 if me is null then raise exception 'Sign in with an active profile'; end if;
 if op in ('offer','offer_action') then
  select * into c from public.conversations where id=(p->>'conversation')::uuid and app_private.member(id);
  if not found then raise exception 'Conversation unavailable'; end if;
  other:=case when me=c.seller_id then c.buyer_id else c.seller_id end;
  select * into l from public.listings where id=c.listing_id for update;
  if op='offer' then
   if exists(select 1 from public.offers where id=target and proposer_id=me and conversation_id=c.id) then return to_jsonb(target); end if;
   if l.status<>'available' then raise exception 'This listing is no longer available'; end if;
   amt:=coalesce((p->>'price')::int,l.price);
   if (l.pricing<>'negotiable' and amt<>l.price) or (l.pricing='negotiable' and amt<=0) then raise exception 'Invalid offer price'; end if;
   if p->>'parent' is not null then
    select * into o from public.offers where id=(p->>'parent')::uuid and conversation_id=c.id for update;
    if not found or o.status<>'pending' or o.proposer_id=me or l.pricing<>'negotiable' then raise exception 'This offer cannot be countered'; end if;
    update public.offers set status='countered' where id=o.id;
   elsif me<>c.buyer_id then raise exception 'Only the buyer can make the initial request'; end if;
   if exists(select 1 from public.offers where conversation_id=c.id and status='pending') then raise exception 'Respond to the pending offer first'; end if;
   insert into public.offers(id,conversation_id,proposer_id,parent_id,price) values(target,c.id,me,o.id,amt);
   perform app_private.notify(other,'offer',case when o.id is not null then 'Counteroffer received' when p->>'price' is null then 'New item request' else 'New offer received' end,'/messages/'||c.id,'offer:'||target);
   return to_jsonb(target);
  end if;
  select * into o from public.offers where id=target and conversation_id=c.id for update;
  if not found then raise exception 'Offer unavailable'; end if;
  if choice='accepted' and o.status='accepted' and me=c.seller_id then return to_jsonb((select id from public.transactions where offer_id=o.id)); end if;
  if o.status<>'pending' then raise exception 'This offer is no longer pending'; end if;
  if choice='accepted' and me=c.seller_id and o.proposer_id=c.buyer_id and l.status='available' then
   update public.offers set status='accepted' where id=target;
   update public.listings set status='reserved',updated_at=now() where id=l.id;
   insert into public.transactions(listing_id,conversation_id,offer_id,price,quantity,unit,pricing)
   values(l.id,c.id,target,o.price,l.quantity,l.unit,l.pricing) returning id into fresh;
   update public.offers x set status='expired' from public.conversations r where r.id=x.conversation_id and r.listing_id=l.id and x.status='pending';
   perform app_private.notify(other,'reservation','Your offer was accepted','/exchanges/'||fresh,'accepted:'||target);
   return to_jsonb(fresh);
  elsif choice='rejected' and o.proposer_id<>me or choice='withdrawn' and o.proposer_id=me then
   update public.offers set status=choice where id=target;
   perform app_private.notify(other,'offer','Offer '||choice,'/messages/'||c.id,choice||':'||target);
  else raise exception 'This offer action is unavailable'; end if;
  return 'true'::jsonb;
 end if;
 select * into t from public.transactions where id=target and app_private.transaction_member(id) for update;
 if not found then raise exception 'Exchange unavailable'; end if;
 select * into c from public.conversations where id=t.conversation_id;
 other:=case when me=c.seller_id then c.buyer_id else c.seller_id end;
 case op
 when 'pickup' then
  scheduled:=(p->>'time')::timestamptz;
  if t.status not in ('reserved','pickup proposed','pickup confirmed') or scheduled is null or scheduled<=now() then raise exception 'Choose a future pickup time for an active exchange'; end if;
  update public.pickup_proposals set status='superseded' where transaction_id=target and status in ('pending','accepted');
  insert into public.pickup_proposals(transaction_id,proposer_id,scheduled_at,address,instructions)
  values(target,me,scheduled,btrim(p->>'address'),coalesce(nullif(btrim(p->>'instructions'),''),(select instructions from app_private.listing_notes where listing_id=t.listing_id),'')) returning id into fresh;
  update public.transactions set status='pickup proposed' where id=target;
  perform app_private.notify(other,'pickup',case when t.status='reserved' then 'Pickup proposed' else 'Pickup rescheduled' end,'/exchanges/'||target,'pickup:'||fresh);
 when 'pickup_accept' then
  select * into q from public.pickup_proposals where id=(p->>'proposal')::uuid and transaction_id=target for update;
  if not found or t.status<>'pickup proposed' or q.status<>'pending' or q.proposer_id=me or q.scheduled_at<=now() then raise exception 'This pickup proposal is unavailable'; end if;
  update public.pickup_proposals set status='accepted' where id=q.id;
  update public.transactions set status='pickup confirmed' where id=target;
  perform app_private.notify(other,'pickup','Pickup confirmed','/exchanges/'||target,'pickup-confirmed:'||q.id);
 when 'collect' then
  if t.status='completed' then return to_jsonb(target); end if;
  if t.status not in ('pickup confirmed','awaiting completion') then raise exception 'Confirm a pickup first'; end if;
  if not exists(select 1 from public.pickup_proposals where transaction_id=target and status='accepted' and scheduled_at<=now()) then raise exception 'Collection can be confirmed once the pickup time arrives'; end if;
  t.buyer_confirmed:=t.buyer_confirmed or me=c.buyer_id;
  t.seller_confirmed:=t.seller_confirmed or me=c.seller_id;
  choice:=case when t.buyer_confirmed and t.seller_confirmed then 'completed' else 'awaiting completion' end;
  update public.transactions set buyer_confirmed=t.buyer_confirmed,seller_confirmed=t.seller_confirmed,status=choice,
   completed_at=case when choice='completed' then now() end where id=target;
  if choice='completed' then
   update public.listings set status='completed',updated_at=now() where id=t.listing_id;
   perform app_private.notify(me,'exchange','Exchange completed','/exchanges/'||target,'complete:'||target);
   perform app_private.notify(other,'exchange','Exchange completed','/exchanges/'||target,'complete:'||target);
  else perform app_private.notify(other,'exchange','Collection confirmed by the other party','/exchanges/'||target,'collect:'||target||':'||me);
  end if;
 when 'cancel' then
  if t.status='cancelled' then return to_jsonb(target); end if;
  if t.status not in ('reserved','pickup proposed','pickup confirmed') then raise exception 'This exchange cannot be cancelled'; end if;
  update public.pickup_proposals set status='cancelled' where transaction_id=target and status in ('pending','accepted');
  update public.transactions set status='cancelled' where id=target;
  update public.listings set status='available',updated_at=now() where id=t.listing_id and status='reserved';
  perform app_private.notify(other,'exchange','Exchange cancelled','/exchanges/'||target,'cancel:'||target);
 when 'dispute' then
  if t.status not in ('reserved','pickup proposed','pickup confirmed','awaiting completion') then raise exception 'This exchange cannot be disputed'; end if;
  insert into public.reports(reporter_id,target_type,target_id,reason) values(me,'transaction',target,btrim(p->>'reason'));
  update public.transactions set status='disputed' where id=target;
  perform app_private.notify(other,'exchange','Exchange disputed','/exchanges/'||target,'dispute:'||target);
 when 'review' then
  if t.status<>'completed' then raise exception 'Complete the exchange before reviewing'; end if;
  insert into public.reviews(transaction_id,reviewer_id,subject_id,rating,body) values(target,me,other,(p->>'rating')::int,btrim(p->>'body'))
  on conflict(transaction_id,reviewer_id) do nothing returning id into fresh;
  if fresh is not null then perform app_private.notify(other,'review','New exchange review','/profile/'||other,'review:'||fresh); end if;
 else raise exception 'Unknown exchange action';
 end case;
 return 'true'::jsonb;
end $$;
create function public.rescrap_exchange(op text,p jsonb default '{}') returns jsonb language sql set search_path='' as $$ select app_private.exchange(op,p) $$;
revoke execute on function app_private.exchange(text,jsonb),public.rescrap_exchange(text,jsonb) from public,anon,authenticated;
grant execute on function app_private.exchange(text,jsonb),public.rescrap_exchange(text,jsonb) to authenticated;
commit;

