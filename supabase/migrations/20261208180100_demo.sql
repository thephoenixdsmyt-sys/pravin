begin;
create function app_private.demo(op text,p jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); me uuid:=app_private.actor(); w app_private.workspaces; i int; j int; pid uuid; cat text;
 names text[]:=array['Arjun','Priya','Karthik','Meera','Suresh'];
 roles text[]:=array['Student','Household','Business','Artist','Recycler'];
 titles text[]:=array['Plywood offcuts','Aluminium sheet pieces','Stackable containers','Unused drawing paper','Moving and storage boxes','Wired computer keyboards','Reusable glass bottles','Workshop storage shelf','Cotton fabric remnants','Assorted PVC offcuts'];
 cats text[]:=array['Wood','Metal','Plastic','Paper','Cardboard','Electronics','Glass','Furniture','Textiles','Construction leftovers'];
 photos text[]:=array['wood','metal','plastic','paper','paper','electronics','glass','furniture','textile','plastic'];
 cities text[]:=array['Tambaram','Velachery','Guindy','Adyar','Porur','Anna Nagar','Chromepet','T. Nagar','Pallavaram','Perungudi'];
begin
 if u is null or not coalesce((auth.jwt()->>'is_anonymous')::boolean,false) then raise exception 'Use a dedicated browser session for demo access'; end if;
 if op='reset' then
  update app_private.workspaces set expires_at=now() where creator=u and id=app_private.workspace();
  if not found then raise exception 'Only the host can close the demo workspace'; end if;
  return 'true'::jsonb;
 end if;
 if op not in ('create','lookup','join') then raise exception 'Unknown demo action'; end if;
 perform pg_advisory_xact_lock(hashtextextended(u::text,0));
 if (select count(*) from app_private.command_log where user_id=u and command='demo_'||op and created_at>now()-interval '1 hour') >= (case when op='create' then 3 else 60 end) then
  raise exception 'Too many requests. Try again later';
 end if;
 insert into app_private.command_log(user_id,command) values(u,'demo_'||op);
 if op='create' then
  if me is not null then raise exception 'Leave your current workspace first'; end if;
  select * into w from app_private.workspaces where creator=u and expires_at>now() limit 1;
  if not found then
   insert into app_private.workspaces(creator) values(u) returning * into w;
   for i in 1..5 loop
    insert into public.profiles(workspace_id,display_name,city,category,bio) values(w.id,names[i],cities[i],roles[i],'Fictional ReScrap demo profile') returning id into pid;
    insert into app_private.demo_slots values(w.id,i,pid);
    for j in 1..10 loop
     cat:=cats[j];
     insert into public.listings(seller_id,workspace_id,title,description,category,condition,quantity,unit,pricing,price,city,availability,status,sample_image)
     values(pid,w.id,titles[j],format('A batch of %s from %s. Message the seller to arrange a pickup.',lower(titles[j]),cities[1+mod(j+i-2,10)]),
      cat,(array['Good','Fair','Like new'])[1+mod(j+i,3)],j+i,case when j in (1,2) then 'kg' else 'pieces' end,
      (array['free','fixed','negotiable'])[1+mod(j+i,3)],case when mod(j+i,3)=0 then 0 else (j+i)*5000 end,cities[1+mod(j+i-2,10)],
      'Weekday evenings by arrangement','available',photos[j]);
    end loop;
   end loop;
  end if;
 else
  select * into w from app_private.workspaces where code=upper(btrim(p->>'code')) and expires_at>now() for update;
  if not found then return jsonb_build_object('missing',true); end if;
 end if;
 if op='join' then
  select profile_id into pid from app_private.demo_slots where workspace_id=w.id and slot=(p->>'slot')::int;
  if pid is null or (me is not null and me<>pid) or exists(select 1 from app_private.identities where profile_id=pid and user_id<>u) then
   raise exception 'This profile is unavailable';
  end if;
  delete from app_private.identities where user_id=u and profile_id<>pid;
  insert into app_private.identities(user_id,profile_id) values(u,pid) on conflict(user_id) do nothing;
 end if;
 return jsonb_build_object('code',w.code,'expires_at',w.expires_at,'host',w.creator=u,'slots',
  (select jsonb_agg(jsonb_build_object('slot',s.slot,'name',pr.display_name,'category',pr.category,'available',x.user_id is null or x.user_id=u) order by s.slot)
   from app_private.demo_slots s join public.profiles pr on pr.id=s.profile_id left join app_private.identities x on x.profile_id=s.profile_id where s.workspace_id=w.id));
end $$;
create function public.rescrap_demo(op text,p jsonb default '{}') returns jsonb language sql set search_path='' as $$ select app_private.demo(op,p) $$;
revoke execute on function app_private.demo(text,jsonb),public.rescrap_demo(text,jsonb) from public,anon,authenticated;
grant execute on function app_private.demo(text,jsonb),public.rescrap_demo(text,jsonb) to authenticated;
commit;
