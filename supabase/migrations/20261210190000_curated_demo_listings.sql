begin;
create or replace function app_private.demo(op text,p jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); me uuid:=app_private.actor(); w app_private.workspaces; i int; pid uuid;
 names text[]:=array['Arjun','Priya','Karthik','Meera','Suresh'];
 roles text[]:=array['Student','Household','Business','Artist','Recycler'];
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
    insert into public.listings(seller_id,workspace_id,title,description,category,condition,quantity,unit,pricing,price,city,availability,status,sample_image)
    select pid,w.id,s.title,s.description,s.category,s.condition,s.quantity,s.unit,s.pricing,s.price,cities[i],s.availability,'available',s.sample_image
    from (values
        (1,'Reclaimed timber lengths','Eight dry pine lengths, roughly 60–95 cm long. Nail holes and surface scuffs are visible. Suitable for shelving, jigs or practice cuts.','Wood','Good',8,'pieces','negotiable',45000,'Sat 10 am–1 pm','demo-01'),
        (1,'Used wooden shipping pallets','Three approximately 120 × 80 cm pallets. Boards show wear and one pallet needs a loose board refastened. Bring a vehicle and a second person.','Wood','Fair',3,'pieces','free',0,'Sun 9 am–noon','demo-02'),
        (1,'Small pine wall shelves','Two 60 cm wooden shelves with old screw holes and no wall brackets. Dry and suitable for light storage or a repaint.','Furniture','Good',2,'pieces','fixed',35000,'Weekdays after 6 pm','demo-03'),
        (2,'Medium moving boxes','Ten flattened double-wall boxes, around 45 × 35 × 35 cm. Some have tape marks. Keep them dry and bring rope to bundle them.','Cardboard','Good',10,'boxes','fixed',25000,'Sat 11 am–2 pm','demo-04'),
        (2,'Bundled newspapers','About 5 kg of dry, tied newspapers. No glossy magazines or wet paper. Handy for wrapping, craft work or paper recycling.','Paper','Good',5,'kg','free',0,'Weekdays 5–7 pm','demo-05'),
        (2,'Unused paper plates','One opened pack with 30 clean, unused paper plates. Suitable for craft projects, paint palettes or sorting small materials.','Paper','Like new',30,'pieces','fixed',7500,'Sun 10 am–1 pm','demo-06'),
        (3,'Stackable beverage crates','Four empty rigid plastic crates. Washed and air-dried, with cosmetic scratches. Suitable for workshop storage and sorting.','Plastic','Good',4,'pieces','negotiable',48000,'Sat 9 am–noon','demo-07'),
        (3,'Clear glass tumblers','Six mixed clear tumblers for display or craft projects. No obvious cracks. Bring a box with dividers or wrapping paper.','Glass','Good',6,'pieces','fixed',16000,'Weekdays 4–6 pm','demo-08'),
        (3,'Reusable glass beverage bottles','Twelve rinsed glass bottles with labels still attached. Caps are not included. Bring padded packaging for collection.','Glass','Good',12,'pieces','free',0,'Sun 10 am–noon','demo-09'),
        (4,'Wired USB office keyboards','Two full-size USB keyboards. Key presses checked in a text editor. Expect cosmetic wear and faded lettering on common keys.','Electronics','Good',2,'pieces','fixed',45000,'Sat 2–5 pm','demo-10'),
        (4,'Used LCD office monitor','One 19-inch LCD monitor with a stand and visible scuffs. Includes a power cable. Bring a compatible video cable if you want to test it at pickup.','Electronics','Fair',1,'pieces','negotiable',120000,'Sun 3–5 pm','demo-11'),
        (4,'Ethernet patch cables','Five RJ45 patch cables in mixed lengths from 1 to 3 metres. Connector clips are intact. Useful for a desk or home lab.','Electronics','Good',5,'pieces','fixed',20000,'Weekdays after 6 pm','demo-12'),
        (5,'Clean denim garments for upcycling','Three washed denim garments with worn hems or knees. Enough usable fabric for patches, pouches or small sewing projects.','Textiles','Fair',3,'pieces','free',0,'Sat 10 am–noon','demo-13'),
        (5,'Mixed fabric swatches','Twenty assorted swatches, roughly 10–25 cm across. A mix of colours and textures suited to patchwork or sampling. Fibre blends vary.','Textiles','Good',20,'pieces','fixed',18000,'Sun 11 am–2 pm','demo-14'),
        (5,'Aluminium offcuts by weight','Around 3 kg of clean aluminium offcuts, with an assortment of shapes and sizes. Some edges are sharp. Bring gloves and a sturdy bag.','Metal','Good',3,'kg','negotiable',42000,'Weekdays 4–6 pm','demo-15')
    ) as s(slot,title,description,category,condition,quantity,unit,pricing,price,availability,sample_image)
    where s.slot=i;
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
commit;
