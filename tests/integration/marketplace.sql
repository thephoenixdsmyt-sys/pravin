-- Run on a disposable PostgreSQL database after the Supabase stand-ins and migrations.
do $$
declare seller uuid:=gen_random_uuid(); buyer uuid:=gen_random_uuid(); third uuid:=gen_random_uuid();
 demo_a uuid:=gen_random_uuid(); demo_b uuid:=gen_random_uuid();
 seller_pid uuid; listing_id uuid; cid uuid; rid uuid:=gen_random_uuid(); xid uuid; proposal uuid;
 message_id uuid:=gen_random_uuid(); demo jsonb; code_a text; code_b text; seen int; constrained bool; rls bool;
begin
 insert into auth.users(id,is_anonymous,raw_user_meta_data) values
  (seller,false,'{"name":"Seller","city":"Chennai"}'),(buyer,false,'{"name":"Buyer","city":"Chennai"}'),
  (third,false,'{"name":"Third","city":"Chennai"}'),(demo_a,true,'{}'),(demo_b,true,'{}');
 execute 'set local role authenticated';
 rls:=row_security_active('public.messages');
 perform set_config('request.jwt.claim.sub',seller::text,true);
 perform set_config('request.jwt.claims','{"is_anonymous":false}',true);
 seller_pid:=(public.rescrap_market('context')->>'profile_id')::uuid;
 if seller_pid is null then raise exception 'TEST: signup profile missing'; end if;
 insert into storage.objects(bucket_id,name) values('rescrap-listings',seller_pid||'/wood.webp');
 listing_id:=(public.rescrap_market('listing_save',jsonb_build_object(
 'title','Wood scraps','description','Dry timber for craft projects','condition','Good','quantity',3,'unit','kg',
 'category','Wood','pricing','negotiable','price',10000,'city','Chennai','availability','Evening',
 'instructions','Private note','images',jsonb_build_array(seller_pid||'/wood.webp'),'status','available'))#>>'{}')::uuid;
 perform set_config('request.jwt.claim.sub',buyer::text,true);
 cid:=(public.rescrap_market('conversation',jsonb_build_object('id',listing_id))#>>'{}')::uuid;
 perform public.rescrap_market('message',jsonb_build_object('id',message_id,'conversation',cid,'body','Hi'));
 perform public.rescrap_market('message',jsonb_build_object('id',message_id,'conversation',cid,'body','Hi'));
 select count(*) into seen from public.messages where id=message_id;
 if seen<>1 then raise exception 'TEST: message retry created duplicates'; end if;
 perform public.rescrap_exchange('offer',jsonb_build_object('id',rid,'conversation',cid,'price',9000));
 perform set_config('request.jwt.claim.sub',third::text,true);
 if app_private.member(cid) or (rls and exists(select 1 from public.messages where id=message_id)) then raise exception 'TEST: unauthorized message read'; end if;
 constrained:=false;
 begin
  perform public.rescrap_insights('overview');
 exception when raise_exception then constrained:=true;
 end;
 if not constrained then raise exception 'TEST: unauthorized admin'; end if;
 perform set_config('request.jwt.claim.sub',seller::text,true);
 if not exists(select 1 from public.messages where id=message_id) then raise exception 'TEST: seller missing message'; end if;
 xid:=(public.rescrap_exchange('offer_action',jsonb_build_object('id',rid,'conversation',cid,'action','accepted'))#>>'{}')::uuid;
 if xid<>(public.rescrap_exchange('offer_action',jsonb_build_object('id',rid,'conversation',cid,'action','accepted'))#>>'{}')::uuid then raise exception 'TEST: offer retry mismatch'; end if;
 perform public.rescrap_exchange('pickup',jsonb_build_object('id',xid,'time',now()+interval '1 day','address','Chennai workshop'));
 select id into proposal from public.pickup_proposals where transaction_id=xid;
 perform set_config('request.jwt.claim.sub',third::text,true);
 if app_private.transaction_member(xid) or (rls and exists(select 1 from public.pickup_proposals where transaction_id=xid)) then raise exception 'TEST: pickup leaked'; end if;
 perform set_config('request.jwt.claim.sub',buyer::text,true);
 perform public.rescrap_exchange('pickup_accept',jsonb_build_object('id',xid,'proposal',proposal));
 -- Advance the stored appointment in this fixture. Application users cannot write it directly.
 execute 'reset role';
 update public.pickup_proposals set scheduled_at=now()-interval '1 minute' where id=proposal;
 execute 'set local role authenticated';
 rls:=row_security_active('public.messages');
 perform public.rescrap_exchange('collect',jsonb_build_object('id',xid));
 if not exists(select 1 from public.transactions where id=xid and status='awaiting completion') then raise exception 'TEST: completed before both confirmed'; end if;
 perform set_config('request.jwt.claim.sub',seller::text,true);
 perform public.rescrap_exchange('collect',jsonb_build_object('id',xid));
 if not exists(select 1 from public.transactions where id=xid and status='completed') then raise exception 'TEST: completion missing'; end if;
 perform public.rescrap_exchange('review',jsonb_build_object('id',xid,'rating',5,'body','Timely pickup'));
 if (public.rescrap_insights('impact')->>'kg')::numeric<>3 then raise exception 'TEST: impact weight incorrect'; end if;
 perform set_config('request.jwt.claims','{"is_anonymous":true}',true);
 perform set_config('request.jwt.claim.sub',demo_a::text,true);
 if app_private.profile_visible(seller_pid) or (rls and exists(select 1 from public.profiles where id=seller_pid)) then raise exception 'TEST: unjoined demo can see a real user'; end if;
 demo:=public.rescrap_demo('create');code_a:=demo->>'code';
 perform public.rescrap_demo('join',jsonb_build_object('code',code_a,'slot',1));
 if (select count(*) from public.listings l where app_private.in_scope(l.workspace_id))<>50 then raise exception 'TEST: demo fixture or scope incorrect'; end if;
 perform set_config('request.jwt.claim.sub',demo_b::text,true);
 demo:=public.rescrap_demo('create');code_b:=demo->>'code';
 if code_a=code_b or exists(select 1 from public.listings l where app_private.in_scope(l.workspace_id)) then raise exception 'TEST: unjoined scope incorrect'; end if;
 perform public.rescrap_demo('join',jsonb_build_object('code',code_b,'slot',2));
 if (select count(*) from public.listings l where app_private.in_scope(l.workspace_id))<>50 or (rls and (select count(*) from public.listings)<>50) then raise exception 'TEST: cross-workspace data leaked'; end if;
 if not rls then raise warning 'Standalone mode bypasses row-level security. Authorization helpers only were verified.'; end if;
 execute 'reset role';
 raise warning 'RESCRAP SQL INTEGRATION PASSED';
end $$;

