begin;
create schema app_private;
revoke all on schema app_private from public;
grant usage on schema app_private to anon, authenticated;

create table app_private.workspaces (
 id uuid primary key default gen_random_uuid(),
 code text unique not null default upper(replace(gen_random_uuid()::text,'-','')),
 creator uuid not null,
 expires_at timestamptz not null default now()+interval '8 hours'
);
create table public.profiles (
 id uuid primary key default gen_random_uuid(),
 workspace_id uuid references app_private.workspaces on delete cascade,
 display_name text not null check (char_length(display_name) between 1 and 80),
 city text not null default '' check (char_length(city)<=80),
 category text not null default 'Individual',
 bio text not null default '' check (char_length(bio)<=600),
 avatar text,
 created_at timestamptz not null default now(),
 unique(id,workspace_id)
);
create table app_private.identities (
 user_id uuid primary key references auth.users on delete cascade,
 profile_id uuid unique not null references public.profiles on delete cascade,
 admin boolean not null default false,
 suspended boolean not null default false
);
create table app_private.preferences (
 profile_id uuid primary key references public.profiles on delete cascade,
 notifications boolean not null default true,
 public_profile boolean not null default true
);
create table public.categories (
 name text primary key check (char_length(name) between 1 and 60),
 active boolean not null default true
);
insert into public.categories(name) values ('Wood'),('Metal'),('Plastic'),('Paper'),('Cardboard'),('Electronics'),('Glass'),('Furniture'),('Textiles'),('Construction leftovers'),('Craft materials'),('Other reusable materials');
create table public.listings (
 id uuid primary key default gen_random_uuid(),
 seller_id uuid not null references public.profiles on delete cascade,
 workspace_id uuid references app_private.workspaces on delete cascade,
 title text not null check(char_length(title) between 3 and 100),
 description text not null check(char_length(description) between 10 and 2000),
 category text not null references public.categories,
 condition text not null check(condition in ('Like new','Good','Fair','For parts')),
 quantity numeric(12,3) not null check(quantity>0),
 unit text not null check(unit in ('kg','g','pieces','litres','bundles','boxes','other')),
 pricing text not null check(pricing in ('free','fixed','negotiable')),
 price integer not null check((pricing='free' and price=0) or (pricing<>'free' and price between 1 and 100000000)),
 city text not null check(char_length(city) between 2 and 100),
 availability text not null check(char_length(availability)<=160),
 images text[] not null default '{}' check(cardinality(images)<=6),
 sample_image text,
 status text not null default 'draft' check(status in ('draft','available','paused','reserved','completed','archived')),
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 search tsvector generated always as (to_tsvector('simple',title||' '||description)) stored
);
create index listings_search on public.listings using gin(search);
create index listings_feed on public.listings(workspace_id,status,category,created_at desc,id);
create index listings_seller on public.listings(seller_id);
create table app_private.listing_notes (
 listing_id uuid primary key references public.listings on delete cascade,
 instructions text not null check(char_length(instructions)<=500)
);
create table public.favourites (
 profile_id uuid references public.profiles on delete cascade,
 listing_id uuid references public.listings on delete cascade,
 created_at timestamptz not null default now(),
 primary key(profile_id,listing_id)
);
create table app_private.blocks (
 owner_id uuid references public.profiles on delete cascade,
 blocked_id uuid references public.profiles on delete cascade,
 primary key(owner_id,blocked_id)
);
create table public.conversations (
 id uuid primary key default gen_random_uuid(),
 listing_id uuid not null references public.listings on delete cascade,
 buyer_id uuid not null references public.profiles on delete cascade,
 seller_id uuid not null references public.profiles on delete cascade,
 buyer_read_at timestamptz,
 seller_read_at timestamptz,
 created_at timestamptz not null default now(),
 unique(listing_id,buyer_id),
 check (seller_id<>buyer_id)
);
create index conversations_buyer on public.conversations(buyer_id);
create index conversations_seller on public.conversations(seller_id);
create table public.messages (
 id uuid primary key,
 conversation_id uuid not null references public.conversations on delete cascade,
 sender_id uuid not null references public.profiles on delete cascade,
 body text not null check(char_length(body)<=2000),
 attachment text,
 created_at timestamptz not null default clock_timestamp(),
 check(length(btrim(body))>0 or attachment is not null)
);
create index messages_history on public.messages(conversation_id,created_at desc,id);
create table public.offers (
 id uuid primary key,
 conversation_id uuid not null references public.conversations on delete cascade,
 proposer_id uuid not null references public.profiles on delete cascade,
 parent_id uuid references public.offers on delete set null,
 price integer not null check(price between 0 and 100000000),
 status text not null default 'pending' check(status in ('pending','accepted','rejected','countered','withdrawn','expired')),
 created_at timestamptz not null default now()
);
create unique index one_pending_offer on public.offers(conversation_id) where status='pending';
create index offers_conversation on public.offers(conversation_id,created_at desc);
create table public.transactions (
 id uuid primary key default gen_random_uuid(),
 listing_id uuid not null references public.listings on delete cascade,
 conversation_id uuid not null references public.conversations on delete cascade,
 offer_id uuid not null unique references public.offers on delete cascade,
 price integer not null,
 quantity numeric(12,3) not null,
 unit text not null,
 pricing text not null,
 buyer_confirmed boolean not null default false,
 seller_confirmed boolean not null default false,
 status text not null default 'reserved' check(status in ('reserved','pickup proposed','pickup confirmed','awaiting completion','completed','cancelled','disputed')),
 created_at timestamptz not null default now(),
 completed_at timestamptz
);
create unique index active_reservation on public.transactions(listing_id) where status not in ('completed','cancelled');
create index transactions_conversation on public.transactions(conversation_id);
create table public.pickup_proposals (
 id uuid primary key default gen_random_uuid(),
 transaction_id uuid not null references public.transactions on delete cascade,
 proposer_id uuid not null references public.profiles on delete cascade,
 scheduled_at timestamptz not null,
 address text not null check(char_length(address) between 3 and 350),
 instructions text not null default '' check(char_length(instructions)<=500),
 status text not null default 'pending' check(status in ('pending','accepted','superseded','cancelled')),
 created_at timestamptz not null default now()
);
create unique index current_pickup on public.pickup_proposals(transaction_id) where status in ('pending','accepted');
create table public.reviews (
 id uuid primary key default gen_random_uuid(),
 transaction_id uuid not null references public.transactions on delete cascade,
 reviewer_id uuid not null references public.profiles on delete cascade,
 subject_id uuid not null references public.profiles on delete cascade,
 rating integer not null check(rating between 1 and 5),
 body text not null check(char_length(body) between 1 and 1000),
 created_at timestamptz not null default now(),
 unique(transaction_id,reviewer_id),
 check(reviewer_id<>subject_id)
);
create index reviews_subject on public.reviews(subject_id);
create table public.notifications (
 id uuid primary key default gen_random_uuid(),
 profile_id uuid not null references public.profiles on delete cascade,
 kind text not null,
 title text not null,
 route text not null,
 dedupe text,
 read_at timestamptz,
 created_at timestamptz not null default now(),
 unique(profile_id,dedupe)
);
create index notifications_feed on public.notifications(profile_id,created_at desc);
create table public.reports (
 id uuid primary key default gen_random_uuid(),
 reporter_id uuid not null references public.profiles on delete cascade,
 target_type text not null check(target_type in ('listing','profile','conversation','transaction')),
 target_id uuid not null,
 reason text not null check(char_length(reason) between 8 and 1000),
 status text not null default 'open' check(status in ('open','resolved','dismissed')),
 created_at timestamptz not null default now()
);
create table public.audit_logs (
 id bigint generated always as identity primary key,
 actor_id uuid references public.profiles on delete set null,
 action text not null,
 target_id text,
 created_at timestamptz not null default now()
);
create table app_private.command_log (
 user_id uuid not null,
 command text not null,
 created_at timestamptz not null default now()
);
create index command_log_lookup on app_private.command_log(user_id,command,created_at);
create table app_private.demo_slots (
 workspace_id uuid references app_private.workspaces on delete cascade,
 slot integer not null check(slot between 1 and 5),
 profile_id uuid unique not null references public.profiles on delete cascade,
 primary key(workspace_id,slot)
);

create function app_private.actor() returns uuid language sql stable security definer set search_path='' as $$
 select i.profile_id from app_private.identities i join public.profiles p on p.id=i.profile_id
 left join app_private.workspaces w on w.id=p.workspace_id
 where i.user_id=(select auth.uid()) and not i.suspended and (p.workspace_id is null or w.expires_at>now())
$$;
create function app_private.workspace() returns uuid language sql stable security definer set search_path='' as $$
 select workspace_id from public.profiles where id=(select app_private.actor())
$$;
create function app_private.is_admin() returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from app_private.identities i join public.profiles p on p.id=i.profile_id
 where i.user_id=(select auth.uid()) and not i.suspended and i.admin and p.workspace_id is null)
$$;
create function app_private.blocked(a uuid,b uuid) returns boolean language sql stable set search_path='' as $$
 select exists(select 1 from app_private.blocks where (owner_id=a and blocked_id=b) or (owner_id=b and blocked_id=a))
$$;
create function app_private.member(cid uuid) returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.conversations c where c.id=cid
 and (select app_private.actor()) in(c.buyer_id,c.seller_id) and not app_private.blocked(c.buyer_id,c.seller_id))
$$;
create function app_private.transaction_member(tid uuid) returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.transactions t join public.conversations c on c.id=t.conversation_id
 where t.id=tid and (select app_private.actor()) in(c.buyer_id,c.seller_id))
$$;
create function app_private.profile_visible(pid uuid) returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.profiles p left join app_private.preferences s on s.profile_id=p.id where p.id=pid and
 (p.id=(select app_private.actor()) or (select app_private.is_admin()) or
 (p.workspace_id is not distinct from (select app_private.workspace()) and
 (coalesce(s.public_profile,true) or exists(select 1 from public.listings l where l.seller_id=p.id and l.status in ('available','reserved')) or
 exists(select 1 from public.conversations c where (p.id=c.buyer_id and c.seller_id=(select app_private.actor())) or (p.id=c.seller_id and c.buyer_id=(select app_private.actor())))))))
$$;
do $$
declare tab text;
begin
 foreach tab in array array['profiles','categories','listings','favourites','conversations','messages','offers','transactions','pickup_proposals','reviews','notifications','reports','audit_logs'] loop
   execute format('alter table public.%I enable row level security',tab);
   execute format('revoke all on public.%I from public, anon, authenticated',tab);
   execute format('grant select on public.%I to authenticated',tab);
 end loop;
end $$;
grant select on public.profiles,public.categories,public.listings,public.reviews to anon;
create policy profiles_read on public.profiles for select using(app_private.profile_visible(id));
create policy categories_read on public.categories for select using(active or (select app_private.is_admin()));
create policy listings_read on public.listings for select using(
 seller_id=(select app_private.actor()) or (select app_private.is_admin()) or
 (workspace_id is not distinct from (select app_private.workspace()) and status in ('available','reserved')) or
 exists(select 1 from public.conversations c where c.listing_id=listings.id and (select app_private.actor()) in(c.buyer_id,c.seller_id))
);
create policy favourites_read on public.favourites for select to authenticated using(profile_id=(select app_private.actor()));
create policy conversations_read on public.conversations for select to authenticated using((select app_private.actor()) in(buyer_id,seller_id));
create policy messages_read on public.messages for select to authenticated using(app_private.member(conversation_id));
create policy offers_read on public.offers for select to authenticated using(app_private.member(conversation_id));
create policy transactions_read on public.transactions for select to authenticated using(app_private.transaction_member(id) or (select app_private.is_admin()));
create policy pickups_read on public.pickup_proposals for select to authenticated using(app_private.transaction_member(transaction_id));
create policy reviews_read on public.reviews for select using(app_private.profile_visible(subject_id));
create policy notifications_read on public.notifications for select to authenticated using(profile_id=(select app_private.actor()));
create policy reports_read on public.reports for select to authenticated using(reporter_id=(select app_private.actor()) or (select app_private.is_admin()));
create policy audit_read on public.audit_logs for select to authenticated using((select app_private.is_admin()));

create function app_private.on_signup() returns trigger language plpgsql security definer set search_path='' as $$
declare pid uuid;
begin
 if new.is_anonymous then return new; end if;
 insert into public.profiles(display_name,city,category) values (
 coalesce(nullif(left(btrim(new.raw_user_meta_data->>'name'),80),''),'ReScrap member'),
 coalesce(left(new.raw_user_meta_data->>'city',80),''),
 case when new.raw_user_meta_data->>'category' in ('Individual','Student','Household','Business','Artist','Recycler') then new.raw_user_meta_data->>'category' else 'Individual' end
 ) returning id into pid;
 insert into app_private.identities(user_id,profile_id) values(new.id,pid);
 return new;
end $$;
create trigger rescrap_signup after insert on auth.users for each row execute function app_private.on_signup();

create function app_private.notify(pid uuid, event text, label text, href text, event_key text default null) returns void language sql set search_path='' as $$
 insert into public.notifications(profile_id,kind,title,route,dedupe)
 select pid,event,label,href,event_key
 where coalesce((select notifications from app_private.preferences where profile_id=pid),true)
 on conflict(profile_id,dedupe) do nothing
$$;

create function app_private.can_read_media(bucket text, object_name text) returns boolean language sql stable security definer set search_path='' as $$
 select case bucket
 when 'rescrap-avatars' then exists(select 1 from public.profiles p where p.avatar=object_name and app_private.profile_visible(p.id))
 when 'rescrap-listings' then exists(select 1 from public.listings l where object_name=any(l.images) and
 (l.seller_id=(select app_private.actor()) or (select app_private.is_admin()) or
 (l.workspace_id is not distinct from (select app_private.workspace()) and l.status in ('available','reserved')) or
 exists(select 1 from public.conversations c where c.listing_id=l.id and (select app_private.actor()) in(c.buyer_id,c.seller_id))))
 when 'rescrap-chat' then exists(select 1 from public.messages m where m.attachment=object_name and app_private.member(m.conversation_id))
 else false end
$$;
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
 select n,n,false,5242880,array['image/jpeg','image/png','image/webp']
 from unnest(array['rescrap-avatars','rescrap-listings','rescrap-chat']) as n;
create policy rescrap_media_read on storage.objects for select using(
 bucket_id in ('rescrap-avatars','rescrap-listings','rescrap-chat') and
 (app_private.can_read_media(bucket_id,name) or split_part(name,'/',1)=(select app_private.actor())::text));
create policy rescrap_media_insert on storage.objects for insert to authenticated with check(
 bucket_id in ('rescrap-avatars','rescrap-listings','rescrap-chat') and split_part(name,'/',1)=(select app_private.actor())::text
 and (bucket_id<>'rescrap-chat' or app_private.member(case when split_part(name,'/',2) ~ '^[0-9a-f-]{36}$' then split_part(name,'/',2)::uuid end)));
create policy rescrap_media_delete on storage.objects for delete to authenticated using(
 bucket_id in ('rescrap-avatars','rescrap-listings','rescrap-chat') and split_part(name,'/',1)=(select app_private.actor())::text
 and not app_private.can_read_media(bucket_id,name)
);
create policy rescrap_typing_read on realtime.messages for select to authenticated using(
 extension='broadcast' and app_private.member(case when realtime.topic() ~ '^typing:[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' then substring(realtime.topic() from 8)::uuid end));
create policy rescrap_typing_write on realtime.messages for insert to authenticated with check(
 extension='broadcast' and app_private.member(case when realtime.topic() ~ '^typing:[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' then substring(realtime.topic() from 8)::uuid end));
alter publication supabase_realtime add table public.messages,public.conversations,public.offers,public.transactions,public.pickup_proposals,public.notifications;

revoke execute on all functions in schema app_private from public,anon,authenticated;
grant execute on function app_private.actor(),app_private.workspace(),app_private.is_admin(),app_private.member(uuid),app_private.transaction_member(uuid),app_private.profile_visible(uuid),app_private.can_read_media(text,text) to anon,authenticated;
commit;

